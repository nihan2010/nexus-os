# NEXUS OS Security Architecture

- **Row Level Security (RLS)**: Enabled on all 24 tables in `002_rls_policies.sql`. Every `SELECT`, `INSERT`, `UPDATE`, and `DELETE` policy enforces `auth.uid() = user_id`.
- **Private File Storage**: All 4 Supabase Storage buckets (`memory-attachments`, `project-files`, `document-files`, `profile-assets`) are created with `public = false`. Access requires authenticated signed URLs scoped to `<user_id>/...`.
- **Key Hygiene**: Only `VITE_SUPABASE_ANON_KEY` (publishable key) is used in the client. `service_role` keys are never referenced or bundled.
- **AI Privacy**: Personal records are never sent to Ollama unless the user explicitly enables **Personal Context Consent**.
- **Safe Backup Restore**: Backups are validated with Zod (`BackupPayloadSchema`), previewed with duplicate counts, and require explicit user confirmation before writing.
- **Conflict Preservation**: Cloud sync never silently overwrites pending local changes when a newer cloud version is detected; conflicts are surfaced in Settings for manual resolution.
