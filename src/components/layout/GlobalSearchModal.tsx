import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Brain, CheckSquare, FolderGit2, Users, IndianRupee, ArrowRight } from 'lucide-react';
import { db } from '@/lib/db';
import { useAuth } from '@/contexts/AuthContext';
import { formatINR } from '@/lib/utils';

interface SearchResult {
  id: string;
  title: string;
  subtitle: string;
  type: 'memory' | 'task' | 'project' | 'client' | 'transaction';
  route: string;
}

export function GlobalSearchModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    if (!user) return;

    const run = async () => {
      const q = query.trim().toLowerCase();
      const [memories, tasks, projects, clients, transactions] = await Promise.all([
        db.memories.where('user_id').equals(user.id).toArray(),
        db.tasks.where('user_id').equals(user.id).toArray(),
        db.projects.where('user_id').equals(user.id).toArray(),
        db.clients.where('user_id').equals(user.id).toArray(),
        db.transactions.where('user_id').equals(user.id).toArray(),
      ]);

      const out: SearchResult[] = [];

      for (const m of memories) {
        if (!q || `${m.title} ${m.content} ${m.tags.join(' ')}`.toLowerCase().includes(q)) {
          out.push({
            id: m.id,
            title: m.title,
            subtitle: `Memory • ${m.memory_type} • ${m.category}`,
            type: 'memory',
            route: '/memories',
          });
        }
      }

      for (const t of tasks) {
        if (!q || `${t.title} ${t.description || ''}`.toLowerCase().includes(q)) {
          out.push({
            id: t.id,
            title: t.title,
            subtitle: `Task • ${t.priority} • ${t.status}`,
            type: 'task',
            route: '/planner',
          });
        }
      }

      for (const p of projects) {
        if (!q || `${p.name} ${p.description} ${p.technologies.join(' ')}`.toLowerCase().includes(q)) {
          out.push({
            id: p.id,
            title: p.name,
            subtitle: `Project • ${p.category} • ${p.progress}%`,
            type: 'project',
            route: '/projects',
          });
        }
      }

      for (const c of clients) {
        if (!q || `${c.name} ${c.company || ''}`.toLowerCase().includes(q)) {
          out.push({
            id: c.id,
            title: c.name,
            subtitle: `Client • ${c.company || 'Independent'}`,
            type: 'client',
            route: '/studio',
          });
        }
      }

      for (const tx of transactions.slice(0, 50)) {
        if (!q || `${tx.description} ${tx.merchant || ''} ${tx.category_name}`.toLowerCase().includes(q)) {
          out.push({
            id: tx.id,
            title: tx.description || tx.category_name,
            subtitle: `${tx.tx_type.toUpperCase()} • ${formatINR(tx.amount)} • ${tx.tx_date}`,
            type: 'transaction',
            route: '/finance',
          });
        }
      }

      setResults(out.slice(0, 14));
    };

    void run();
  }, [open, query, user]);

  if (!open) return null;

  const iconFor = (type: SearchResult['type']) => {
    switch (type) {
      case 'memory':
        return <Brain className="h-4 w-4 text-[#A855F7]" />;
      case 'task':
        return <CheckSquare className="h-4 w-4 text-emerald-400" />;
      case 'project':
        return <FolderGit2 className="h-4 w-4 text-sky-400" />;
      case 'client':
        return <Users className="h-4 w-4 text-amber-400" />;
      case 'transaction':
        return <IndianRupee className="h-4 w-4 text-pink-400" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 pt-20 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-card)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[var(--nx-border)] px-4 py-3">
          <Search className="h-4 w-4 text-[#A855F7]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search memories, tasks, projects, clients, transactions..."
            className="w-full bg-transparent text-sm text-[var(--nx-text)] placeholder:text-[var(--nx-text-muted)] focus:outline-none"
          />
          <kbd className="rounded-md border border-[var(--nx-border)] px-1.5 py-0.5 text-[10px] text-[var(--nx-text-muted)]">
            ESC
          </kbd>
        </div>

        <div className="max-h-96 overflow-y-auto p-2 nexus-scrollbar">
          {results.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--nx-text-muted)]">
              No matching records found.
            </div>
          ) : (
            results.map((item) => (
              <button
                key={`${item.type}-${item.id}`}
                onClick={() => {
                  navigate(item.route);
                  onClose();
                }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[var(--nx-border)]/40 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {iconFor(item.type)}
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-[var(--nx-text)]">{item.title}</div>
                    <div className="truncate text-xs text-[var(--nx-text-muted)]">{item.subtitle}</div>
                  </div>
                </div>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--nx-text-muted)]" />
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
