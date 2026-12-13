import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Cpu,
  Plus,
  Trash2,
  Code2,
  Package,
  CheckCircle2,
  Circle,
  Copy,
  ArrowLeft,
} from 'lucide-react';
import { db } from '@/lib/db';
import { useAuth } from '@/contexts/AuthContext';
import { useFormSuggestions } from '@/hooks/useFormSuggestions';
import { deleteRecord, logActivity, upsertRecord } from '@/lib/sync';
import { formatINR, generateId, nowISO } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, Input, Modal, Select, Textarea } from '@/components/ui/Primitives';
import type { Project, ProjectCategory, ProjectComponent, ProjectStatus, ProjectTask } from '@/types/nexus';
import { toast } from 'sonner';

const CATEGORIES: ProjectCategory[] = ['electronics', 'esp32', 'arduino', 'software', 'website', 'client', 'other'];

export function ProjectLabPage() {
  const { user } = useAuth();
  const userId = user?.id || '';

  const projects = useLiveQuery(() => db.projects.where('user_id').equals(userId).toArray(), [userId]) || [];
  const projectTasks = useLiveQuery(() => db.project_tasks.where('user_id').equals(userId).toArray(), [userId]) || [];
  const components = useLiveQuery(() => db.project_components.where('user_id').equals(userId).toArray(), [userId]) || [];

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // Create project form
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [category, setCategory] = useState<ProjectCategory>('esp32');
  const [techInput, setTechInput] = useState('');
  const [budget, setBudget] = useState('0');

  // Inside project forms
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [compName, setCompName] = useState('');
  const [compQty, setCompQty] = useState('1');
  const [compCost, setCompCost] = useState('0');
  const [snipTitle, setSnipTitle] = useState('');
  const [snipCode, setSnipCode] = useState('');

  const projectSuggestions = useFormSuggestions({
    formType: 'project_create',
    values: { name, description: desc, category },
    userId,
  });

  const selectedProject = projects.find((p) => p.id === selectedId) || null;

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !name.trim()) return;
    const now = nowISO();
    const p: Project = {
      id: generateId(),
      user_id: user.id,
      client_id: null,
      name: name.trim(),
      description: desc.trim(),
      category,
      status: 'active',
      technologies: techInput.split(',').map((t) => t.trim()).filter(Boolean),
      budget: parseFloat(budget) || 0,
      spent: 0,
      progress: 0,
      milestones: [],
      code_snippets: [],
      references_list: [],
      notes: '',
      created_at: now,
      updated_at: now,
    };
    await upsertRecord('projects', p);
    await logActivity(user.id, 'projects', 'create', `Created project "${p.name}"`, 'project', p.id);
    toast.success('Project created');
    setName('');
    setDesc('');
    setTechInput('');
    setCreateOpen(false);
    setSelectedId(p.id);
  };

  const addTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedProject || !newTaskTitle.trim()) return;
    const now = nowISO();
    const t: ProjectTask = {
      id: generateId(),
      user_id: user.id,
      project_id: selectedProject.id,
      title: newTaskTitle.trim(),
      status: 'todo',
      priority: 'medium',
      created_at: now,
      updated_at: now,
    };
    await upsertRecord('project_tasks', t);
    setNewTaskTitle('');
  };

  const toggleProjectTask = async (t: ProjectTask) => {
    const next = t.status === 'done' ? 'todo' : 'done';
    await upsertRecord('project_tasks', { ...t, status: next });
    if (selectedProject) {
      const tasksForProj = projectTasks.filter((pt) => pt.project_id === selectedProject.id);
      const doneCount = tasksForProj.filter((pt) => (pt.id === t.id ? next === 'done' : pt.status === 'done')).length;
      const pct = tasksForProj.length > 0 ? Math.round((doneCount / tasksForProj.length) * 100) : selectedProject.progress;
      await upsertRecord('projects', { ...selectedProject, progress: pct });
    }
  };

  const addComponent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedProject || !compName.trim()) return;
    const now = nowISO();
    const c: ProjectComponent = {
      id: generateId(),
      user_id: user.id,
      project_id: selectedProject.id,
      name: compName.trim(),
      quantity: parseInt(compQty, 10) || 1,
      unit_cost: parseFloat(compCost) || 0,
      status: 'needed',
      created_at: now,
      updated_at: now,
    };
    await upsertRecord('project_components', c);
    setCompName('');
    setCompQty('1');
    setCompCost('0');
  };

  const addSnippet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject || !snipTitle.trim() || !snipCode.trim()) return;
    const updated = [
      ...selectedProject.code_snippets,
      { id: generateId(), title: snipTitle.trim(), language: 'cpp', code: snipCode },
    ];
    await upsertRecord('projects', { ...selectedProject, code_snippets: updated });
    setSnipTitle('');
    setSnipCode('');
    toast.success('Snippet saved');
  };

  if (selectedProject) {
    const pTasks = projectTasks.filter((t) => t.project_id === selectedProject.id);
    const pComps = components.filter((c) => c.project_id === selectedProject.id);
    const bomTotal = pComps.reduce((s, c) => s + c.quantity * c.unit_cost, 0);

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button size="sm" variant="outline" onClick={() => setSelectedId(null)}>
              <ArrowLeft className="h-4 w-4" /> All Projects
            </Button>
            <div>
              <h2 className="text-lg font-semibold">{selectedProject.name}</h2>
              <div className="flex items-center gap-2 text-xs text-[var(--nx-text-muted)]">
                <Badge variant="accent">{selectedProject.category.toUpperCase()}</Badge>
                <span>Progress: {selectedProject.progress}%</span>
                <span>• Budget: {formatINR(selectedProject.budget)}</span>
              </div>
            </div>
          </div>

          <Select
            className="w-36"
            value={selectedProject.status}
            onChange={(e) =>
              void upsertRecord('projects', { ...selectedProject, status: e.target.value as ProjectStatus })
            }
          >
            <option value="planning">Planning</option>
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="completed">Completed</option>
            <option value="archived">Archived</option>
          </Select>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Tasks */}
          <Card className="space-y-3">
            <h3 className="text-sm font-semibold">Project Tasks ({pTasks.length})</h3>
            <form onSubmit={addTask} className="flex gap-2">
              <Input placeholder="Add engineering task..." value={newTaskTitle} onChange={(e) => setNewTaskTitle(e.target.value)} />
              <Button type="submit" size="sm">Add</Button>
            </form>
            <div className="space-y-1.5">
              {pTasks.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]/40 px-3 py-2 text-xs"
                >
                  <button
                    onClick={() => void toggleProjectTask(t)}
                    className="flex items-center gap-2 text-left cursor-pointer"
                  >
                    {t.status === 'done' ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <Circle className="h-4 w-4 text-[var(--nx-text-muted)]" />
                    )}
                    <span className={t.status === 'done' ? 'line-through text-[var(--nx-text-muted)]' : ''}>
                      {t.title}
                    </span>
                  </button>
                  <button
                    onClick={() => void deleteRecord('project_tasks', t.id, userId)}
                    className="text-[var(--nx-text-muted)] hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </Card>

          {/* Components BOM */}
          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <Package className="h-4 w-4 text-[#A855F7]" /> Components & BOM
              </h3>
              <span className="text-xs font-semibold">Total: {formatINR(bomTotal)}</span>
            </div>
            <form onSubmit={addComponent} className="grid grid-cols-12 gap-2">
              <Input className="col-span-6" placeholder="Component (e.g., ESP32-S3)" value={compName} onChange={(e) => setCompName(e.target.value)} />
              <Input className="col-span-2" type="number" min="1" placeholder="Qty" value={compQty} onChange={(e) => setCompQty(e.target.value)} />
              <Input className="col-span-2" type="number" min="0" placeholder="₹" value={compCost} onChange={(e) => setCompCost(e.target.value)} />
              <Button className="col-span-2" type="submit" size="sm">Add</Button>
            </form>
            <div className="space-y-1.5">
              {pComps.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]/40 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-medium">{c.name}</span>
                    <span className="text-[var(--nx-text-muted)]"> × {c.quantity} ({formatINR(c.unit_cost)} ea)</span>
                  </div>
                  <button
                    onClick={() => void deleteRecord('project_components', c.id, userId)}
                    className="text-[var(--nx-text-muted)] hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </Card>

          {/* Code Snippets */}
          <Card className="lg:col-span-2 space-y-3">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Code2 className="h-4 w-4 text-[#A855F7]" /> Code Snippets
            </h3>
            <form onSubmit={addSnippet} className="space-y-2">
              <Input placeholder="Snippet title (e.g., WiFi Connect)" value={snipTitle} onChange={(e) => setSnipTitle(e.target.value)} />
              <Textarea rows={3} className="font-mono text-xs" placeholder="Paste code..." value={snipCode} onChange={(e) => setSnipCode(e.target.value)} />
              <Button type="submit" size="sm">Save Snippet</Button>
            </form>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {selectedProject.code_snippets.map((s) => (
                <div key={s.id} className="rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>{s.title}</span>
                    <button
                      onClick={() => {
                        void navigator.clipboard.writeText(s.code);
                        toast.success('Copied to clipboard');
                      }}
                      className="text-[var(--nx-text-muted)] hover:text-[#A855F7] cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <pre className="overflow-x-auto text-[11px] font-mono text-[var(--nx-text-muted)]">{s.code}</pre>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <p className="text-xs text-[var(--nx-text-muted)]">
          Manage ESP32, Arduino, electronics, software, and web projects.
        </p>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" /> New Project
        </Button>
      </div>

      {projects.length === 0 ? (
        <EmptyState
          icon={<Cpu className="h-6 w-6" />}
          title="Project Lab is empty"
          description="Create your first hardware or software project with BOMs, milestones, and code snippets."
          action={<Button size="sm" onClick={() => setCreateOpen(true)}>Create Project</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {projects.map((p) => (
            <Card
              key={p.id}
              className="space-y-3 hover:border-[#A855F7]/50 cursor-pointer"
              onClick={() => setSelectedId(p.id)}
            >
              <div className="flex items-center justify-between">
                <Badge variant="accent">{p.category.toUpperCase()}</Badge>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    void deleteRecord('projects', p.id, userId);
                  }}
                  className="text-[var(--nx-text-muted)] hover:text-red-400 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div>
                <h3 className="text-sm font-semibold">{p.name}</h3>
                <p className="text-xs text-[var(--nx-text-muted)] line-clamp-2 mt-1">{p.description}</p>
              </div>
              <div className="flex flex-wrap gap-1">
                {p.technologies.map((t) => (
                  <Badge key={t}>{t}</Badge>
                ))}
              </div>
              <div className="space-y-1 pt-2 border-t border-[var(--nx-border)]/60">
                <div className="flex justify-between text-[11px] text-[var(--nx-text-muted)]">
                  <span>Progress</span>
                  <span>{p.progress}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[var(--nx-border)]">
                  <div className="h-1.5 rounded-full bg-[#A855F7]" style={{ width: `${p.progress}%` }} />
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Technical Project">
        <form onSubmit={handleCreateProject} className="space-y-3">
          <Input required placeholder="Project Name" value={name} onChange={(e) => setName(e.target.value)} />
          <Select value={category} onChange={(e) => setCategory(e.target.value as ProjectCategory)}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c.toUpperCase()}</option>
            ))}
          </Select>
          <Textarea rows={3} placeholder="Description" value={desc} onChange={(e) => setDesc(e.target.value)} />
          <Input placeholder="Technologies (comma-separated: ESP32, C++, MQTT)" value={techInput} onChange={(e) => setTechInput(e.target.value)} />
          {projectSuggestions.technologies.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] text-[var(--nx-text-muted)] mr-1">
                {projectSuggestions.source === 'nvidia' ? 'NVIDIA AI:' : 'Local:'}
              </span>
              {projectSuggestions.technologies.map((chip) => (
                <button
                  key={chip.value}
                  type="button"
                  onClick={() => {
                    const current = techInput
                      .split(',')
                      .map((t) => t.trim())
                      .filter(Boolean);
                    if (!current.includes(chip.value)) {
                      setTechInput([...current, chip.value].join(', '));
                    }
                  }}
                  className="rounded-full border border-[var(--nx-border)] bg-[var(--nx-bg)] px-2.5 py-0.5 text-[11px] text-[var(--nx-text-muted)] hover:border-[#A855F7] hover:text-[#C084FC] cursor-pointer"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          )}
          <Input type="number" step="0.01" placeholder="Budget (INR)" value={budget} onChange={(e) => setBudget(e.target.value)} />
          {projectSuggestions.amount.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {projectSuggestions.amount.map((chip) => (
                <button
                  key={chip.value}
                  type="button"
                  onClick={() => setBudget(chip.value)}
                  className="rounded-full border border-[var(--nx-border)] bg-[var(--nx-bg)] px-2.5 py-0.5 text-[11px] text-[var(--nx-text-muted)] hover:border-[#A855F7] hover:text-[#C084FC] cursor-pointer"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit">Create Project</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
