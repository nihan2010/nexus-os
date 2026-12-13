import { describe, expect, it } from 'vitest';
import { computeFormSuggestions } from '@/hooks/useFormSuggestions';
import type { Account, Project, Transaction } from '@/types/nexus';

describe('useFormSuggestions (computeFormSuggestions)', () => {
  it('suggests keyword-matched category and historical amounts for finance_expense', () => {
    const txs: Transaction[] = [
      {
        id: 't1',
        user_id: 'u1',
        account_id: 'a1',
        category_name: 'Food & Dining',
        tx_type: 'expense',
        amount: 320,
        currency: 'INR',
        tx_date: '2026-12-10',
        description: 'Lunch',
        source: 'manual',
        is_business: false,
        created_at: '2026-12-10T00:00:00Z',
        updated_at: '2026-12-10T00:00:00Z',
      },
    ];
    const accounts: Account[] = [
      {
        id: 'a1',
        user_id: 'u1',
        name: 'HDFC Savings',
        account_type: 'bank',
        currency: 'INR',
        initial_balance: 5000,
        current_balance: 4680,
        is_archived: false,
        created_at: '2026-12-10T00:00:00Z',
        updated_at: '2026-12-10T00:00:00Z',
      },
    ];

    const res = computeFormSuggestions({
      formType: 'finance_expense',
      values: { description: 'Uber airport ride', merchant: 'Uber' },
      transactions: txs,
      accounts,
      projects: [],
    });

    expect(res.category[0].value).toBe('Transport');
    expect(res.amount.some((a) => a.value === '320')).toBe(true);
    expect(res.account[0].label).toBe('HDFC Savings');
  });

  it('suggests ESP32 technologies and historical project techs for project_create', () => {
    const projects: Project[] = [
      {
        id: 'p1',
        user_id: 'u1',
        name: 'Old Bot',
        description: '',
        category: 'software',
        status: 'active',
        technologies: ['WebSockets'],
        budget: 1000,
        spent: 0,
        progress: 0,
        milestones: [],
        code_snippets: [],
        references_list: [],
        created_at: '2026-12-10T00:00:00Z',
        updated_at: '2026-12-10T00:00:00Z',
      },
    ];

    const res = computeFormSuggestions({
      formType: 'project_create',
      values: { name: 'Smart Home Hub', description: '', category: 'esp32' },
      transactions: [],
      accounts: [],
      projects,
    });

    const values = res.technologies.map((t) => t.value);
    expect(values).toContain('ESP32');
    expect(values).toContain('MQTT');
    expect(values).toContain('WebSockets');
  });
});
