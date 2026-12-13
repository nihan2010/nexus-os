import { z } from 'zod';

export const AddExpenseActionSchema = z.object({
  type: z.literal('add_expense'),
  amount: z.number().positive('Amount must be greater than 0'),
  category: z.string().min(1).default('General'),
  description: z.string().min(1).default('Expense'),
  merchant: z.string().optional(),
  accountName: z.string().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const AddProjectActionSchema = z.object({
  type: z.literal('add_project'),
  name: z.string().min(1, 'Project name is required'),
  category: z
    .enum(['electronics', 'esp32', 'arduino', 'software', 'website', 'client', 'other'])
    .default('software'),
  description: z.string().default(''),
  technologies: z.array(z.string()).default([]),
  budget: z.number().min(0).default(0),
});

export const AddTaskActionSchema = z.object({
  type: z.literal('add_task'),
  title: z.string().min(1, 'Task title is required'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  recurrence: z.enum(['none', 'daily', 'weekly', 'monthly']).default('none'),
});

export const CreateMemoryActionSchema = z.object({
  type: z.literal('create_memory'),
  title: z.string().min(1, 'Memory title is required'),
  content: z.string().default(''),
  memoryType: z.enum(['note', 'idea', 'link', 'image', 'pdf', 'document']).default('note'),
  category: z.string().default('General'),
  tags: z.array(z.string()).default([]),
});

export const NavigateActionSchema = z.object({
  type: z.literal('navigate'),
  route: z.enum([
    '/',
    '/intelligence',
    '/memories',
    '/finance',
    '/studio',
    '/projects',
    '/planner',
    '/graph',
    '/scanner',
    '/devices',
    '/analytics',
    '/settings',
  ]),
  label: z.string().optional(),
});

export const NexusActionSchema = z.discriminatedUnion('type', [
  AddExpenseActionSchema,
  AddProjectActionSchema,
  AddTaskActionSchema,
  CreateMemoryActionSchema,
  NavigateActionSchema,
]);

export type NexusAction = z.infer<typeof NexusActionSchema>;

export interface ParsedActionResult {
  status: 'ready' | 'needs_followup' | 'unknown';
  action?: NexusAction;
  missingField?: string;
  followupPrompt?: string;
  partialDraft?: Record<string, unknown>;
  engine: 'ollama' | 'rule-based';
}
