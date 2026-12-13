import { describe, expect, it, vi } from 'vitest';
import { parseCommandRuleBased } from '@/services/ai-actions/parser';
import { executeNexusAction } from '@/services/ai-actions/executor';
import { NexusActionSchema } from '@/services/ai-actions/schemas';
import { db } from '@/lib/db';

describe('ai-actions parser & executor', () => {
  it('parses add_expense and add_income with INR default and inferred categories', () => {
    const exp = parseCommandRuleBased('Spent 450 on Swiggy');
    expect(exp.status).toBe('ready');
    expect(exp.action?.type).toBe('add_expense');
    if (exp.action?.type === 'add_expense') {
      expect(exp.action.amount).toBe(450);
      expect(exp.action.currency).toBe('INR');
      expect(exp.action.category).toBe('Food & Dining');
    }

    const inc = parseCommandRuleBased('Received 25000 salary');
    expect(inc.status).toBe('ready');
    expect(inc.action?.type).toBe('add_income');
    if (inc.action?.type === 'add_income') {
      expect(inc.action.amount).toBe(25000);
      expect(inc.action.category).toBe('Salary');
    }
  });

  it('requests followup when expense amount is missing', () => {
    const res = parseCommandRuleBased('Paid for Uber');
    expect(res.status).toBe('needs_followup');
    expect(res.missingField).toBe('amount');
    expect(res.followupPrompt).toMatch(/How much/i);
  });

  it('parses create_project, create_task, add_memory, and navigate intents', () => {
    const proj = parseCommandRuleBased('New project ESP32 Weather Station');
    expect(proj.status).toBe('ready');
    expect(proj.action?.type).toBe('create_project');
    if (proj.action?.type === 'create_project') {
      expect(proj.action.category).toBe('esp32');
      expect(proj.action.technologies).toContain('ESP32');
    }

    const task = parseCommandRuleBased('Add task Buy sensors urgent today');
    expect(task.status).toBe('ready');
    expect(task.action?.type).toBe('create_task');
    if (task.action?.type === 'create_task') {
      expect(task.action.priority).toBe('urgent');
    }

    const mem = parseCommandRuleBased('Save memory WiFi SSID is NexusLab');
    expect(mem.status).toBe('ready');
    expect(mem.action?.type).toBe('add_memory');

    const nav = parseCommandRuleBased('Open Finance');
    expect(nav.status).toBe('ready');
    expect(nav.action).toEqual({ type: 'navigate', route: '/finance', label: 'Finance' });
  });

  it('executes create_task against Dexie and supports undo', async () => {
    const action = NexusActionSchema.parse({
      type: 'create_task',
      title: 'Test AI Island Task',
      priority: 'high',
    });
    const navSpy = vi.fn();
    const userId = 'test-user-ai-1';

    const exec = await executeNexusAction({ action, userId, navigate: navSpy });
    expect(exec.success).toBe(true);

    const tasks = await db.tasks.where('user_id').equals(userId).toArray();
    expect(tasks.some((t) => t.title === 'Test AI Island Task')).toBe(true);

    await exec.undo?.();
    const afterUndo = await db.tasks.where('user_id').equals(userId).toArray();
    expect(afterUndo.some((t) => t.title === 'Test AI Island Task')).toBe(false);
  });
});
