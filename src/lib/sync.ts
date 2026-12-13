import { db, SYNCABLE_TABLES, type SyncableTable } from './db';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { generateId, nowISO } from './utils';
import type { BaseRecord, SyncConflict, SyncQueueItem } from '@/types/nexus';

const LAST_SYNC_KEY = 'nexus_last_sync_at';

export interface SyncState {
  isSyncing: boolean;
  isOnline: boolean;
  isCloudConfigured: boolean;
  pendingCount: number;
  conflictCount: number;
  lastSyncAt: string | null;
  lastError: string | null;
}

type SyncListener = (state: SyncState) => void;
const listeners = new Set<SyncListener>();

let currentState: SyncState = {
  isSyncing: false,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  isCloudConfigured: isSupabaseConfigured(),
  pendingCount: 0,
  conflictCount: 0,
  lastSyncAt: typeof window !== 'undefined' ? window.localStorage.getItem(LAST_SYNC_KEY) : null,
  lastError: null,
};

function notifyListeners() {
  for (const listener of listeners) {
    listener({ ...currentState });
  }
}

export function subscribeSyncState(listener: SyncListener): () => void {
  listeners.add(listener);
  listener({ ...currentState });
  return () => listeners.delete(listener);
}

export async function refreshSyncCounts(): Promise<void> {
  const [pendingCount, conflictCount] = await Promise.all([
    db.sync_queue.count(),
    db.sync_conflicts.count(),
  ]);
  currentState = {
    ...currentState,
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    isCloudConfigured: isSupabaseConfigured(),
    pendingCount,
    conflictCount,
  };
  notifyListeners();
}

function stripLocalFields<T extends Record<string, unknown>>(record: T): Record<string, unknown> {
  const copy = { ...record };
  delete copy._sync_status;
  delete copy._local_only;
  delete copy.local_data_url;
  return copy;
}

export async function upsertRecord<T extends BaseRecord>(
  table: SyncableTable,
  record: T
): Promise<T> {
  const stamped: T = {
    ...record,
    updated_at: nowISO(),
    _sync_status: isSupabaseConfigured() ? 'pending' : 'synced',
  };

  await db.table(table).put(stamped);

  // Queue for cloud sync if Supabase is configured
  if (isSupabaseConfigured()) {
    const existing = await db.sync_queue
      .where('record_id')
      .equals(stamped.id)
      .filter((item) => item.table === table)
      .first();

    const queueItem: SyncQueueItem = {
      table,
      operation: 'upsert',
      record_id: stamped.id,
      payload: stripLocalFields(stamped as unknown as Record<string, unknown>),
      user_id: stamped.user_id,
      created_at: nowISO(),
      retries: 0,
    };

    if (existing?.id) {
      await db.sync_queue.put({ ...queueItem, id: existing.id });
    } else {
      await db.sync_queue.add(queueItem);
    }

    await refreshSyncCounts();
    if (typeof navigator === 'undefined' || navigator.onLine) {
      void processSyncQueue(stamped.user_id);
    }
  }

  return stamped;
}

export async function deleteRecord(
  table: SyncableTable,
  recordId: string,
  userId: string
): Promise<void> {
  await db.table(table).delete(recordId);

  if (isSupabaseConfigured()) {
    await db.sync_queue
      .where('record_id')
      .equals(recordId)
      .filter((item) => item.table === table)
      .delete();

    await db.sync_queue.add({
      table,
      operation: 'delete',
      record_id: recordId,
      user_id: userId,
      created_at: nowISO(),
      retries: 0,
    });

    await refreshSyncCounts();
    if (typeof navigator === 'undefined' || navigator.onLine) {
      void processSyncQueue(userId);
    }
  }
}

export async function logActivity(
  userId: string,
  module: string,
  action: string,
  summary: string,
  entityType?: string,
  entityId?: string
): Promise<void> {
  const now = nowISO();
  await upsertRecord('activity_logs', {
    id: generateId(),
    user_id: userId,
    module,
    action,
    entity_type: entityType ?? null,
    entity_id: entityId ?? null,
    summary,
    metadata: {},
    created_at: now,
    updated_at: now,
  });
}

let syncInFlight = false;

export async function processSyncQueue(userId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase || syncInFlight) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session || sessionData.session.user.id !== userId) return;

  syncInFlight = true;
  currentState = { ...currentState, isSyncing: true, lastError: null };
  notifyListeners();

  try {
    const items = await db.sync_queue.where('user_id').equals(userId).sortBy('created_at');

    for (const item of items) {
      if (!item.id) continue;
      try {
        if (item.operation === 'upsert' && item.payload) {
          const { error } = await supabase
            .from(item.table)
            .upsert(item.payload, { onConflict: 'id' });
          if (error) throw error;

          const local = await db.table(item.table).get(item.record_id);
          if (local) {
            await db.table(item.table).update(item.record_id, { _sync_status: 'synced' });
          }
        } else if (item.operation === 'delete') {
          const { error } = await supabase
            .from(item.table)
            .delete()
            .eq('id', item.record_id)
            .eq('user_id', userId);
          if (error) throw error;
        }

        await db.sync_queue.delete(item.id);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Sync operation failed';
        await db.sync_queue.update(item.id, {
          retries: item.retries + 1,
          last_error: msg,
        });
        currentState.lastError = msg;
      }
    }

    const syncTime = nowISO();
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LAST_SYNC_KEY, syncTime);
    }
    currentState.lastSyncAt = syncTime;
  } finally {
    syncInFlight = false;
    currentState.isSyncing = false;
    await refreshSyncCounts();
  }
}

export async function pullFromCloud(userId: string): Promise<{ conflicts: number; pulled: number }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { conflicts: 0, pulled: 0 };
  if (typeof navigator !== 'undefined' && !navigator.onLine) return { conflicts: 0, pulled: 0 };

  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session || sessionData.session.user.id !== userId) {
    return { conflicts: 0, pulled: 0 };
  }

  currentState = { ...currentState, isSyncing: true, lastError: null };
  notifyListeners();

  let conflicts = 0;
  let pulled = 0;

  try {
    for (const table of SYNCABLE_TABLES) {
      const { data, error } = await supabase
        .from(table)
        .select('*')
        .eq('user_id', userId);

      if (error) {
        currentState.lastError = `${table}: ${error.message}`;
        continue;
      }
      if (!data) continue;

      for (const cloudRow of data) {
        const localRow = await db.table(table).get(cloudRow.id);
        if (!localRow) {
          await db.table(table).put({ ...cloudRow, _sync_status: 'synced' });
          pulled++;
          continue;
        }

        const cloudUpdated = new Date(cloudRow.updated_at).getTime();
        const localUpdated = new Date(localRow.updated_at).getTime();

        if (localRow._sync_status === 'pending' && cloudUpdated > localUpdated) {
          // Conflict: never silently overwrite pending local changes
          const conflictId = `${table}:${cloudRow.id}`;
          const conflict: SyncConflict = {
            id: conflictId,
            table,
            record_id: cloudRow.id,
            local_record: stripLocalFields(localRow),
            cloud_record: cloudRow,
            detected_at: nowISO(),
          };
          await db.sync_conflicts.put(conflict);
          await db.table(table).update(cloudRow.id, { _sync_status: 'conflict' });
          conflicts++;
        } else if (cloudUpdated >= localUpdated && localRow._sync_status !== 'pending') {
          await db.table(table).put({ ...cloudRow, _sync_status: 'synced' });
          pulled++;
        }
      }
    }

    const syncTime = nowISO();
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LAST_SYNC_KEY, syncTime);
    }
    currentState.lastSyncAt = syncTime;
  } finally {
    currentState.isSyncing = false;
    await refreshSyncCounts();
  }

  return { conflicts, pulled };
}

export async function resolveConflict(
  conflictId: string,
  resolution: 'keep_cloud' | 'keep_local'
): Promise<void> {
  const conflict = await db.sync_conflicts.get(conflictId);
  if (!conflict) return;

  if (resolution === 'keep_cloud') {
    await db.table(conflict.table).put({ ...conflict.cloud_record, _sync_status: 'synced' });
    await db.sync_queue
      .where('record_id')
      .equals(conflict.record_id)
      .filter((item) => item.table === conflict.table)
      .delete();
  } else {
    const localWithBump = {
      ...conflict.local_record,
      updated_at: nowISO(),
      _sync_status: 'pending',
    };
    await db.table(conflict.table).put(localWithBump);
    await db.sync_queue.add({
      table: conflict.table,
      operation: 'upsert',
      record_id: conflict.record_id,
      payload: stripLocalFields(localWithBump),
      user_id: String(conflict.local_record.user_id),
      created_at: nowISO(),
      retries: 0,
    });
  }

  await db.sync_conflicts.delete(conflictId);
  await refreshSyncCounts();
}

export function subscribeToRealtime(userId: string): () => void {
  const supabase = getSupabaseClient();
  if (!supabase) return () => {};

  const channel = supabase
    .channel(`nexus-sync-${userId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', filter: `user_id=eq.${userId}` },
      async (payload) => {
        const table = payload.table as SyncableTable;
        if (!SYNCABLE_TABLES.includes(table)) return;

        if (payload.eventType === 'DELETE' && payload.old?.id) {
          await db.table(table).delete(payload.old.id);
        } else if ((payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') && payload.new) {
          const local = await db.table(table).get(payload.new.id);
          if (local && local._sync_status === 'pending') {
            const cloudTime = new Date(payload.new.updated_at).getTime();
            const localTime = new Date(local.updated_at).getTime();
            if (cloudTime > localTime) {
              await db.sync_conflicts.put({
                id: `${table}:${payload.new.id}`,
                table,
                record_id: payload.new.id,
                local_record: stripLocalFields(local),
                cloud_record: payload.new,
                detected_at: nowISO(),
              });
              await refreshSyncCounts();
              return;
            }
          }
          await db.table(table).put({ ...payload.new, _sync_status: 'synced' });
        }
      }
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}
