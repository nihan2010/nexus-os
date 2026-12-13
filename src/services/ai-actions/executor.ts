import { db } from '@/lib/db';
import { deleteRecord, logActivity, upsertRecord } from '@/lib/sync';
import { buildTransactionHash, calculateAccountBalance } from '@/lib/financeParser';
import { formatINR, generateId, nowISO, todayISO } from '@/lib/utils';
import type { NexusAction } from './schemas';
import type { Account, Memory, Project, Task, Transaction } from '@/types/nexus';

export interface ExecutionResult {
  success: boolean;
  message: string;
  navigateTo?: string;
  undo?: () => Promise<void>;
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
      const accounts = await db.accounts.where('user_id').equals(userId).toArray();
      let targetAcc: Account | undefined = accounts.find(
        (a) => !a.is_archived && action.accountName && a.name.toLowerCase().includes(action.accountName.toLowerCase())
      ) || accounts.find((a) => !a.is_archived);

      let createdDefaultAccount = false;
      if (!targetAcc) {
        targetAcc = {
          id: generateId(),
          user_id: userId,
          name: 'Primary Wallet',
          account_type: 'upi',
          currency: 'INR',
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

      const txDate = action.date || todayISO();
      const tx: Transaction = {
        id: generateId(),
        user_id: userId,
        account_id: targetAcc.id,
        to_account_id: null,
        category_id: null,
        category_name: action.category,
        tx_type: 'expense',
        amount: action.amount,
        currency: 'INR',
        tx_date: txDate,
        description: action.description,
        merchant: action.merchant || '',
        reference_hash: buildTransactionHash(txDate, action.amount, 'expense', action.description),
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
      await logActivity(userId, 'finance', 'create', `AI Island added expense ${formatINR(tx.amount)} (${tx.category_name})`, 'transaction', tx.id);

      const capturedAcc = targetAcc;
      return {
        success: true,
        message: `Recorded ${formatINR(action.amount)} expense under ${action.category} (${capturedAcc.name}).`,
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

    case 'add_project': {
      const project: Project = {
        id: generateId(),
        user_id: userId,
        client_id: null,
        name: action.name,
        description: action.description,
        category: action.category,
        status: 'active',
        technologies: action.technologies,
        budget: action.budget,
        spent: 0,
        progress: 0,
        milestones: [],
        code_snippets: [],
        references_list: [],
        notes: '',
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

    case 'add_task': {
      const task: Task = {
        id: generateId(),
        user_id: userId,
        title: action.title,
        description: '',
        priority: action.priority,
        status: 'todo',
        due_date: action.dueDate || null,
        due_time: null,
        recurrence: action.recurrence,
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

    case 'create_memory': {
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
