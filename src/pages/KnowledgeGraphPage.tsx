import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate } from 'react-router-dom';
import { Network, Plus, Trash2, ExternalLink } from 'lucide-react';
import { db } from '@/lib/db';
import { useAuth } from '@/contexts/AuthContext';
import { deleteRecord, upsertRecord } from '@/lib/sync';
import { generateId, nowISO } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, Input, Modal, Select } from '@/components/ui/Primitives';
import type { GraphEntityType, RecordLink } from '@/types/nexus';
import { toast } from 'sonner';

interface GraphNode {
  id: string;
  type: GraphEntityType;
  label: string;
  x: number;
  y: number;
  route: string;
}

const TYPE_COLORS: Record<GraphEntityType, string> = {
  memory: '#A855F7',
  project: '#38BDF8',
  task: '#10B981',
  client: '#F59E0B',
  lead: '#EC4899',
  goal: '#8B5CF6',
  event: '#6366F1',
};

export function KnowledgeGraphPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const userId = user?.id || '';

  const memories = useLiveQuery(() => db.memories.where('user_id').equals(userId).toArray(), [userId]) || [];
  const projects = useLiveQuery(() => db.projects.where('user_id').equals(userId).toArray(), [userId]) || [];
  const tasks = useLiveQuery(() => db.tasks.where('user_id').equals(userId).toArray(), [userId]) || [];
  const clients = useLiveQuery(() => db.clients.where('user_id').equals(userId).toArray(), [userId]) || [];
  const links = useLiveQuery(() => db.record_links.where('user_id').equals(userId).toArray(), [userId]) || [];

  const [linkModal, setLinkModal] = useState(false);
  const [sourceVal, setSourceVal] = useState('');
  const [targetVal, setTargetVal] = useState('');
  const [relationship, setRelationship] = useState('related_to');
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);

  const nodes = useMemo<GraphNode[]>(() => {
    const raw: Array<{ id: string; type: GraphEntityType; label: string; route: string }> = [
      ...memories.map((m) => ({ id: m.id, type: 'memory' as const, label: m.title, route: '/memories' })),
      ...projects.map((p) => ({ id: p.id, type: 'project' as const, label: p.name, route: '/projects' })),
      ...tasks.slice(0, 12).map((t) => ({ id: t.id, type: 'task' as const, label: t.title, route: '/planner' })),
      ...clients.map((c) => ({ id: c.id, type: 'client' as const, label: c.name, route: '/studio' })),
    ];

    const cx = 420;
    const cy = 260;
    return raw.map((item, idx) => {
      const angle = (idx / Math.max(1, raw.length)) * Math.PI * 2;
      const radius = 120 + (idx % 3) * 55;
      return {
        ...item,
        x: Math.round(cx + Math.cos(angle) * radius),
        y: Math.round(cy + Math.sin(angle) * radius),
      };
    });
  }, [memories, projects, tasks, clients]);

  const handleCreateLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !sourceVal || !targetVal || sourceVal === targetVal) {
      toast.error('Select two distinct records to link.');
      return;
    }
    const [source_type, source_id] = sourceVal.split('::') as [GraphEntityType, string];
    const [target_type, target_id] = targetVal.split('::') as [GraphEntityType, string];
    const now = nowISO();
    const link: RecordLink = {
      id: generateId(),
      user_id: user.id,
      source_type,
      source_id,
      target_type,
      target_id,
      relationship: relationship.trim() || 'related_to',
      created_at: now,
      updated_at: now,
    };
    await upsertRecord('record_links', link);
    toast.success('Relationship created');
    setLinkModal(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(['memory', 'project', 'task', 'client'] as const).map((t) => (
            <Badge key={t}>
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: TYPE_COLORS[t] }} />
              {t}
            </Badge>
          ))}
        </div>
        <Button size="sm" onClick={() => setLinkModal(true)} disabled={nodes.length < 2}>
          <Plus className="h-4 w-4" /> Link Records
        </Button>
      </div>

      {nodes.length === 0 ? (
        <EmptyState
          icon={<Network className="h-6 w-6" />}
          title="Knowledge Graph is empty"
          description="Create memories, projects, tasks, or clients to visualize and connect your personal knowledge network."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card className="lg:col-span-2 p-2 overflow-hidden">
            <svg viewBox="0 0 840 520" className="w-full h-[460px] rounded-xl bg-[var(--nx-bg)]">
              {/* Edges */}
              {links.map((l) => {
                const src = nodes.find((n) => n.id === l.source_id);
                const dst = nodes.find((n) => n.id === l.target_id);
                if (!src || !dst) return null;
                return (
                  <g key={l.id}>
                    <line
                      x1={src.x}
                      y1={src.y}
                      x2={dst.x}
                      y2={dst.y}
                      stroke="#A855F7"
                      strokeOpacity={0.45}
                      strokeWidth={1.8}
                    />
                  </g>
                );
              })}

              {/* Nodes */}
              {nodes.map((n) => (
                <g
                  key={n.id}
                  onClick={() => setSelectedNode(n)}
                  className="cursor-pointer"
                >
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={selectedNode?.id === n.id ? 14 : 10}
                    fill={TYPE_COLORS[n.type]}
                    stroke="#09090B"
                    strokeWidth={2}
                  />
                  <text
                    x={n.x}
                    y={n.y + 22}
                    textAnchor="middle"
                    fill="#F5F5F5"
                    fontSize={11}
                  >
                    {n.label.slice(0, 18)}
                  </text>
                </g>
              ))}
            </svg>
          </Card>

          <Card className="space-y-4">
            <h3 className="text-sm font-semibold">Node Inspector & Links</h3>
            {selectedNode ? (
              <div className="rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] p-3 space-y-2">
                <Badge variant="accent">{selectedNode.type.toUpperCase()}</Badge>
                <div className="text-sm font-semibold">{selectedNode.label}</div>
                <Button size="sm" className="w-full" onClick={() => navigate(selectedNode.route)}>
                  <ExternalLink className="h-3.5 w-3.5" /> Open Module
                </Button>
              </div>
            ) : (
              <p className="text-xs text-[var(--nx-text-muted)]">Click any node on the graph to inspect and open it.</p>
            )}

            <div className="space-y-2 pt-2 border-t border-[var(--nx-border)]">
              <div className="text-xs font-semibold text-[var(--nx-text-muted)]">
                Manual Relationships ({links.length})
              </div>
              {links.map((l) => {
                const src = nodes.find((n) => n.id === l.source_id);
                const dst = nodes.find((n) => n.id === l.target_id);
                return (
                  <div
                    key={l.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] px-3 py-2 text-xs"
                  >
                    <span className="truncate">
                      {src?.label || l.source_type} → <em>{l.relationship}</em> → {dst?.label || l.target_type}
                    </span>
                    <button
                      onClick={() => void deleteRecord('record_links', l.id, userId)}
                      className="text-[var(--nx-text-muted)] hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      )}

      <Modal open={linkModal} onClose={() => setLinkModal(false)} title="Create Knowledge Link">
        <form onSubmit={handleCreateLink} className="space-y-3">
          <Select value={sourceVal} onChange={(e) => setSourceVal(e.target.value)} required>
            <option value="">Select Source Record</option>
            {nodes.map((n) => (
              <option key={n.id} value={`${n.type}::${n.id}`}>
                [{n.type}] {n.label}
              </option>
            ))}
          </Select>
          <Input placeholder="Relationship (e.g., powers, belongs_to, references)" value={relationship} onChange={(e) => setRelationship(e.target.value)} />
          <Select value={targetVal} onChange={(e) => setTargetVal(e.target.value)} required>
            <option value="">Select Target Record</option>
            {nodes.map((n) => (
              <option key={n.id} value={`${n.type}::${n.id}`}>
                [{n.type}] {n.label}
              </option>
            ))}
          </Select>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setLinkModal(false)}>Cancel</Button>
            <Button type="submit">Create Link</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
