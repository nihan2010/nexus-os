import { describe, expect, it } from 'vitest';
import {
  calculateAccountBalance,
  exportTransactionsToCSV,
  parseBankSMSText,
  parseTransactionsCSV,
} from '@/lib/financeParser';
import type { Transaction } from '@/types/nexus';

const baseTx = (overrides: Partial<Transaction>): Transaction => ({
  id: 'tx-1',
  user_id: 'u-1',
  account_id: 'acc-1',
  category_name: 'General',
  tx_type: 'expense',
  amount: 100,
  currency: 'INR',
  tx_date: '2026-12-12',
  description: 'Test',
  source: 'manual',
  is_business: false,
  created_at: '2026-12-12T00:00:00Z',
  updated_at: '2026-12-12T00:00:00Z',
  ...overrides,
});

describe('financeParser', () => {
  it('calculates accurate INR account balances across income, expense, and transfers', () => {
    const txs: Transaction[] = [
      baseTx({ id: '1', tx_type: 'income', amount: 50000 }),
      baseTx({ id: '2', tx_type: 'expense', amount: 1250.5 }),
      baseTx({ id: '3', tx_type: 'transfer', amount: 5000, to_account_id: 'acc-2' }),
      baseTx({ id: '4', account_id: 'acc-2', tx_type: 'transfer', amount: 1000, to_account_id: 'acc-1' }),
    ];

    expect(calculateAccountBalance(10000, 'acc-1', txs)).toBe(54749.5);
    expect(calculateAccountBalance(0, 'acc-2', txs)).toBe(4000);
  });

  it('parses Indian bank SMS alerts for debits and credits with deterministic hashes', () => {
    const sms = [
      'Rs.450.00 debited from A/c **1234 on 12-12-26 at Swiggy via UPI',
      'INR 25,000.00 credited to A/c **1234 on 10-12-26 from Acme Corp',
    ].join('\n');

    const parsed = parseBankSMSText(sms);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].tx_type).toBe('expense');
    expect(parsed[0].amount).toBe(450);
    expect(parsed[0].category_name).toBe('Food & Dining');
    expect(parsed[1].tx_type).toBe('income');
    expect(parsed[1].amount).toBe(25000);
    expect(parsed[0].reference_hash).toBeTruthy();
  });

  it('parses and exports CSV transactions', () => {
    const csv = `date,type,amount,category,merchant,description\n2026-12-01,expense,350,Transport,Uber,Cab ride`;
    const drafts = parseTransactionsCSV(csv);
    expect(drafts).toHaveLength(1);
    expect(drafts[0].amount).toBe(350);
    expect(drafts[0].category_name).toBe('Transport');

    const exported = exportTransactionsToCSV([
      baseTx({ amount: 350, category_name: 'Transport', description: 'Cab ride', merchant: 'Uber' }),
    ]);
    expect(exported).toContain('350.00');
    expect(exported).toContain('Transport');
  });
});
