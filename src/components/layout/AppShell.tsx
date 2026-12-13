import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  LayoutDashboard,
  Sparkles,
  Brain,
  Wallet,
  Briefcase,
  Cpu,
  CalendarCheck,
  Network,
  ScanText,
  Smartphone,
  BarChart3,
  Settings,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  RefreshCw,
  Wifi,
  WifiOff,
  LogOut,
  AlertTriangle,
  Menu,
  X,
  LayoutGrid,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/db';
import { useLiveQuery } from 'dexie-react-hooks';
import { saveLocalNvidiaConfig } from '@/services/nvidia/client';
import { processSyncQueue, pullFromCloud, subscribeSyncState, type SyncState } from '@/lib/sync';
import { cn } from '@/lib/utils';
import { LIQUID_SPRING } from '@/lib/motion';
import { GlobalSearchModal } from './GlobalSearchModal';
import { FloatingAIIsland } from '@/components/ai-island/FloatingAIIsland';
import { toast } from 'sonner';

const NAV_ITEMS = [
  { to: '/', label: 'Command Center', icon: LayoutDashboard },
  { to: '/intelligence', label: 'Nexus AI', icon: Sparkles },
  { to: '/memories', label: 'Memory Vault', icon: Brain },
  { to: '/finance', label: 'Finance', icon: Wallet },
  { to: '/studio', label: 'Studio Manager', icon: Briefcase },
  { to: '/projects', label: 'Project Lab', icon: Cpu },
  { to: '/planner', label: 'Life Planner', icon: CalendarCheck },
  { to: '/graph', label: 'Knowledge Graph', icon: Network },
  { to: '/scanner', label: 'Smart Scanner', icon: ScanText },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/devices', label: 'Device Hub', icon: Smartphone },
  { to: '/settings', label: 'Settings & Backup', icon: Settings },
];

const MOBILE_NAV = [
  { to: '/', label: 'Home', icon: LayoutDashboard },
  { to: '/memories', label: 'Vault', icon: Brain },
  { to: '/finance', label: 'Finance', icon: Wallet },
  { to: '/planner', label: 'Planner', icon: CalendarCheck },
  { to: '/intelligence', label: 'AI', icon: Sparkles },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, signOut, cloudConfigured } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const syncedSettings = useLiveQuery(
    () => (user?.id ? db.settings.where('user_id').equals(user.id).first() : undefined),
    [user?.id]
  );

  // Hydrate local AI config from cloud-synced user settings across devices
  useEffect(() => {
    if (syncedSettings?.nvidia_api_key || syncedSettings?.nvidia_model) {
      saveLocalNvidiaConfig(
        syncedSettings.nvidia_api_key || '',
        syncedSettings.nvidia_model || ''
      );
    }
  }, [syncedSettings?.nvidia_api_key, syncedSettings?.nvidia_model]);

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window !== 'undefined') {
      return (window.localStorage.getItem('nexus_theme') as 'dark' | 'light') || 'dark';
    }
    return 'dark';
  });
  const [syncState, setSyncState] = useState<SyncState>({
    isSyncing: false,
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    isCloudConfigured: cloudConfigured,
    pendingCount: 0,
    conflictCount: 0,
    lastSyncAt: null,
    lastError: null,
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.remove('dark');
      root.classList.add('light');
    } else {
      root.classList.remove('light');
      root.classList.add('dark');
    }
    window.localStorage.setItem('nexus_theme', theme);
  }, [theme]);

  useEffect(() => {
    const unsub = subscribeSyncState(setSyncState);
    const onOnline = () => {
      if (user && !user.isLocalDev) {
        void processSyncQueue(user.id);
        void pullFromCloud(user.id);
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', () => setSyncState((s) => ({ ...s, isOnline: false })));
    return () => {
      unsub();
      window.removeEventListener('online', onOnline);
    };
  }, [user]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleManualSync = async () => {
    if (!user || user.isLocalDev) {
      toast.info('Local Dev Mode active. Configure Supabase in Settings to enable cloud sync.');
      return;
    }
    await processSyncQueue(user.id);
    const res = await pullFromCloud(user.id);
    if (res.conflicts > 0) {
      toast.warning(`${res.conflicts} sync conflict(s) detected. Review in Settings.`);
    } else {
      toast.success(`Synchronised (${res.pulled} updated).`);
    }
  };

  const currentTitle =
    NAV_ITEMS.find((n) => n.to === location.pathname)?.label || 'NEXUS OS';

  return (
    <div className="flex min-h-screen bg-[var(--nx-bg)] text-[var(--nx-text)]">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={cn(
          'hidden md:flex flex-col nexus-glass-subtle border-r border-t-0 border-b-0 border-l-0 transition-all duration-200 shrink-0 sticky top-0 h-screen',
          collapsed ? 'w-[72px]' : 'w-60'
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-[var(--nx-border)] px-4">
          {!collapsed && (
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#A855F7] to-[#8B5CF6] text-white font-bold text-sm">
                N
              </div>
              <div>
                <div className="text-sm font-semibold tracking-tight">NEXUS OS</div>
                <div className="text-[10px] text-[var(--nx-text-muted)]">v1.0 • Connected</div>
              </div>
            </div>
          )}
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-lg p-1.5 text-[var(--nx-text-muted)] hover:bg-[var(--nx-border)]/40 hover:text-[var(--nx-text)] cursor-pointer"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label="Toggle sidebar"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-2.5 space-y-1 nexus-scrollbar">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.to === '/'
                ? location.pathname === '/'
                : location.pathname.startsWith(item.to);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                title={collapsed ? item.label : undefined}
                className={cn(
                  'relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'text-[#E9D5FF]'
                    : 'text-[var(--nx-text-muted)] hover:bg-white/5 hover:text-[var(--nx-text)]',
                  collapsed && 'justify-center px-0'
                )}
              >
                {isActive && (
                  <motion.div
                    layoutId="nexus-sidebar-pill"
                    transition={LIQUID_SPRING}
                    className="absolute inset-0 rounded-xl bg-[#A855F7]/18 border border-[#A855F7]/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
                  />
                )}
                <Icon className="relative z-10 h-4 w-4 shrink-0" />
                {!collapsed && <span className="relative z-10 truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-[var(--nx-border)] p-3 space-y-2">
          {!collapsed && (
            <div className="flex items-center justify-between rounded-xl bg-[var(--nx-card)] px-3 py-2 border border-[var(--nx-border)]">
              <div className="min-w-0">
                <div className="truncate text-xs font-medium">{user?.displayName}</div>
                <div className="truncate text-[10px] text-[var(--nx-text-muted)]">
                  {user?.isLocalDev ? 'Local Dev Mode' : user?.email}
                </div>
              </div>
              <button
                onClick={() => void signOut()}
                className="rounded-lg p-1.5 text-[var(--nx-text-muted)] hover:text-red-400 cursor-pointer"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0 pb-36 md:pb-20">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 nexus-glass-subtle border-t-0 border-l-0 border-r-0 px-4 md:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden rounded-xl border border-[var(--nx-border)] bg-[var(--nx-card)] p-2 text-[var(--nx-text)] cursor-pointer"
              aria-label="Open all modules menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1 className="truncate text-base font-semibold tracking-tight">{currentTitle}</h1>
            {user?.isLocalDev && (
              <button
                onClick={() => navigate('/settings')}
                className="hidden sm:inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-400 cursor-pointer"
              >
                <AlertTriangle className="h-3 w-3" /> Local Dev Mode (Cloud Off)
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setSearchOpen(true)}
              className="flex items-center gap-2 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-card)] px-3 py-1.5 text-xs text-[var(--nx-text-muted)] hover:border-[#A855F7]/50 hover:text-[var(--nx-text)] transition-colors cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden sm:inline rounded border border-[var(--nx-border)] px-1 text-[10px]">
                Ctrl+K
              </kbd>
            </button>

            <button
              onClick={() => void handleManualSync()}
              className="flex items-center gap-1.5 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-card)] px-2.5 py-1.5 text-xs text-[var(--nx-text-muted)] hover:text-[var(--nx-text)] cursor-pointer"
              title={
                syncState.lastSyncAt
                  ? `Last sync: ${new Date(syncState.lastSyncAt).toLocaleTimeString()}`
                  : 'Sync status'
              }
            >
              {syncState.isOnline ? (
                <Wifi className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-amber-400" />
              )}
              <RefreshCw
                className={cn('h-3.5 w-3.5', syncState.isSyncing && 'animate-spin text-[#A855F7]')}
              />
              {syncState.pendingCount > 0 && (
                <span className="rounded-full bg-[#A855F7] px-1.5 text-[10px] text-white">
                  {syncState.pendingCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              className="rounded-xl border border-[var(--nx-border)] bg-[var(--nx-card)] p-2 text-[var(--nx-text-muted)] hover:text-[var(--nx-text)] cursor-pointer"
              aria-label="Toggle theme"
              title="Toggle light/dark mode"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <motion.main
          key={location.pathname}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={LIQUID_SPRING}
          className="flex-1 p-4 md:p-6 max-w-[1440px] w-full mx-auto"
        >
          {children}
        </motion.main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 flex md:hidden items-center justify-around nexus-glass-subtle border-b-0 border-l-0 border-r-0 px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {MOBILE_NAV.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.to === '/'
              ? location.pathname === '/'
              : location.pathname.startsWith(item.to);
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={cn(
                'relative flex flex-col items-center gap-0.5 rounded-xl px-2.5 py-1 text-[10px] font-medium transition-colors',
                isActive ? 'text-[#E9D5FF]' : 'text-[var(--nx-text-muted)]'
              )}
            >
              {isActive && (
                <motion.div
                  layoutId="nexus-mobile-pill"
                  transition={LIQUID_SPRING}
                  className="absolute inset-0 rounded-xl bg-[#A855F7]/20 border border-[#A855F7]/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
                />
              )}
              <Icon className="relative z-10 h-4 w-4" />
              <span className="relative z-10">{item.label}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center gap-0.5 rounded-xl px-2.5 py-1 text-[10px] font-medium text-[var(--nx-text-muted)] hover:text-[var(--nx-text)] cursor-pointer"
          aria-label="All modules"
        >
          <LayoutGrid className="h-4 w-4" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile All-Modules Liquid Glass Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 md:hidden bg-black/65 backdrop-blur-md flex items-end"
            onClick={() => setMobileMenuOpen(false)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={LIQUID_SPRING}
              onClick={(e) => e.stopPropagation()}
              className="nexus-glass w-full rounded-t-3xl p-5 max-h-[85vh] overflow-y-auto nexus-scrollbar space-y-4"
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold">NEXUS OS Modules</div>
                  <div className="text-[11px] text-[var(--nx-text-muted)]">
                    {user?.isLocalDev ? 'Local Dev Mode' : user?.email}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl p-2 text-[var(--nx-text-muted)] hover:bg-white/10 cursor-pointer"
                  aria-label="Close modules drawer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    item.to === '/'
                      ? location.pathname === '/'
                      : location.pathname.startsWith(item.to);
                  return (
                    <button
                      key={item.to}
                      type="button"
                      onClick={() => {
                        navigate(item.to);
                        setMobileMenuOpen(false);
                      }}
                      className={cn(
                        'flex items-center gap-2.5 rounded-2xl border px-3 py-3 text-left text-xs font-medium transition-all cursor-pointer',
                        isActive
                          ? 'bg-[#A855F7]/20 border-[#A855F7]/40 text-[#E9D5FF]'
                          : 'border-white/10 bg-white/5 text-[var(--nx-text)] hover:bg-white/10'
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0 text-[#A855F7]" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-white/10 flex items-center justify-between">
                <span className="text-xs text-[var(--nx-text-muted)] truncate">{user?.displayName}</span>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void signOut();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/15 px-3 py-1.5 text-xs font-medium text-red-400 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" /> Sign Out
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      <FloatingAIIsland />
    </div>
  );
}
