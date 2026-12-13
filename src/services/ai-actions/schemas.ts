import { z } from 'zod';

export const AddExpenseActionSchema = z.object({
  type: z.literal('add_expense'),
  amount: z.number().positive('Amount must be greater than 0'),
  currency: z.string().default('INR'),
  category: z.string().min(1).default('General'),
  account: z.string().optional(),
  note: z.string().min(1).default('Expense'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const AddIncomeActionSchema = z.object({
  type: z.literal('add_income'),
  amount: z.number().positive('Amount must be greater than 0'),
  currency: z.string().default('INR'),
  category: z.string().min(1).default('Income'),
  account: z.string().optional(),
  note: z.string().min(1).default('Income'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const CreateProjectActionSchema = z.object({
  type: z.literal('create_project'),
  title: z.string().min(1, 'Project title is required'),
  category: z
    .enum(['electronics', 'esp32', 'arduino', 'software', 'website', 'client', 'other'])
    .default('software'),
  budget: z.number().min(0).default(0),
  notes: z.string().default(''),
  status: z.enum(['planning', 'active', 'paused', 'completed', 'archived']).default('active'),
  technologies: z.array(z.string()).default([]),
});

export const CreateTaskActionSchema = z.object({
  type: z.literal('create_task'),
  title: z.string().min(1, 'Task title is required'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  projectOrTag: z.string().optional(),
});

export const AddMemoryActionSchema = z.object({
  type: z.literal('add_memory'),
  title: z.string().min(1, 'Memory title is required'),
  content: z.string().default(''),
  tags: z.array(z.string()).default([]),
  category: z.string().default('General'),
  memoryType: z.enum(['note', 'idea', 'link', 'image', 'pdf', 'document']).default('note'),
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
  AddIncomeActionSchema,
  CreateProjectActionSchema,
  CreateTaskActionSchema,
  AddMemoryActionSchema,
  NavigateActionSchema,
]);

export type NexusAction = z.infer<typeof NexusActionSchema>;

export interface ParsedActionResult {
  status: 'ready' | 'needs_followup' | 'unknown';
  action?: NexusAction;
  missingField?: string;
  followupPrompt?: string;
  partialDraft?: Record<string, unknown>;
  engine: 'gemini' | 'ollama' | 'rule-based';
}
