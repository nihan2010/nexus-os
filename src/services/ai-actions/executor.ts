import { db } from '@/lib/db';
import { deleteRecord, logActivity, upsertRecord } from '@/lib/sync';
import { buildTransactionHash, calculateAccountBalance } from '@/lib/financeParser';
import { formatINR, generateId, nowISO, todayISO } from '@/lib/utils';
import type { NexusAction } from './schemas';
import type { Account, Memory, Project, ProjectTask, Task, Transaction } from '@/types/nexus';

export interface ExecutionResult {
  success: boolean;
  message: string;
  navigateTo?: string;
  undo?: () => Promise<void>;
}

async function recordFinanceTx(params: {
  txType: 'expense' | 'income';
  amount: number;
  currency: string;
  category: string;
  accountHint?: string;
  note: string;
  date?: string;
  userId: string;
}): Promise<ExecutionResult> {
  const { txType, amount, currency, category, accountHint, note, date, userId } = params;
  const now = nowISO();

  const accounts = await db.accounts.where('user_id').equals(userId).toArray();
  let targetAcc: Account | undefined =
    accounts.find(
      (a) =>
        !a.is_archived &&
        accountHint &&
        a.name.toLowerCase().includes(accountHint.toLowerCase())
    ) || accounts.find((a) => !a.is_archived);

  let createdDefaultAccount = false;
  if (!targetAcc) {
    targetAcc = {
      id: generateId(),
      user_id: userId,
      name: 'Primary Wallet',
      account_type: 'upi',
      currency: currency || 'INR',
      initial_balance: 0,
      current_balance: 0,
      institution: 'Default',
      is_archived: false,
      created_at: now,
      updated_at: now,
    };
    await upsertRecord('accounts', targetAcc);
    createdDefaultAccount = true;
  }

  // Resolve category against existing user categories if present
  const existingCats = await db.categories.where('user_id').equals(userId).toArray();
  const matchedCat = existingCats.find(
    (c) => c.name.toLowerCase() === category.toLowerCase()
  );

  const txDate = date || todayISO();
  const tx: Transaction = {
    id: generateId(),
    user_id: userId,
    account_id: targetAcc.id,
    to_account_id: null,
    category_id: matchedCat?.id ?? null,
    category_name: matchedCat?.name || category,
    tx_type: txType,
    amount,
    currency: currency || 'INR',
    tx_date: txDate,
    description: note,
    merchant: '',
    reference_hash: buildTransactionHash(txDate, amount, txType, note),
    source: 'manual',
    project_id: null,
    is_business: false,
    created_at: now,
    updated_at: now,
  };

  await upsertRecord('transactions', tx);
  const allTxs = await db.transactions.where('user_id').equals(userId).toArray();
  const newBal = calculateAccountBalance(targetAcc.initial_balance, targetAcc.id, allTxs);
  await upsertRecord('accounts', { ...targetAcc, current_balance: newBal });
  await logActivity(
    userId,
    'finance',
    'create',
    `AI Island recorded ${txType} ${formatINR(tx.amount)} (${tx.category_name})`,
    'transaction',
    tx.id
  );

  const capturedAcc = targetAcc;
  return {
    success: true,
    message: `Recorded ${formatINR(amount)} ${txType} under ${tx.category_name} (${capturedAcc.name}).`,
    undo: async () => {
      await deleteRecord('transactions', tx.id, userId);
      if (createdDefaultAccount) {
        await deleteRecord('accounts', capturedAcc.id, userId);
      } else {
        const remaining = await db.transactions.where('user_id').equals(userId).toArray();
        const restoredBal = calculateAccountBalance(capturedAcc.initial_balance, capturedAcc.id, remaining);
        await upsertRecord('accounts', { ...capturedAcc, current_balance: restoredBal });
      }
    },
  };
}

export async function executeNexusAction(params: {
  action: NexusAction;
  userId: string;
  navigate: (path: string) => void;
}): Promise<ExecutionResult> {
  const { action, userId, navigate } = params;
  const now = nowISO();

  switch (action.type) {
    case 'navigate': {
      navigate(action.route);
      return {
        success: true,
        message: `Navigated to ${action.label || action.route}`,
        navigateTo: action.route,
      };
    }

    case 'add_expense': {
      return recordFinanceTx({
        txType: 'expense',
        amount: action.amount,
        currency: action.currency,
        category: action.category,
        accountHint: action.account,
        note: action.note,
        date: action.date,
        userId,
      });
    }

    case 'add_income': {
      return recordFinanceTx({
        txType: 'income',
        amount: action.amount,
        currency: action.currency,
        category: action.category,
        accountHint: action.account,
        note: action.note,
        date: action.date,
        userId,
      });
    }

    case 'create_project': {
      const project: Project = {
        id: generateId(),
        user_id: userId,
        client_id: null,
        name: action.title,
        description: action.notes,
        category: action.category,
        status: action.status,
        technologies: action.technologies,
        budget: action.budget,
        spent: 0,
        progress: 0,
        milestones: [],
        code_snippets: [],
        references_list: [],
        notes: action.notes,
        created_at: now,
        updated_at: now,
      };
      await upsertRecord('projects', project);
      await logActivity(userId, 'projects', 'create', `AI Island created project "${project.name}"`, 'project', project.id);

      return {
        success: true,
        message: `Created ${project.category.toUpperCase()} project "${project.name}".`,
        undo: async () => {
          await deleteRecord('projects', project.id, userId);
        },
      };
    }

    case 'create_task': {
      // Check if projectOrTag matches an existing project
      if (action.projectOrTag) {
        const projects = await db.projects.where('user_id').equals(userId).toArray();
        const matchedProject = projects.find((p) =>
          p.name.toLowerCase().includes(action.projectOrTag!.toLowerCase())
        );
        if (matchedProject) {
          const pt: ProjectTask = {
            id: generateId(),
            user_id: userId,
            project_id: matchedProject.id,
            title: action.title,
            status: 'todo',
            priority: action.priority,
            due_date: action.dueDate || null,
            created_at: now,
            updated_at: now,
          };
          await upsertRecord('project_tasks', pt);
          await logActivity(userId, 'projects', 'create', `AI Island added task "${pt.title}" to ${matchedProject.name}`, 'project_task', pt.id);
          return {
            success: true,
            message: `Added task "${pt.title}" to project "${matchedProject.name}".`,
            undo: async () => {
              await deleteRecord('project_tasks', pt.id, userId);
            },
          };
        }
      }

      const task: Task = {
        id: generateId(),
        user_id: userId,
        title: action.title,
        description: action.projectOrTag ? `Tag: ${action.projectOrTag}` : '',
        priority: action.priority,
        status: 'todo',
        due_date: action.dueDate || null,
        due_time: null,
        recurrence: 'none',
        reminder_enabled: false,
        completed_at: null,
        created_at: now,
        updated_at: now,
      };
      await upsertRecord('tasks', task);
      await logActivity(userId, 'planner', 'create', `AI Island added task "${task.title}"`, 'task', task.id);

      return {
        success: true,
        message: `Added ${task.priority} task "${task.title}".`,
        undo: async () => {
          await deleteRecord('tasks', task.id, userId);
        },
      };
    }

    case 'add_memory': {
      const mem: Memory = {
        id: generateId(),
        user_id: userId,
        title: action.title,
        content: action.content,
        memory_type: action.memoryType,
        category: action.category,
        tags: action.tags,
        source_url: null,
        is_pinned: false,
        is_archived: false,
        metadata: {},
        created_at: now,
        updated_at: now,
      };
      await upsertRecord('memories', mem);
      await logActivity(userId, 'memories', 'create', `AI Island saved memory "${mem.title}"`, 'memory', mem.id);

      return {
        success: true,
        message: `Saved memory "${mem.title}" to Vault.`,
        undo: async () => {
          await deleteRecord('memories', mem.id, userId);
        },
      };
    }
  }
}
