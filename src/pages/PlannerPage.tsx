import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CheckSquare,
  Plus,
  Flame,
  Target,
  Calendar as CalendarIcon,
  Trash2,
  Bell,
  CheckCircle2,
  Circle,
} from 'lucide-react';
import { db } from '@/lib/db';
import { useAuth } from '@/contexts/AuthContext';
import { deleteRecord, logActivity, upsertRecord } from '@/lib/sync';
import { formatDate, formatDateTime, generateId, nowISO, todayISO } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, Input, Modal, Select } from '@/components/ui/Primitives';
import type { CalendarEvent, Goal, Habit, Task } from '@/types/nexus';
import { toast } from 'sonner';

export function PlannerPage() {
  const { user } = useAuth();
  const userId = user?.id || '';

  const tasks = useLiveQuery(() => db.tasks.where('user_id').equals(userId).toArray(), [userId]) || [];
  const habits = useLiveQuery(() => db.habits.where('user_id').equals(userId).toArray(), [userId]) || [];
  const goals = useLiveQuery(() => db.goals.where('user_id').equals(userId).toArray(), [userId]) || [];
  const events = useLiveQuery(() => db.events.where('user_id').equals(userId).toArray(), [userId]) || [];

  const [tab, setTab] = useState<'tasks' | 'habits' | 'goals' | 'calendar'>('tasks');
  const [taskModal, setTaskModal] = useState(false);
  const [habitModal, setHabitModal] = useState(false);
  const [goalModal, setGoalModal] = useState(false);
  const [eventModal, setEventModal] = useState(false);

  // Forms
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPriority, setTaskPriority] = useState<Task['priority']>('medium');
  const [taskDue, setTaskDue] = useState(todayISO());
  const [taskRecurrence, setTaskRecurrence] = useState<Task['recurrence']>('none');

  const [habitName, setHabitName] = useState('');
  const [habitFreq, setHabitFreq] = useState<'daily' | 'weekly'>('daily');

  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('100');
  const [goalUnit, setGoalUnit] = useState('%');

  const [evTitle, setEvTitle] = useState('');
  const [evStart, setEvStart] = useState('');
  const [evEnd, setEvEnd] = useState('');

  const today = todayISO();
  const completedCount = tasks.filter((t) => t.status === 'done').length;

  const requestNotifications = async () => {
    if (!('Notification' in window)) {
      toast.error('Browser notifications are not supported in this browser.');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      new Notification('NEXUS OS Reminders Enabled', {
        body: 'You will receive task and event reminders here.',
      });
    } else {
      toast.info(`Notification permission: ${perm}`);
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !taskTitle.trim()) return;
    const now = nowISO();
    const t: Task = {
      id: generateId(),
      user_id: user.id,
      title: taskTitle.trim(),
      description: '',
      priority: taskPriority,
      status: 'todo',
      due_date: taskDue || null,
      due_time: null,
      recurrence: taskRecurrence,
      reminder_enabled: false,
      completed_at: null,
      created_at: now,
      updated_at: now,
    };
    await upsertRecord('tasks', t);
    await logActivity(user.id, 'planner', 'create', `Created task "${t.title}"`, 'task', t.id);
    toast.success('Task added');
    setTaskTitle('');
    setTaskModal(false);
  };

  const toggleTask = async (t: Task) => {
    const nextStatus = t.status === 'done' ? 'todo' : 'done';
    await upsertRecord('tasks', {
      ...t,
      status: nextStatus,
      completed_at: nextStatus === 'done' ? nowISO() : null,
    });

    if (nextStatus === 'done' && t.recurrence !== 'none' && t.due_date) {
      const nextDate = new Date(t.due_date);
      if (t.recurrence === 'daily') nextDate.setDate(nextDate.getDate() + 1);
      if (t.recurrence === 'weekly') nextDate.setDate(nextDate.getDate() + 7);
      if (t.recurrence === 'monthly') nextDate.setMonth(nextDate.getMonth() + 1);
      const now = nowISO();
      await upsertRecord('tasks', {
        ...t,
        id: generateId(),
        status: 'todo',
        due_date: nextDate.toISOString().slice(0, 10),
        completed_at: null,
        created_at: now,
        updated_at: now,
      });
      toast.info(`Recurring task scheduled for ${nextDate.toISOString().slice(0, 10)}`);
    }
  };

  const handleAddHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !habitName.trim()) return;
    const now = nowISO();
    const h: Habit = {
      id: generateId(),
      user_id: user.id,
      name: habitName.trim(),
      frequency: habitFreq,
      target_count: 1,
      current_streak: 0,
      best_streak: 0,
      completed_dates: [],
      color: '#A855F7',
      created_at: now,
      updated_at: now,
    };
    await upsertRecord('habits', h);
    toast.success('Habit added');
    setHabitName('');
    setHabitModal(false);
  };

  const toggleHabitToday = async (h: Habit) => {
    const hasToday = h.completed_dates.includes(today);
    const updatedDates = hasToday
      ? h.completed_dates.filter((d) => d !== today)
      : [...h.completed_dates, today];
    const nextStreak = hasToday ? Math.max(0, h.current_streak - 1) : h.current_streak + 1;
    await upsertRecord('habits', {
      ...h,
      completed_dates: updatedDates,
      current_streak: nextStreak,
      best_streak: Math.max(h.best_streak, nextStreak),
    });
  };

  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !goalTitle.trim()) return;
    const now = nowISO();
    const g: Goal = {
      id: generateId(),
      user_id: user.id,
      title: goalTitle.trim(),
      category: 'personal',
      target_value: parseFloat(goalTarget) || 100,
      current_value: 0,
      unit: goalUnit || '%',
      status: 'active',
      created_at: now,
      updated_at: now,
    };
    await upsertRecord('goals', g);
    toast.success('Goal created');
    setGoalTitle('');
    setGoalModal(false);
  };

  const incrementGoal = async (g: Goal, delta: number) => {
    const nextVal = Math.max(0, Math.min(g.target_value, g.current_value + delta));
    await upsertRecord('goals', {
      ...g,
      current_value: nextVal,
      status: nextVal >= g.target_value ? 'completed' : 'active',
    });
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !evTitle.trim() || !evStart) return;
    const now = nowISO();
    const ev: CalendarEvent = {
      id: generateId(),
      user_id: user.id,
      title: evTitle.trim(),
      start_at: new Date(evStart).toISOString(),
      end_at: evEnd ? new Date(evEnd).toISOString() : new Date(evStart).toISOString(),
      all_day: false,
      color: '#8B5CF6',
      created_at: now,
      updated_at: now,
    };
    await upsertRecord('events', ev);
    toast.success('Event scheduled');
    setEvTitle('');
    setEventModal(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-xl border border-[var(--nx-border)] bg-[var(--nx-card)] p-1">
          {(['tasks', 'habits', 'goals', 'calendar'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-all cursor-pointer ${
                tab === t ? 'bg-[#A855F7] text-white' : 'text-[var(--nx-text-muted)] hover:text-[var(--nx-text)]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => void requestNotifications()}>
            <Bell className="h-3.5 w-3.5" /> Reminders
          </Button>
          {tab === 'tasks' && (
            <Button size="sm" onClick={() => setTaskModal(true)}>
              <Plus className="h-3.5 w-3.5" /> Add Task
            </Button>
          )}
          {tab === 'habits' && (
            <Button size="sm" onClick={() => setHabitModal(true)}>
              <Plus className="h-3.5 w-3.5" /> Add Habit
            </Button>
          )}
          {tab === 'goals' && (
            <Button size="sm" onClick={() => setGoalModal(true)}>
              <Plus className="h-3.5 w-3.5" /> Add Goal
            </Button>
          )}
          {tab === 'calendar' && (
            <Button size="sm" onClick={() => setEventModal(true)}>
              <Plus className="h-3.5 w-3.5" /> Add Event
            </Button>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="p-4">
          <div className="text-xs text-[var(--nx-text-muted)]">Open Tasks</div>
          <div className="text-xl font-semibold mt-1">{tasks.length - completedCount}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[var(--nx-text-muted)]">Completed</div>
          <div className="text-xl font-semibold text-emerald-400 mt-1">{completedCount}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[var(--nx-text-muted)]">Active Habits</div>
          <div className="text-xl font-semibold text-amber-400 mt-1">{habits.length}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[var(--nx-text-muted)]">Upcoming Events</div>
          <div className="text-xl font-semibold text-[#A855F7] mt-1">{events.length}</div>
        </Card>
      </div>

      {tab === 'tasks' && (
        <Card className="space-y-2">
          {tasks.length === 0 ? (
            <EmptyState
              icon={<CheckSquare className="h-5 w-5" />}
              title="No tasks yet"
              description="Plan your day with priorities, due dates, and recurring tasks."
              action={<Button size="sm" onClick={() => setTaskModal(true)}>Create Task</Button>}
            />
          ) : (
            tasks
              .slice()
              .sort((a) => (a.status === 'done' ? 1 : -1))
              .map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]/50 px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <button onClick={() => void toggleTask(t)} className="cursor-pointer shrink-0">
                      {t.status === 'done' ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      ) : (
                        <Circle className="h-4 w-4 text-[var(--nx-text-muted)]" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <div className={`text-sm font-medium truncate ${t.status === 'done' ? 'line-through text-[var(--nx-text-muted)]' : ''}`}>
                        {t.title}
                      </div>
                      <div className="text-[11px] text-[var(--nx-text-muted)]">
                        {t.due_date ? `Due ${formatDate(t.due_date)}` : 'No due date'}
                        {t.recurrence !== 'none' ? ` • Repeats ${t.recurrence}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant={t.priority === 'urgent' || t.priority === 'high' ? 'danger' : 'default'}>
                      {t.priority}
                    </Badge>
                    <button
                      onClick={() => void deleteRecord('tasks', t.id, userId)}
                      className="text-[var(--nx-text-muted)] hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
          )}
        </Card>
      )}

      {tab === 'habits' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {habits.length === 0 ? (
            <div className="md:col-span-2">
              <EmptyState
                icon={<Flame className="h-5 w-5" />}
                title="No habits tracked"
                description="Build consistency with daily and weekly habit streaks."
                action={<Button size="sm" onClick={() => setHabitModal(true)}>Add Habit</Button>}
              />
            </div>
          ) : (
            habits.map((h) => {
              const doneToday = h.completed_dates.includes(today);
              return (
                <Card key={h.id} className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-semibold">{h.name}</div>
                    <div className="text-xs text-[var(--nx-text-muted)]">
                      Current Streak: {h.current_streak} • Best: {h.best_streak}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant={doneToday ? 'primary' : 'outline'}
                      onClick={() => void toggleHabitToday(h)}
                    >
                      {doneToday ? 'Done Today ✓' : 'Check In'}
                    </Button>
                    <button
                      onClick={() => void deleteRecord('habits', h.id, userId)}
                      className="text-[var(--nx-text-muted)] hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </Card>
              );
            })
          )}
        </div>
      )}

      {tab === 'goals' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {goals.length === 0 ? (
            <div className="md:col-span-2">
              <EmptyState
                icon={<Target className="h-5 w-5" />}
                title="No goals yet"
                description="Set measurable milestones for your personal and technical growth."
                action={<Button size="sm" onClick={() => setGoalModal(true)}>Add Goal</Button>}
              />
            </div>
          ) : (
            goals.map((g) => {
              const pct = Math.min(100, Math.round((g.current_value / g.target_value) * 100));
              return (
                <Card key={g.id} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="text-sm font-semibold">{g.title}</div>
                    <Badge variant={g.status === 'completed' ? 'success' : 'accent'}>
                      {g.current_value} / {g.target_value} {g.unit}
                    </Badge>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[var(--nx-border)]">
                    <div className="h-2 rounded-full bg-[#A855F7]" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => void incrementGoal(g, 10)}>
                        +10 {g.unit}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => void incrementGoal(g, -10)}>
                        -10
                      </Button>
                    </div>
                    <button
                      onClick={() => void deleteRecord('goals', g.id, userId)}
                      className="text-[var(--nx-text-muted)] hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </Card>
              );
            })
          )}
        </div>
      )}

      {tab === 'calendar' && (
        <Card className="space-y-3">
          {events.length === 0 ? (
            <EmptyState
              icon={<CalendarIcon className="h-5 w-5" />}
              title="Calendar is clear"
              description="Schedule events, meetings, and deadlines."
              action={<Button size="sm" onClick={() => setEventModal(true)}>Schedule Event</Button>}
            />
          ) : (
            events
              .slice()
              .sort((a, b) => a.start_at.localeCompare(b.start_at))
              .map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-center justify-between rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]/50 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <div className="font-semibold text-sm">{ev.title}</div>
                    <div className="text-[var(--nx-text-muted)]">{formatDateTime(ev.start_at)}</div>
                  </div>
                  <button
                    onClick={() => void deleteRecord('events', ev.id, userId)}
                    className="text-[var(--nx-text-muted)] hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
          )}
        </Card>
      )}

      {/* Modals */}
      <Modal open={taskModal} onClose={() => setTaskModal(false)} title="New Task">
        <form onSubmit={handleAddTask} className="space-y-3">
          <Input required placeholder="Task title" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Select value={taskPriority} onChange={(e) => setTaskPriority(e.target.value as Task['priority'])}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </Select>
            <Select value={taskRecurrence} onChange={(e) => setTaskRecurrence(e.target.value as Task['recurrence'])}>
              <option value="none">No Repeat</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </Select>
          </div>
          <Input type="date" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setTaskModal(false)}>Cancel</Button>
            <Button type="submit">Add Task</Button>
          </div>
        </form>
      </Modal>

      <Modal open={habitModal} onClose={() => setHabitModal(false)} title="New Habit">
        <form onSubmit={handleAddHabit} className="space-y-3">
          <Input required placeholder="Habit name (e.g., 30m Reading)" value={habitName} onChange={(e) => setHabitName(e.target.value)} />
          <Select value={habitFreq} onChange={(e) => setHabitFreq(e.target.value as 'daily' | 'weekly')}>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </Select>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setHabitModal(false)}>Cancel</Button>
            <Button type="submit">Create Habit</Button>
          </div>
        </form>
      </Modal>

      <Modal open={goalModal} onClose={() => setGoalModal(false)} title="New Goal">
        <form onSubmit={handleAddGoal} className="space-y-3">
          <Input required placeholder="Goal title" value={goalTitle} onChange={(e) => setGoalTitle(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Input type="number" required placeholder="Target value" value={goalTarget} onChange={(e) => setGoalTarget(e.target.value)} />
            <Input placeholder="Unit (%, km, hrs)" value={goalUnit} onChange={(e) => setGoalUnit(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setGoalModal(false)}>Cancel</Button>
            <Button type="submit">Create Goal</Button>
          </div>
        </form>
      </Modal>

      <Modal open={eventModal} onClose={() => setEventModal(false)} title="Schedule Event">
        <form onSubmit={handleAddEvent} className="space-y-3">
          <Input required placeholder="Event title" value={evTitle} onChange={(e) => setEvTitle(e.target.value)} />
          <Input required type="datetime-local" value={evStart} onChange={(e) => setEvStart(e.target.value)} />
          <Input type="datetime-local" value={evEnd} onChange={(e) => setEvEnd(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEventModal(false)}>Cancel</Button>
            <Button type="submit">Schedule</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
