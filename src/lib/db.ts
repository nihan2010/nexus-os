import Dexie, { type Table } from 'dexie';
import type {
  Profile,
  UserSettings,
  UserPreferences,
  Tag,
  Memory,
  Attachment,
  Account,
  Category,
  Transaction,
  Budget,
  Client,
  Lead,
  StudioInvoice,
  Project,
  ProjectTask,
  ProjectComponent,
  Task,
  Habit,
  Goal,
  CalendarEvent,
  RecordLink,
  ActivityLog,
  AIConversation,
  AIMessage,
  SyncQueueItem,
  SyncConflict,
} from '@/types/nexus';

export class NexusDatabase extends Dexie {
  profiles!: Table<Profile, string>;
  settings!: Table<UserSettings, string>;
  user_preferences!: Table<UserPreferences, string>;
  tags!: Table<Tag, string>;
  memories!: Table<Memory, string>;
  attachments!: Table<Attachment, string>;
  accounts!: Table<Account, string>;
  categories!: Table<Category, string>;
  transactions!: Table<Transaction, string>;
  budgets!: Table<Budget, string>;
  clients!: Table<Client, string>;
  leads!: Table<Lead, string>;
  studio_invoices!: Table<StudioInvoice, string>;
  projects!: Table<Project, string>;
  project_tasks!: Table<ProjectTask, string>;
  project_components!: Table<ProjectComponent, string>;
  tasks!: Table<Task, string>;
  habits!: Table<Habit, string>;
  goals!: Table<Goal, string>;
  events!: Table<CalendarEvent, string>;
  record_links!: Table<RecordLink, string>;
  activity_logs!: Table<ActivityLog, string>;
  ai_conversations!: Table<AIConversation, string>;
  ai_messages!: Table<AIMessage, string>;
  sync_queue!: Table<SyncQueueItem, number>;
  sync_conflicts!: Table<SyncConflict, string>;

  constructor() {
    super('nexus_os_cache_v1');
    this.version(1).stores({
      profiles: 'id, user_id',
      settings: 'id, user_id',
      user_preferences: 'id, user_id',
      tags: 'id, user_id, name',
      memories: 'id, user_id, memory_type, category, is_pinned, is_archived, updated_at',
      attachments: 'id, user_id, entity_type, entity_id, bucket_id',
      accounts: 'id, user_id, account_type, is_archived',
      categories: 'id, user_id, kind, name',
      transactions: 'id, user_id, account_id, tx_type, tx_date, reference_hash, project_id',
      budgets: 'id, user_id, month_key, category_name',
      clients: 'id, user_id, status',
      leads: 'id, user_id, stage, follow_up_date',
      studio_invoices: 'id, user_id, client_id, doc_type, status',
      projects: 'id, user_id, category, status, client_id',
      project_tasks: 'id, user_id, project_id, status',
      project_components: 'id, user_id, project_id, status',
      tasks: 'id, user_id, status, priority, due_date',
      habits: 'id, user_id',
      goals: 'id, user_id, status',
      events: 'id, user_id, start_at',
      record_links: 'id, user_id, source_id, target_id',
      activity_logs: 'id, user_id, module, created_at',
      ai_conversations: 'id, user_id, updated_at',
      ai_messages: 'id, user_id, conversation_id, created_at',
      sync_queue: '++id, table, record_id, user_id, created_at',
      sync_conflicts: 'id, table, record_id',
    });
  }
}

export const db = new NexusDatabase();

export const SYNCABLE_TABLES = [
  'profiles',
  'settings',
  'user_preferences',
  'tags',
  'memories',
  'attachments',
  'accounts',
  'categories',
  'transactions',
  'budgets',
  'clients',
  'leads',
  'studio_invoices',
  'projects',
  'project_tasks',
  'project_components',
  'tasks',
  'habits',
  'goals',
  'events',
  'record_links',
  'activity_logs',
  'ai_conversations',
  'ai_messages',
] as const;

export type SyncableTable = (typeof SYNCABLE_TABLES)[number];

export async function clearAllLocalData(): Promise<void> {
  await Promise.all([
    ...SYNCABLE_TABLES.map((t) => db.table(t).clear()),
    db.sync_queue.clear(),
    db.sync_conflicts.clear(),
  ]);
}
