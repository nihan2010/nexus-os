import React, { useState } from 'react';
import { ShieldCheck, Cloud, CloudOff, KeyRound, Mail, Lock, User, ArrowRight, Sparkles } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { saveRuntimeSupabaseConfig, isSupabaseConfigured } from '@/lib/supabase';
import { Button, GlassCard, Input, Badge } from '@/components/ui/Primitives';
import { toast } from 'sonner';

export function AuthPage() {
  const { signIn, signUp, resetPassword, enterLocalDevMode } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [showSetup, setShowSetup] = useState(!isSupabaseConfigured());
  const [sbUrl, setSbUrl] = useState('');
  const [sbKey, setSbKey] = useState('');

  const configured = isSupabaseConfigured();

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await signIn(email, password);
        if (res.error) toast.error(res.error);
      } else if (mode === 'signup') {
        const res = await signUp(email, password, fullName);
        if (res.error) toast.error(res.error);
        else if (res.message) toast.success(res.message);
      } else {
        const res = await resetPassword(email);
        if (res.error) toast.error(res.error);
        else if (res.message) toast.success(res.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveSupabase = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sbUrl.startsWith('https://') || sbKey.length < 20) {
      toast.error('Enter a valid Supabase Project URL (https://...) and Publishable/Anon Key.');
      return;
    }
    saveRuntimeSupabaseConfig(sbUrl, sbKey);
    toast.success('Supabase credentials saved. Reloading connection...');
    window.location.reload();
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-[var(--nx-bg)] p-4 overflow-hidden">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-[#A855F7]/15 blur-[120px]" />

      <div className="relative z-10 w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#A855F7]/40 bg-[#A855F7]/10 shadow-lg shadow-[#A855F7]/10">
            <Sparkles className="h-7 w-7 text-[#A855F7]" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--nx-text)]">NEXUS OS</h1>
          <p className="text-xs uppercase tracking-[0.2em] text-[var(--nx-text-muted)]">
            Your Life. Connected.
          </p>
        </div>

        <GlassCard className="space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {configured ? (
                <Badge variant="success">
                  <Cloud className="h-3 w-3" /> Cloud Connected
                </Badge>
              ) : (
                <Badge variant="warning">
                  <CloudOff className="h-3 w-3" /> Cloud Unconfigured
                </Badge>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowSetup((s) => !s)}
              className="text-xs text-[#A855F7] hover:underline cursor-pointer"
            >
              {showSetup ? 'Hide Setup' : 'Supabase Setup'}
            </button>
          </div>

          {showSetup && (
            <form onSubmit={handleSaveSupabase} className="space-y-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]/60 p-4">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--nx-text)]">
                <KeyRound className="h-3.5 w-3.5 text-[#A855F7]" />
                Connect Your Free Supabase Project
              </div>
              <p className="text-xs text-[var(--nx-text-muted)]">
                Paste your Supabase Project URL and Publishable (anon) Key, or set <code className="text-[#C084FC]">VITE_SUPABASE_URL</code> and <code className="text-[#C084FC]">VITE_SUPABASE_ANON_KEY</code> in <code className="text-[#C084FC]">.env</code>. Never use your service_role key.
              </p>
              <Input
                placeholder="https://your-project.supabase.co"
                value={sbUrl}
                onChange={(e) => setSbUrl(e.target.value)}
              />
              <Input
                placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
                value={sbKey}
                onChange={(e) => setSbKey(e.target.value)}
              />
              <Button type="submit" size="sm" className="w-full">
                Save & Connect Cloud
              </Button>
            </form>
          )}

          {configured ? (
            <form onSubmit={handleAuthSubmit} className="space-y-4">
              <div className="flex rounded-xl bg-[var(--nx-bg)] p-1 border border-[var(--nx-border)]">
                {(['login', 'signup', 'reset'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setMode(tab)}
                    className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition-all cursor-pointer ${
                      mode === tab
                        ? 'bg-[#A855F7] text-white'
                        : 'text-[var(--nx-text-muted)] hover:text-[var(--nx-text)]'
                    }`}
                  >
                    {tab === 'login' ? 'Sign In' : tab === 'signup' ? 'Register' : 'Reset'}
                  </button>
                ))}
              </div>

              {mode === 'signup' && (
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--nx-text-muted)]">Full Name</label>
                  <div className="relative">
                    <User className="absolute left-3 top-2.5 h-4 w-4 text-[var(--nx-text-muted)]" />
                    <Input
                      required
                      placeholder="Nihanth"
                      className="pl-9"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs text-[var(--nx-text-muted)]">Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-[var(--nx-text-muted)]" />
                  <Input
                    required
                    type="email"
                    placeholder="you@domain.com"
                    className="pl-9"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>

              {mode !== 'reset' && (
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--nx-text-muted)]">Password</label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-2.5 h-4 w-4 text-[var(--nx-text-muted)]" />
                    <Input
                      required
                      type="password"
                      placeholder="••••••••"
                      minLength={6}
                      className="pl-9"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                </div>
              )}

              <Button type="submit" disabled={submitting} className="w-full" size="lg">
                {submitting
                  ? 'Authenticating...'
                  : mode === 'login'
                    ? 'Sign In to NEXUS'
                    : mode === 'signup'
                      ? 'Create Private Account'
                      : 'Send Reset Link'}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          ) : (
            <div className="space-y-3 border-t border-[var(--nx-border)] pt-4">
              <div className="flex items-start gap-2.5 text-xs text-[var(--nx-text-muted)]">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#A855F7] mt-0.5" />
                <span>
                  You can explore and use NEXUS OS right now in <strong>Local Dev Mode</strong> (stored in IndexedDB). Cloud sync, multi-device auth, and private storage activate once Supabase is connected.
                </span>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="lg"
                className="w-full"
                onClick={() => void enterLocalDevMode()}
              >
                Enter Local Dev Workspace
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </GlassCard>

        <p className="text-center text-[11px] text-[var(--nx-text-muted)]">
          Zero-cost architecture • Row-Level Security • Offline-first cache
        </p>
      </div>
    </div>
  );
}
