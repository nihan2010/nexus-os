import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line, CartesianGrid } from 'recharts';
import { db } from '@/lib/db';
import { useAuth } from '@/contexts/AuthContext';
import { formatDateTime, formatINR } from '@/lib/utils';
import { Card } from '@/components/ui/Primitives';

export function AnalyticsPage() {
  const { user } = useAuth();
  const userId = user?.id || '';

  const transactions = useLiveQuery(() => db.transactions.where('user_id').equals(userId).toArray(), [userId]) || [];
  const projects = useLiveQuery(() => db.projects.where('user_id').equals(userId).toArray(), [userId]) || [];
  const tasks = useLiveQuery(() => db.tasks.where('user_id').equals(userId).toArray(), [userId]) || [];
  const habits = useLiveQuery(() => db.habits.where('user_id').equals(userId).toArray(), [userId]) || [];
  const memories = useLiveQuery(() => db.memories.where('user_id').equals(userId).toArray(), [userId]) || [];
  const invoices = useLiveQuery(() => db.studio_invoices.where('user_id').equals(userId).toArray(), [userId]) || [];
  const activities = useLiveQuery(() => db.activity_logs.where('user_id').equals(userId).toArray(), [userId]) || [];

  const monthlyCashflow = useMemo(() => {
    const map: Record<string, { month: string; income: number; expense: number }> = {};
    for (const tx of transactions) {
      const m = tx.tx_date.slice(0, 7);
      if (!map[m]) map[m] = { month: m, income: 0, expense: 0 };
      if (tx.tx_type === 'income') map[m].income += Number(tx.amount);
      if (tx.tx_type === 'expense') map[m].expense += Number(tx.amount);
    }
    return Object.values(map).sort((a, b) => a.month.localeCompare(b.month));
  }, [transactions]);

  const taskDone = tasks.filter((t) => t.status === 'done').length;
  const taskRate = tasks.length > 0 ? Math.round((taskDone / tasks.length) * 100) : 0;
  const studioRevenue = invoices.reduce((s, i) => s + Number(i.paid_amount), 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <div className="text-xs text-[var(--nx-text-muted)]">Task Completion</div>
          <div className="text-2xl font-semibold mt-1">{taskRate}%</div>
          <div className="text-[11px] text-[var(--nx-text-muted)]">{taskDone} of {tasks.length} tasks</div>
        </Card>
        <Card>
          <div className="text-xs text-[var(--nx-text-muted)]">Studio Revenue</div>
          <div className="text-2xl font-semibold text-emerald-400 mt-1">{formatINR(studioRevenue)}</div>
        </Card>
        <Card>
          <div className="text-xs text-[var(--nx-text-muted)]">Memory Growth</div>
          <div className="text-2xl font-semibold text-[#A855F7] mt-1">{memories.length}</div>
          <div className="text-[11px] text-[var(--nx-text-muted)]">Indexed records</div>
        </Card>
        <Card>
          <div className="text-xs text-[var(--nx-text-muted)]">Tracked Habits</div>
          <div className="text-2xl font-semibold text-amber-400 mt-1">{habits.length}</div>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <h3 className="text-sm font-semibold mb-4">Income vs Expense Trend</h3>
          {monthlyCashflow.length === 0 ? (
            <div className="py-12 text-center text-xs text-[var(--nx-text-muted)]">No transaction data yet.</div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={monthlyCashflow}>
                  <CartesianGrid stroke="#292932" strokeDasharray="3 3" />
                  <XAxis dataKey="month" stroke="#92929D" fontSize={11} />
                  <YAxis stroke="#92929D" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: '#17171D', borderColor: '#292932', borderRadius: 12 }} />
                  <Line type="monotone" dataKey="income" stroke="#10B981" strokeWidth={2} />
                  <Line type="monotone" dataKey="expense" stroke="#F43F5E" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card>
          <h3 className="text-sm font-semibold mb-4">Project Progress</h3>
          {projects.length === 0 ? (
            <div className="py-12 text-center text-xs text-[var(--nx-text-muted)]">No projects yet.</div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={projects.map((p) => ({ name: p.name.slice(0, 14), progress: p.progress }))}>
                  <XAxis dataKey="name" stroke="#92929D" fontSize={11} />
                  <YAxis stroke="#92929D" fontSize={11} domain={[0, 100]} />
                  <Tooltip contentStyle={{ backgroundColor: '#17171D', borderColor: '#292932', borderRadius: 12 }} />
                  <Bar dataKey="progress" fill="#A855F7" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      <Card className="space-y-3">
        <h3 className="text-sm font-semibold">Activity Timeline</h3>
        {activities.length === 0 ? (
          <p className="text-xs text-[var(--nx-text-muted)]">No recorded activity yet.</p>
        ) : (
          <div className="space-y-2">
            {activities
              .slice()
              .sort((a, b) => b.created_at.localeCompare(a.created_at))
              .slice(0, 15)
              .map((a) => (
                <div key={a.id} className="flex items-center justify-between text-xs border-b border-[var(--nx-border)]/50 pb-2">
                  <span>{a.summary}</span>
                  <span className="text-[var(--nx-text-muted)]">{formatDateTime(a.created_at)}</span>
                </div>
              ))}
          </div>
        )}
      </Card>
    </div>
  );
}
