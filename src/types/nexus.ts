export type SyncStatus = 'synced' | 'pending' | 'conflict' | 'error';

export interface BaseRecord {
  id: string;
  user_id: string;
  created_at: string;
  updated_at: string;
  _sync_status?: SyncStatus;
  _local_only?: boolean;
}

export interface Profile extends BaseRecord {
  full_name: string;
  display_name: string;
  avatar_url?: string | null;
  bio?: string;
  timezone: string;
  currency: string;
}

export interface UserSettings extends BaseRecord {
  theme: 'dark' | 'light' | 'system';
  ollama_url: string;
  ollama_model: string;
  nvidia_api_key?: string;
  nvidia_model?: string;
  ai_context_consent: boolean;
  notifications_enabled: boolean;
  default_currency: string;
  date_format: string;
}

export interface DashboardWidgetConfig {
  id: string;
  title: string;
  visible: boolean;
  order: number;
  span?: '1' | '2';
}

export interface UserPreferences extends BaseRecord {
  dashboard_layout: DashboardWidgetConfig[];
  hidden_widgets: string[];
  sidebar_collapsed: boolean;
  quick_actions: string[];
}

export interface Tag extends BaseRecord {
  name: string;
  color: string;
}

export type MemoryType = 'note' | 'idea' | 'link' | 'image' | 'pdf' | 'document';

export interface Memory extends BaseRecord {
  title: string;
  content: string;
  memory_type: MemoryType;
  category: string;
  tags: string[];
  source_url?: string | null;
  is_pinned: boolean;
  is_archived: boolean;
  metadata: Record<string, unknown>;
}

export type StorageBucket = 'memory-attachments' | 'project-files' | 'document-files' | 'profile-assets';
export type AttachmentEntityType = 'memory' | 'project' | 'document' | 'profile' | 'scan';

export interface Attachment extends BaseRecord {
  bucket_id: StorageBucket;
  storage_path: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  entity_type: AttachmentEntityType;
  entity_id: string;
  extracted_text?: string | null;
  local_data_url?: string; // Offline cache preview when local
}

export type AccountType = 'bank' | 'cash' | 'upi' | 'credit_card' | 'savings' | 'investment';

export interface Account extends BaseRecord {
  name: string;
  account_type: AccountType;
  currency: string;
  initial_balance: number;
  current_balance: number;
  institution?: string;
  is_archived: boolean;
}

export interface Category extends BaseRecord {
  name: string;
  kind: 'income' | 'expense' | 'transfer' | 'project' | 'memory';
  color: string;
  icon?: string;
}

export type TransactionType = 'income' | 'expense' | 'transfer';

export interface Transaction extends BaseRecord {
  account_id: string;
  to_account_id?: string | null;
  category_id?: string | null;
  category_name: string;
  tx_type: TransactionType;
  amount: number;
  currency: string;
  tx_date: string;
  description: string;
  merchant?: string;
  reference_hash?: string | null;
  source: 'manual' | 'csv' | 'sms' | 'studio';
  project_id?: string | null;
  is_business: boolean;
}

export interface Budget extends BaseRecord {
  category_name: string;
  monthly_limit: number;
  currency: string;
  month_key: string; // YYYY-MM
}

export interface Client extends BaseRecord {
  name: string;
  company?: string;
  email?: string;
  phone?: string;
  website_url?: string;
  notes?: string;
  status: 'active' | 'inactive' | 'archived';
}

export type LeadStage = 'New' | 'Contacted' | 'Interested' | 'Proposal' | 'Won' | 'Lost';

export interface Lead extends BaseRecord {
  name: string;
  company?: string;
  email?: string;
  phone?: string;
  website_url?: string;
  stage: LeadStage;
  estimated_value: number;
  follow_up_date?: string | null;
  notes?: string;
  converted_client_id?: string | null;
}

export interface StudioInvoiceItem {
  description: string;
  quantity: number;
  rate: number;
}

export interface StudioInvoice extends BaseRecord {
  client_id: string;
  project_id?: string | null;
  doc_type: 'quotation' | 'invoice';
  doc_number: string;
  items: StudioInvoiceItem[];
  total_amount: number;
  paid_amount: number;
  currency: string;
  status: 'draft' | 'sent' | 'partial' | 'paid' | 'overdue' | 'accepted' | 'declined';
  issue_date: string;
  due_date?: string | null;
  notes?: string;
}

export type ProjectCategory = 'electronics' | 'esp32' | 'arduino' | 'software' | 'website' | 'client' | 'other';
export type ProjectStatus = 'planning' | 'active' | 'paused' | 'completed' | 'archived';

export interface ProjectMilestone {
  id: string;
  title: string;
  completed: boolean;
  due_date?: string;
}

export interface ProjectSnippet {
  id: string;
  title: string;
  language: string;
  code: string;
}

export interface ProjectReference {
  id: string;
  title: string;
  url: string;
}

export interface Project extends BaseRecord {
  client_id?: string | null;
  name: string;
  description: string;
  category: ProjectCategory;
  status: ProjectStatus;
  technologies: string[];
  budget: number;
  spent: number;
  progress: number;
  milestones: ProjectMilestone[];
  code_snippets: ProjectSnippet[];
  references_list: ProjectReference[];
  notes?: string;
  due_date?: string | null;
}

export interface ProjectTask extends BaseRecord {
  project_id: string;
  title: string;
  description?: string;
  status: 'todo' | 'in_progress' | 'done';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  milestone_id?: string | null;
  due_date?: string | null;
}

export interface ProjectComponent extends BaseRecord {
  project_id: string;
  name: string;
  part_number?: string;
  quantity: number;
  unit_cost: number;
  status: 'needed' | 'ordered' | 'in_stock' | 'used';
  supplier_url?: string;
  notes?: string;
}

export interface Task extends BaseRecord {
  title: string;
  description?: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'todo' | 'in_progress' | 'done';
  due_date?: string | null;
  due_time?: string | null;
  recurrence: 'none' | 'daily' | 'weekly' | 'monthly';
  reminder_enabled: boolean;
  completed_at?: string | null;
}

export interface Habit extends BaseRecord {
  name: string;
  description?: string;
  frequency: 'daily' | 'weekly';
  target_count: number;
  current_streak: number;
  best_streak: number;
  completed_dates: string[];
  color: string;
}

export interface Goal extends BaseRecord {
  title: string;
  description?: string;
  category: string;
  target_value: number;
  current_value: number;
  unit: string;
  target_date?: string | null;
  status: 'active' | 'completed' | 'paused';
}

export interface CalendarEvent extends BaseRecord {
  title: string;
  description?: string;
  start_at: string;
  end_at: string;
  all_day: boolean;
  location?: string;
  color: string;
}

export type GraphEntityType = 'memory' | 'project' | 'task' | 'client' | 'lead' | 'goal' | 'event';

export interface RecordLink extends BaseRecord {
  source_type: GraphEntityType;
  source_id: string;
  target_type: GraphEntityType;
  target_id: string;
  relationship: string;
}

export interface ActivityLog extends BaseRecord {
  module: string;
  action: string;
  entity_type?: string | null;
  entity_id?: string | null;
  summary: string;
  metadata: Record<string, unknown>;
}

export interface AIConversation extends BaseRecord {
  title: string;
  model: string;
  use_personal_context: boolean;
}

export interface AIMessageSource {
  entity_type: string;
  entity_id: string;
  title: string;
}

export interface AIMessage extends BaseRecord {
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  sources: AIMessageSource[];
  engine: 'ollama' | 'rule-based';
}

export interface SyncQueueItem {
  id?: number;
  table: string;
  operation: 'upsert' | 'delete';
  record_id: string;
  payload?: Record<string, unknown>;
  user_id: string;
  created_at: string;
  retries: number;
  last_error?: string;
}

export interface SyncConflict {
  id: string;
  table: string;
  record_id: string;
  local_record: Record<string, unknown>;
  cloud_record: Record<string, unknown>;
  detected_at: string;
}
