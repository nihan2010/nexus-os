import React, { createContext, useContext, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';
import { clearAllLocalData, db } from '@/lib/db';
import { processSyncQueue, pullFromCloud, refreshSyncCounts, subscribeToRealtime } from '@/lib/sync';
import { nowISO } from '@/lib/utils';

export const LOCAL_DEV_USER_ID = '00000000-0000-4000-8000-000000000001';
const LOCAL_DEV_ACTIVE_KEY = 'nexus_local_dev_active';

export interface NexusUser {
  id: string;
  email: string;
  displayName: string;
  isLocalDev: boolean;
}

interface AuthContextValue {
  user: NexusUser | null;
  loading: boolean;
  cloudConfigured: boolean;
  signIn: (email: string, password: string) => Promise<{ error?: string }>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ error?: string; message?: string }>;
  resetPassword: (email: string) => Promise<{ error?: string; message?: string }>;
  signOut: () => Promise<void>;
  enterLocalDevMode: () => Promise<void>;
  deleteLocalAccountData: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function mapSupabaseUser(sbUser: User): NexusUser {
  const meta = sbUser.user_metadata || {};
  return {
    id: sbUser.id,
    email: sbUser.email || '',
    displayName: String(meta.display_name || meta.full_name || sbUser.email?.split('@')[0] || 'User'),
    isLocalDev: false,
  };
}

async function ensureUserBootstrap(userId: string, displayName: string) {
  const now = nowISO();
  const existingProfile = await db.profiles.get(userId);
  if (!existingProfile) {
    await db.profiles.put({
      id: userId,
      user_id: userId,
      full_name: displayName,
      display_name: displayName,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
      currency: 'INR',
      created_at: now,
      updated_at: now,
    });
  }
  const existingSettings = await db.settings.where('user_id').equals(userId).first();
  if (!existingSettings) {
    await db.settings.put({
      id: userId,
      user_id: userId,
      theme: 'dark',
      ollama_url: import.meta.env.VITE_OLLAMA_BASE_URL || 'http://localhost:11434',
      ollama_model: 'llama3.2',
      ai_context_consent: false,
      notifications_enabled: true,
      default_currency: 'INR',
      date_format: 'DD/MM/YYYY',
      created_at: now,
      updated_at: now,
    });
  }
  const existingPrefs = await db.user_preferences.where('user_id').equals(userId).first();
  if (!existingPrefs) {
    await db.user_preferences.put({
      id: userId,
      user_id: userId,
      dashboard_layout: [
        { id: 'overview', title: 'Financial Overview', visible: true, order: 0, span: '2' },
        { id: 'tasks', title: "Today's Tasks", visible: true, order: 1, span: '1' },
        { id: 'habits', title: 'Habit Progress', visible: true, order: 2, span: '1' },
        { id: 'projects', title: 'Active Projects', visible: true, order: 3, span: '1' },
        { id: 'events', title: 'Upcoming Events', visible: true, order: 4, span: '1' },
        { id: 'memories', title: 'Recent Memories', visible: true, order: 5, span: '1' },
        { id: 'insights', title: 'AI Insights', visible: true, order: 6, span: '1' },
        { id: 'activity', title: 'Recent Activity', visible: true, order: 7, span: '2' },
      ],
      hidden_widgets: [],
      sidebar_collapsed: false,
      quick_actions: ['new-memory', 'new-task', 'new-expense', 'new-project'],
      created_at: now,
      updated_at: now,
    });
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<NexusUser | null>(null);
  const [loading, setLoading] = useState(true);
  const cloudConfigured = isSupabaseConfigured();

  useEffect(() => {
    let unsubscribeRealtime = () => {};

    const init = async () => {
      const supabase = getSupabaseClient();
      if (supabase) {
        const { data } = await supabase.auth.getSession();
        if (data.session?.user) {
          const mapped = mapSupabaseUser(data.session.user);
          await ensureUserBootstrap(mapped.id, mapped.displayName);
          setUser(mapped);
          void pullFromCloud(mapped.id);
          void processSyncQueue(mapped.id);
          unsubscribeRealtime = subscribeToRealtime(mapped.id);
        }

        const { data: authListener } = supabase.auth.onAuthStateChange(async (_event, session) => {
          unsubscribeRealtime();
          if (session?.user) {
            const mapped = mapSupabaseUser(session.user);
            await ensureUserBootstrap(mapped.id, mapped.displayName);
            setUser(mapped);
            void pullFromCloud(mapped.id);
            void processSyncQueue(mapped.id);
            unsubscribeRealtime = subscribeToRealtime(mapped.id);
          } else {
            setUser(null);
          }
        });

        await refreshSyncCounts();
        setLoading(false);
        return () => {
          authListener.subscription.unsubscribe();
          unsubscribeRealtime();
        };
      }

      // No Supabase configured: check if user opted into local dev workspace
      if (typeof window !== 'undefined' && window.localStorage.getItem(LOCAL_DEV_ACTIVE_KEY) === 'true') {
        await ensureUserBootstrap(LOCAL_DEV_USER_ID, 'Local Developer');
        setUser({
          id: LOCAL_DEV_USER_ID,
          email: 'local@nexus.dev',
          displayName: 'Local Developer',
          isLocalDev: true,
        });
      }
      await refreshSyncCounts();
      setLoading(false);
      return () => {};
    };

    const cleanupPromise = init();
    return () => {
      void cleanupPromise.then((fn) => {
        if (typeof fn === 'function') fn();
      });
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) return { error: 'Supabase is not configured.' };
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: error.message };
    return {};
  };

  const signUp = async (email: string, password: string, fullName: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) return { error: 'Supabase is not configured.' };
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName, display_name: fullName || email.split('@')[0] },
      },
    });
    if (error) return { error: error.message };
    if (!data.session) {
      return { message: 'Account created! Please check your email to confirm your address before signing in.' };
    }
    return {};
  };

  const resetPassword = async (email: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) return { error: 'Supabase is not configured.' };
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/settings`,
    });
    if (error) return { error: error.message };
    return { message: 'Password reset link sent to your email.' };
  };

  const signOut = async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(LOCAL_DEV_ACTIVE_KEY);
    }
    setUser(null);
  };

  const enterLocalDevMode = async () => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LOCAL_DEV_ACTIVE_KEY, 'true');
    }
    await ensureUserBootstrap(LOCAL_DEV_USER_ID, 'Local Developer');
    setUser({
      id: LOCAL_DEV_USER_ID,
      email: 'local@nexus.dev',
      displayName: 'Local Developer',
      isLocalDev: true,
    });
  };

  const deleteLocalAccountData = async () => {
    await clearAllLocalData();
    await signOut();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        cloudConfigured,
        signIn,
        signUp,
        resetPassword,
        signOut,
        enterLocalDevMode,
        deleteLocalAccountData,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
