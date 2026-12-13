# NEXUS OS Database Schema

Migrations are located in `supabase/migrations/`:
- `001_initial_schema.sql` — Tables, constraints, indexes, and `updated_at` triggers.
- `002_rls_policies.sql` — Row Level Security policies (`auth.uid() = user_id`) and `handle_new_user()` signup trigger.
- `003_storage_buckets.sql` — Private storage buckets and folder-isolated storage policies.

## Tables
1. `profiles` — User profile, timezone, default currency (`INR`).
2. `settings` — Theme, Ollama endpoint/model, AI context consent, date format.
3. `user_preferences` — Command Center widget layout, sidebar state, quick actions.
4. `tags` — User-defined tags with colors.
5. `memories` — Notes, ideas, links, images, PDFs, documents, pinning, archiving.
6. `attachments` — Metadata & private storage paths for uploaded/scanned files.
7. `accounts` — Bank, UPI, cash, credit card, savings, investment accounts.
8. `categories` — Income, expense, transfer, project, memory categories.
9. `transactions` — Income, expense, transfers, `reference_hash` for duplicate detection.
10. `budgets` — Monthly category spending limits (`month_key` `YYYY-MM`).
11. `clients` — Freelance/agency clients.
12. `leads` — Pipeline stages (`New`, `Contacted`, `Interested`, `Proposal`, `Won`, `Lost`).
13. `studio_invoices` — Quotations and invoices with payment status.
14. `projects` — Technical projects (`electronics`, `esp32`, `arduino`, `software`, `website`, `client`, `other`).
15. `project_tasks` — Tasks scoped to projects.
16. `project_components` — Bill of Materials (BOM) with quantity, unit cost, and status.
17. `tasks` — Life Planner tasks with priority, due date, recurrence.
18. `habits` — Daily/weekly habits with streak tracking.
19. `goals` — Quantifiable goals with target/current values.
20. `events` — Calendar events.
21. `record_links` — Knowledge Graph edges between records.
22. `activity_logs` — Cross-module audit/activity timeline.
23. `ai_conversations` — NEXUS Intelligence chat threads.
24. `ai_messages` — Chat messages with engine (`ollama` | `rule-based`) and source citations.
