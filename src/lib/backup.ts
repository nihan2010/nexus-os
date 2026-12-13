import JSZip from 'jszip';
import { z } from 'zod';
import { db, SYNCABLE_TABLES, type SyncableTable } from './db';
import { upsertRecord } from './sync';
import { nowISO } from './utils';
import type { BaseRecord } from '@/types/nexus';

export const BACKUP_FORMAT_VERSION = '1.0.0';

export const BackupPayloadSchema = z.object({
  app: z.literal('NEXUS_OS'),
  version: z.string(),
  exported_at: z.string(),
  user_id: z.string(),
  tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});

export type BackupPayload = z.infer<typeof BackupPayloadSchema>;

export interface RestorePreview {
  valid: boolean;
  version: string;
  exportedAt: string;
  sourceUserId: string;
  totalRecords: number;
  newRecords: number;
  duplicateRecords: number;
  tableCounts: Record<string, { total: number; newCount: number; duplicateCount: number }>;
  error?: string;
}

export async function createBackupPayload(userId: string): Promise<BackupPayload> {
  const tables: Record<string, Record<string, unknown>[]> = {};

  for (const table of SYNCABLE_TABLES) {
    const rows = await db.table(table).where('user_id').equals(userId).toArray();
    tables[table] = rows.map((row) => {
      const clean = { ...row };
      delete clean._sync_status;
      delete clean._local_only;
      return clean;
    });
  }

  return {
    app: 'NEXUS_OS',
    version: BACKUP_FORMAT_VERSION,
    exported_at: nowISO(),
    user_id: userId,
    tables,
  };
}

export async function exportBackupJSON(userId: string): Promise<Blob> {
  const payload = await createBackupPayload(userId);
  return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
}

export async function exportBackupZIP(userId: string): Promise<Blob> {
  const zip = new JSZip();
  const payload = await createBackupPayload(userId);
  zip.file('nexus-backup.json', JSON.stringify(payload, null, 2));

  const attachments = await db.attachments.where('user_id').equals(userId).toArray();
  const attFolder = zip.folder('attachments');
  if (attFolder) {
    for (const att of attachments) {
      if (att.local_data_url && att.local_data_url.includes(',')) {
        const base64 = att.local_data_url.split(',')[1];
        attFolder.file(`${att.id}-${att.file_name}`, base64, { base64: true });
      }
    }
  }

  return zip.generateAsync({ type: 'blob' });
}

export async function previewBackupRestore(
  rawJson: string,
  currentUserId: string
): Promise<{ preview: RestorePreview; payload?: BackupPayload }> {
  try {
    const parsed = JSON.parse(rawJson);
    const validated = BackupPayloadSchema.safeParse(parsed);
    if (!validated.success) {
      return {
        preview: {
          valid: false,
          version: 'unknown',
          exportedAt: '',
          sourceUserId: '',
          totalRecords: 0,
          newRecords: 0,
          duplicateRecords: 0,
          tableCounts: {},
          error: 'Invalid NEXUS OS backup format: ' + validated.error.issues[0]?.message,
        },
      };
    }

    const payload = validated.data;
    const tableCounts: Record<string, { total: number; newCount: number; duplicateCount: number }> = {};
    let totalRecords = 0;
    let newRecords = 0;
    let duplicateRecords = 0;

    for (const table of SYNCABLE_TABLES) {
      const rows = payload.tables[table] || [];
      if (rows.length === 0) continue;

      let newCount = 0;
      let duplicateCount = 0;

      for (const row of rows) {
        const id = String(row.id || '');
        if (!id) continue;
        const existing = await db.table(table).get(id);
        if (existing && existing.user_id === currentUserId) {
          duplicateCount++;
        } else {
          newCount++;
        }
      }

      tableCounts[table] = { total: rows.length, newCount, duplicateCount };
      totalRecords += rows.length;
      newRecords += newCount;
      duplicateRecords += duplicateCount;
    }

    return {
      preview: {
        valid: true,
        version: payload.version,
        exportedAt: payload.exported_at,
        sourceUserId: payload.user_id,
        totalRecords,
        newRecords,
        duplicateRecords,
        tableCounts,
      },
      payload,
    };
  } catch (err) {
    return {
      preview: {
        valid: false,
        version: 'unknown',
        exportedAt: '',
        sourceUserId: '',
        totalRecords: 0,
        newRecords: 0,
        duplicateRecords: 0,
        tableCounts: {},
        error: err instanceof Error ? err.message : 'Failed to parse backup JSON',
      },
    };
  }
}

export async function executeBackupRestore(
  payload: BackupPayload,
  currentUserId: string,
  mode: 'skip_duplicates' | 'overwrite_duplicates'
): Promise<{ imported: number; skipped: number }> {
  let imported = 0;
  let skipped = 0;

  for (const table of SYNCABLE_TABLES as readonly SyncableTable[]) {
    const rows = payload.tables[table] || [];
    for (const row of rows) {
      const id = String(row.id || '');
      if (!id) continue;

      const existing = await db.table(table).get(id);
      if (existing && mode === 'skip_duplicates') {
        skipped++;
        continue;
      }

      const record = {
        ...row,
        user_id: currentUserId,
        created_at: String(row.created_at || nowISO()),
        updated_at: nowISO(),
      } as BaseRecord;

      await upsertRecord(table, record);
      imported++;
    }
  }

  return { imported, skipped };
}
