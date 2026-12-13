import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  SlidersHorizontal,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  CheckCircle2,
  Flame,
  Cpu,
  Brain,
  Calendar,
  Sparkles,
  Wallet,
  Activity,
} from 'lucide-react';
import { db } from '@/lib/db';
import { useAuth } from '@/contexts/AuthContext';
import { upsertRecord } from '@/lib/sync';
import { formatDate, formatDateTime, formatINR, todayISO } from '@/lib/utils';
import { Badge, Button, Card, GlassCard, Modal } from '@/components/ui/Primitives';
import type { DashboardWidgetConfig } from '@/types/nexus';
import { toast } from 'sonner';

const DEFAULT_WIDGETS: DashboardWidgetConfig[] = [
  { id: 'overview', title: 'Financial Overview', visible: true, order: 0, span: '2' },
  { id: 'tasks', title: "Today's Tasks", visible: true, order: 1, span: '1' },
  { id: 'habits', title: 'Habit Progress', visible: true, order: 2, span: '1' },
  { id: 'projects', title: 'Active Projects', visible: true, order: 3, span: '1' },
  { id: 'events', title: 'Upcoming Events', visible: true, order: 4, span: '1' },
  { id: 'memories', title: 'Recent Memories', visible: true, order: 5, span: '1' },
  { id: 'insights', title: 'AI Insights', visible: true, order: 6, span: '1' },
  { id: 'activity', title: 'Recent Activity', visible: true, order: 7, span: '2' },
];

export function CommandCenterPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [now, setNow] = useState(new Date());
  const [customizeOpen, setCustomizeOpen] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const userId = user?.id || '';
  const prefs = useLiveQuery(() => db.user_preferences.where('user_id').equals(userId).first(), [userId]);
  const accounts = useLiveQuery(() => db.accounts.where('user_id').equals(userId).toArray(), [userId]) || [];
  const transactions = useLiveQuery(() => db.transactions.where('user_id').equals(userId).toArray(), [userId]) || [];
  const tasks = useLiveQuery(() => db.tasks.where('user_id').equals(userId).toArray(), [userId]) || [];
  const events = useLiveQuery(() => db.events.where('user_id').equals(userId).toArray(), [userId]) || [];
  const projects = useLiveQuery(() => db.projects.where('user_id').equals(userId).toArray(), [userId]) || [];
  const memories = useLiveQuery(() => db.memories.where('user_id').equals(userId).toArray(), [userId]) || [];
  const habits = useLiveQuery(() => db.habits.where('user_id').equals(userId).toArray(), [userId]) || [];
  const activities = useLiveQuery(() => db.activity_logs.where('user_id').equals(userId).toArray(), [userId]) || [];

  const widgets: DashboardWidgetConfig[] = (
    prefs?.dashboard_layout?.length ? prefs.dashboard_layout : DEFAULT_WIDGETS
  )
    .slice()
    .sort((a, b) => a.order - b.order);

  const today = todayISO();
  const monthKey = today.slice(0, 7);

  const totalBalance = accounts
    .filter((a) => !a.is_archived)
    .reduce((sum, a) => sum + Number(a.current_balance || 0), 0);

  const monthlyIncome = transactions
    .filter((t) => t.tx_type === 'income' && t.tx_date.startsWith(monthKey))
    .reduce((s, t) => s + Number(t.amount), 0);

  const monthlyExpense = transactions
    .filter((t) => t.tx_type === 'expense' && t.tx_date.startsWith(monthKey))
    .reduce((s, t) => s + Number(t.amount), 0);

  const todaysTasks = tasks
    .filter((t) => t.status !== 'done' && (!t.due_date || t.due_date <= today))
    .slice(0, 5);

  const upcomingEvents = events
    .filter((e) => e.start_at >= new Date().toISOString())
    .sort((a, b) => a.start_at.localeCompare(b.start_at))
    .slice(0, 4);

  const activeProjects = projects.filter((p) => p.status === 'active').slice(0, 4);
  const recentMemories = memories
    .filter((m) => !m.is_archived)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, 4);

  const recentActivity = activities
    .slice()
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 6);

  const saveLayout = async (updated: DashboardWidgetConfig[]) => {
    if (!prefs) return;
    await upsertRecord('user_preferences', {
      ...prefs,
      dashboard_layout: updated.map((w, idx) => ({ ...w, order: idx })),
    });
  };

  const moveWidget = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= widgets.length) return;
    const copy = [...widgets];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    void saveLayout(copy);
  };

  const toggleWidget = (id: string) => {
    const updated = widgets.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w));
    void saveLayout(updated);
  };

  const greeting =
    now.getHours() < 12 ? 'Good morning' : now.getHours() < 17 ? 'Good afternoon' : 'Good evening';

  const renderWidget = (w: DashboardWidgetConfig) => {
    if (!w.visible) return null;
    const spanClass = w.span === '2' ? 'lg:col-span-2' : '';

    switch (w.id) {
      case 'overview':
        return (
          <GlassCard key={w.id} className={spanClass}>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Wallet className="h-4 w-4 text-[#A855F7]" />
                Financial Overview
              </div>
              <button
                onClick={() => navigate('/finance')}
                className="text-xs text-[#A855F7] hover:underline cursor-pointer"
              >
                Open Finance →
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]/60 p-4">
                <div className="text-xs text-[var(--nx-text-muted)]">Net Balance</div>
                <div className="mt-1 text-xl font-semibold tabular-nums">{formatINR(totalBalance)}</div>
              </div>
              <div className="rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]/60 p-4">
                <div className="text-xs text-[var(--nx-text-muted)]">This Month Income</div>
                <div className="mt-1 text-xl font-semibold text-emerald-400 tabular-nums">
                  {formatINR(monthlyIncome)}
                </div>
              </div>
              <div className="rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]/60 p-4">
                <div className="text-xs text-[var(--nx-text-muted)]">This Month Expense</div>
                <div className="mt-1 text-xl font-semibold text-rose-400 tabular-nums">
                  {formatINR(monthlyExpense)}
                </div>
              </div>
            </div>
          </GlassCard>
        );

      case 'tasks':
        return (
          <Card key={w.id} className={spanClass}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                Today&apos;s Tasks
              </div>
              <button
                onClick={() => navigate('/planner')}
                className="text-xs text-[#A855F7] hover:underline cursor-pointer"
              >
                Planner →
              </button>
            </div>
            {todaysTasks.length === 0 ? (
              <p className="text-xs text-[var(--nx-text-muted)] py-4">No open tasks for today.</p>
            ) : (
              <div className="space-y-2">
                {todaysTasks.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]/40 px-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium">{t.title}</span>
                    <Badge variant={t.priority === 'urgent' || t.priority === 'high' ? 'danger' : 'default'}>
                      {t.priority}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        );

      case 'habits':
        return (
          <Card key={w.id} className={spanClass}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Flame className="h-4 w-4 text-amber-400" />
                Habit Progress
              </div>
              <button
                onClick={() => navigate('/planner')}
                className="text-xs text-[#A855F7] hover:underline cursor-pointer"
              >
                Track →
              </button>
            </div>
            {habits.length === 0 ? (
              <p className="text-xs text-[var(--nx-text-muted)] py-4">No habits configured yet.</p>
            ) : (
              <div className="space-y-2">
                {habits.slice(0, 4).map((h) => {
                  const doneToday = h.completed_dates.includes(today);
                  return (
                    <div
                      key={h.id}
                      className="flex items-center justify-between rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]/40 px-3 py-2 text-xs"
                    >
                      <span className="truncate font-medium">{h.name}</span>
                      <Badge variant={doneToday ? 'success' : 'default'}>
                        {h.current_streak}d streak
                      </Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        );

      case 'projects':
        return (
          <Card key={w.id} className={spanClass}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Cpu className="h-4 w-4 text-sky-400" />
                Active Projects
              </div>
              <button
                onClick={() => navigate('/projects')}
                className="text-xs text-[#A855F7] hover:underline cursor-pointer"
              >
                Lab →
              </button>
            </div>
            {activeProjects.length === 0 ? (
              <p className="text-xs text-[var(--nx-text-muted)] py-4">No active projects.</p>
            ) : (
              <div className="space-y-2.5">
                {activeProjects.map((p) => (
                  <div key={p.id} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium truncate">{p.name}</span>
                      <span className="text-[var(--nx-text-muted)]">{p.progress}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--nx-border)]">
                      <div
                        className="h-1.5 rounded-full bg-gradient-to-r from-[#A855F7] to-[#8B5CF6]"
                        style={{ width: `${p.progress}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        );

      case 'events':
        return (
          <Card key={w.id} className={spanClass}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Calendar className="h-4 w-4 text-[#8B5CF6]" />
                Upcoming Events
              </div>
            </div>
            {upcomingEvents.length === 0 ? (
              <p className="text-xs text-[var(--nx-text-muted)] py-4">No upcoming events scheduled.</p>
            ) : (
              <div className="space-y-2">
                {upcomingEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]/40 px-3 py-2 text-xs"
                  >
                    <div className="font-medium truncate">{ev.title}</div>
                    <div className="text-[11px] text-[var(--nx-text-muted)]">{formatDateTime(ev.start_at)}</div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        );

      case 'memories':
        return (
          <Card key={w.id} className={spanClass}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Brain className="h-4 w-4 text-[#A855F7]" />
                Recent Memories
              </div>
              <button
                onClick={() => navigate('/memories')}
                className="text-xs text-[#A855F7] hover:underline cursor-pointer"
              >
                Vault →
              </button>
            </div>
            {recentMemories.length === 0 ? (
              <p className="text-xs text-[var(--nx-text-muted)] py-4">Vault is empty. Capture a note or idea.</p>
            ) : (
              <div className="space-y-2">
                {recentMemories.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]/40 px-3 py-2 text-xs"
                  >
                    <div className="font-medium truncate">{m.title}</div>
                    <div className="text-[11px] text-[var(--nx-text-muted)] truncate">{m.memory_type} • {formatDate(m.updated_at)}</div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        );

      case 'insights':
        return (
          <Card key={w.id} className={spanClass}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Sparkles className="h-4 w-4 text-[#A855F7]" />
                System Insights
              </div>
              <button
                onClick={() => navigate('/intelligence')}
                className="text-xs text-[#A855F7] hover:underline cursor-pointer"
              >
                Ask AI →
              </button>
            </div>
            <div className="space-y-2 text-xs text-[var(--nx-text-muted)]">
              <p>
                • You have <strong className="text-[var(--nx-text)]">{todaysTasks.length}</strong> open tasks and{' '}
                <strong className="text-[var(--nx-text)]">{activeProjects.length}</strong> active projects.
              </p>
              <p>
                • Monthly net cashflow:{' '}
                <strong className={monthlyIncome - monthlyExpense >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  {formatINR(monthlyIncome - monthlyExpense)}
                </strong>
              </p>
              <p>• {memories.length} records indexed in your Memory Vault.</p>
            </div>
          </Card>
        );

      case 'activity':
        return (
          <Card key={w.id} className={spanClass}>
            <div className="flex items-center gap-2 text-sm font-semibold mb-3">
              <Activity className="h-4 w-4 text-[#A855F7]" />
              Recent Activity
            </div>
            {recentActivity.length === 0 ? (
              <p className="text-xs text-[var(--nx-text-muted)]">Actions across modules will appear here.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {recentActivity.map((act) => (
                  <div
                    key={act.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]/40 px-3 py-2 text-xs"
                  >
                    <span className="truncate">{act.summary}</span>
                    <span className="text-[10px] text-[var(--nx-text-muted)] shrink-0 ml-2">
                      {formatDateTime(act.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">
            {greeting}, {user?.displayName}
          </h2>
          <p className="text-xs text-[var(--nx-text-muted)] mt-1">
            {now.toLocaleDateString('en-IN', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}{' '}
            • <span className="font-mono">{now.toLocaleTimeString('en-IN')}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => navigate('/memories')}>
            <Plus className="h-3.5 w-3.5" /> Memory
          </Button>
          <Button size="sm" variant="secondary" onClick={() => navigate('/finance')}>
            <Plus className="h-3.5 w-3.5" /> Transaction
          </Button>
          <Button size="sm" variant="secondary" onClick={() => navigate('/planner')}>
            <Plus className="h-3.5 w-3.5" /> Task
          </Button>
          <Button size="sm" variant="outline" onClick={() => setCustomizeOpen(true)}>
            <SlidersHorizontal className="h-3.5 w-3.5" /> Customize
          </Button>
        </div>
      </div>

      {/* Widget Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {widgets.map((w) => renderWidget(w))}
      </div>

      {/* Customize Layout Modal */}
      <Modal open={customizeOpen} onClose={() => setCustomizeOpen(false)} title="Customize Command Center">
        <div className="space-y-2">
          <p className="text-xs text-[var(--nx-text-muted)] mb-3">
            Reorder or toggle widgets. Preferences sync across your devices.
          </p>
          {widgets.map((w, idx) => (
            <div
              key={w.id}
              className="flex items-center justify-between rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] px-3 py-2"
            >
              <span className="text-sm font-medium">{w.title}</span>
              <div className="flex items-center gap-1">
                <Button size="icon" variant="ghost" onClick={() => moveWidget(idx, -1)} disabled={idx === 0}>
                  <ArrowUp className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => moveWidget(idx, 1)}
                  disabled={idx === widgets.length - 1}
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => toggleWidget(w.id)}
                  title={w.visible ? 'Hide widget' : 'Show widget'}
                >
                  {w.visible ? <Eye className="h-3.5 w-3.5 text-[#A855F7]" /> : <EyeOff className="h-3.5 w-3.5" />}
                </Button>
              </div>
            </div>
          ))}
          <div className="pt-3 flex justify-end">
            <Button
              size="sm"
              onClick={() => {
                toast.success('Dashboard layout saved');
                setCustomizeOpen(false);
              }}
            >
              Done
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
