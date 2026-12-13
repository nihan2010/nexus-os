-- NEXUS OS: Sync AI provider configuration across devices for the authenticated user (protected by RLS)
ALTER TABLE public.settings
  ADD COLUMN IF NOT EXISTS nvidia_api_key TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS nvidia_model TEXT DEFAULT 'nvidia/nemotron-3.5-lightning-30b-a3b';
