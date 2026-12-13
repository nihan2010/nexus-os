# NEXUS OS Architecture

## High-Level Design
NEXUS OS uses a **Cloud-First + Offline-Cache** architecture:

1. **Primary Cloud Database (Supabase PostgreSQL)**:
   - 24 user-isolated tables with UUID primary keys, foreign keys, `user_id` isolation, and Row Level Security (RLS).
   - Private Supabase Storage buckets (`memory-attachments`, `project-files`, `document-files`, `profile-assets`).
   - Supabase Realtime subscriptions (`postgres_changes`) for cross-device updates.

2. **Local Offline Cache & Sync Engine (`src/lib/db.ts`, `src/lib/sync.ts`)**:
   - Dexie.js wraps IndexedDB for instant reads and offline writes.
   - Mutations write to Dexie immediately and enqueue an operation in `sync_queue`.
   - When online and authenticated, `processSyncQueue()` upserts/deletes against Supabase.
   - `pullFromCloud()` and Realtime listeners compare `updated_at` timestamps; if a local record has pending edits and cloud has a newer timestamp, a `SyncConflict` is recorded instead of silently overwriting.

3. **Local AI (`src/lib/ai.ts`)**:
   - Connects directly from the browser to local Ollama (`http://localhost:11434`).
   - Personal Context Retrieval (RAG) is strictly gated behind explicit user consent (`ai_context_consent`).
   - Falls back honestly to deterministic rule-based summaries when Ollama is unreachable.

4. **PWA & Deployment**:
   - `vite-plugin-pwa` generates `manifest.webmanifest` and Workbox service worker (`sw.js`) for installability and offline application shell caching.
   - Static SPA hosted on Cloudflare Pages free tier (`public/_redirects` handles client-side routes).
