# NEXUS OS Deployment Guide (₹0 Free Tier)

## 1. Supabase Setup (Free Tier)
1. Create a free project at https://supabase.com.
2. Open the **SQL Editor** in your Supabase Dashboard.
3. Run the three migration files in order:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_rls_policies.sql`
   - `supabase/migrations/003_storage_buckets.sql`
4. Copy your **Project URL** and **Publishable (anon) Key** from **Project Settings -> API**.
   - **NEVER** use or expose your `service_role` key in the frontend.

## 2. Local Environment
```bash
cp .env.example .env
```
Set:
```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-publishable-anon-key
VITE_OLLAMA_BASE_URL=http://localhost:11434
```

## 3. Cloudflare Pages Deployment (Free Tier)
1. Push this repository to GitHub (ensure `.env` is in `.gitignore` — Vite ignores `.env` by default, verify before pushing).
2. Log in to Cloudflare Dashboard -> **Workers & Pages** -> **Create** -> **Pages** -> **Connect to Git**.
3. Configure build settings:
   - **Framework preset**: Vite
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. Add Environment Variables in Cloudflare Pages settings:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
5. Deploy! `public/_redirects` ensures all SPA routes resolve to `/index.html`.
