import { describe, expect, it, vi } from 'vitest';
import { parseCommandRuleBased } from '@/services/ai-actions/parser';
import { executeNexusAction } from '@/services/ai-actions/executor';
import { NexusActionSchema } from '@/services/ai-actions/schemas';
import { db } from '@/lib/db';

describe('ai-actions parser & executor', () => {
  it('parses add_expense with inferred category and validates via Zod', () => {
    const res = parseCommandRuleBased('Spent 450 on Swiggy');
    expect(res.status).toBe('ready');
    expect(res.action?.type).toBe('add_expense');
    if (res.action?.type === 'add_expense') {
      expect(res.action.amount).toBe(450);
      expect(res.action.category).toBe('Food & Dining');
    }
  });

  it('requests followup when expense amount is missing', () => {
    const res = parseCommandRuleBased('Paid for Uber');
    expect(res.status).toBe('needs_followup');
    expect(res.missingField).toBe('amount');
    expect(res.followupPrompt).toMatch(/How much/i);
  });

  it('parses add_project, add_task, create_memory, and navigate intents', () => {
    const proj = parseCommandRuleBased('New project ESP32 Weather Station');
    expect(proj.status).toBe('ready');
    expect(proj.action?.type).toBe('add_project');
    if (proj.action?.type === 'add_project') {
      expect(proj.action.category).toBe('esp32');
      expect(proj.action.technologies).toContain('ESP32');
    }

    const task = parseCommandRuleBased('Add task Buy sensors urgent today');
    expect(task.status).toBe('ready');
    expect(task.action?.type).toBe('add_task');
    if (task.action?.type === 'add_task') {
      expect(task.action.priority).toBe('urgent');
    }

    const mem = parseCommandRuleBased('Save memory WiFi SSID is NexusLab');
    expect(mem.status).toBe('ready');
    expect(mem.action?.type).toBe('create_memory');

    const nav = parseCommandRuleBased('Open Finance');
    expect(nav.status).toBe('ready');
    expect(nav.action).toEqual({ type: 'navigate', route: '/finance', label: 'Finance' });
  });

  it('executes add_task against Dexie and supports undo', async () => {
    const action = NexusActionSchema.parse({
      type: 'add_task',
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
