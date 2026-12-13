import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const RUNTIME_URL_KEY = 'nexus_supabase_url';
const RUNTIME_ANON_KEY = 'nexus_supabase_anon_key';

// Public Supabase URL & publishable key (safe for frontend use with RLS enabled)
const DEFAULT_SUPABASE_URL = 'https://ghsyvjxkjiphkqzicmot.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_V_jQDNCUn11DY0rxB9ekpA_WduIdkph';

export function getSupabaseConfig(): { url: string; anonKey: string; source: 'env' | 'runtime' | 'default' } {
  const envUrl = import.meta.env.VITE_SUPABASE_URL?.trim() || '';
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || '';

  if (envUrl && envKey) {
    return { url: envUrl, anonKey: envKey, source: 'env' };
  }

  if (typeof window !== 'undefined') {
    const rtUrl = window.localStorage.getItem(RUNTIME_URL_KEY)?.trim() || '';
    const rtKey = window.localStorage.getItem(RUNTIME_ANON_KEY)?.trim() || '';
    if (rtUrl && rtKey) {
      return { url: rtUrl, anonKey: rtKey, source: 'runtime' };
    }
  }

  return { url: DEFAULT_SUPABASE_URL, anonKey: DEFAULT_SUPABASE_ANON_KEY, source: 'default' };
}

export function saveRuntimeSupabaseConfig(url: string, anonKey: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(RUNTIME_URL_KEY, url.trim());
  window.localStorage.setItem(RUNTIME_ANON_KEY, anonKey.trim());
}

export function clearRuntimeSupabaseConfig(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(RUNTIME_URL_KEY);
  window.localStorage.removeItem(RUNTIME_ANON_KEY);
}

let cachedClient: SupabaseClient | null = null;
let cachedSignature = '';

export function getSupabaseClient(): SupabaseClient | null {
  const { url, anonKey } = getSupabaseConfig();
  if (!url || !anonKey) return null;

  const sig = `${url}::${anonKey}`;
  if (cachedClient && cachedSignature === sig) {
    return cachedClient;
  }

  try {
    cachedClient = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    cachedSignature = sig;
    return cachedClient;
  } catch {
    return null;
  }
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = getSupabaseConfig();
  return Boolean(url && anonKey);
}
