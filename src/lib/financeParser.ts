import { computeSimpleHash, todayISO } from './utils';
import type { Transaction, TransactionType } from '@/types/nexus';

export interface ParsedTransactionDraft {
  tx_type: TransactionType;
  amount: number;
  tx_date: string;
  description: string;
  merchant: string;
  category_name: string;
  reference_hash: string;
  source: 'csv' | 'sms';
}

export function buildTransactionHash(
  date: string,
  amount: number,
  txType: TransactionType,
  description: string
): string {
  const norm = `${date}|${amount.toFixed(2)}|${txType}|${description.trim().toLowerCase()}`;
  return computeSimpleHash(norm);
}

export function parseBankSMSText(rawText: string): ParsedTransactionDraft[] {
  const lines = rawText
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const results: ParsedTransactionDraft[] = [];

  for (const line of lines) {
    const amountMatch = line.match(/(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i);
    if (!amountMatch) continue;

    const amount = parseFloat(amountMatch[1].replace(/,/g, ''));
    if (!Number.isFinite(amount) || amount <= 0) continue;

    const isCredit = /\b(credited|received|deposited|refund|cr)\b/i.test(line);
    const isDebit = /\b(debited|spent|paid|withdrawn|sent|dr|purchase)\b/i.test(line);
    const tx_type: TransactionType = isCredit && !isDebit ? 'income' : 'expense';

    const dateMatch = line.match(/(\d{2}[-/]\d{2}[-/]\d{2,4}|\d{4}-\d{2}-\d{2})/);
    let tx_date = todayISO();
    if (dateMatch) {
      const rawDate = dateMatch[1];
      if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
        tx_date = rawDate;
      } else {
        const parts = rawDate.split(/[-/]/);
        if (parts.length === 3) {
          const year = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
          tx_date = `${year}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
        }
      }
    }

    const merchantMatch = line.match(/(?:at|to|from|via)\s+([A-Za-z0-9 &._-]{2,32})/i);
    const merchant = merchantMatch ? merchantMatch[1].trim() : 'Bank SMS';

    const category_name =
      tx_type === 'income'
        ? 'Income'
        : /swiggy|zomato|food|cafe|restaurant/i.test(line)
          ? 'Food & Dining'
          : /uber|ola|fuel|petrol|metro|irctc/i.test(line)
            ? 'Transport'
            : /amazon|flipkart|myntra/i.test(line)
              ? 'Shopping'
              : /upi|transfer/i.test(line)
                ? 'UPI & Transfers'
                : 'General';

    results.push({
      tx_type,
      amount,
      tx_date,
      description: line.slice(0, 140),
      merchant,
      category_name,
      reference_hash: buildTransactionHash(tx_date, amount, tx_type, line.slice(0, 80)),
      source: 'sms',
    });
  }

  return results;
}

export function parseTransactionsCSV(csvText: string): ParsedTransactionDraft[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/['"]/g, ''));
  const dateIdx = headers.findIndex((h) => h.includes('date'));
  const amountIdx = headers.findIndex((h) => h.includes('amount') || h.includes('value'));
  const typeIdx = headers.findIndex((h) => h.includes('type'));
  const descIdx = headers.findIndex((h) => h.includes('desc') || h.includes('narration') || h.includes('note'));
  const catIdx = headers.findIndex((h) => h.includes('category'));
  const merchIdx = headers.findIndex((h) => h.includes('merchant') || h.includes('payee'));

  if (amountIdx === -1) return [];

  const drafts: ParsedTransactionDraft[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^["']|["']$/g, ''));
    const rawAmt = parseFloat((cols[amountIdx] || '').replace(/[^\d.-]/g, ''));
    if (!Number.isFinite(rawAmt) || rawAmt === 0) continue;

    const rawType = (cols[typeIdx] || '').toLowerCase();
    const tx_type: TransactionType =
      rawType.includes('income') || rawType.includes('credit') || rawAmt > 0 && rawType === '' && !rawType.includes('debit')
        ? rawType.includes('expense') || rawType.includes('debit')
          ? 'expense'
          : rawAmt < 0
            ? 'expense'
            : rawType.includes('income') || rawType.includes('credit')
              ? 'income'
              : 'expense'
        : 'expense';

    const amount = Math.abs(rawAmt);
    const tx_date = cols[dateIdx] && /^\d{4}-\d{2}-\d{2}$/.test(cols[dateIdx]) ? cols[dateIdx] : todayISO();
    const description = cols[descIdx] || 'CSV Import';
    const merchant = cols[merchIdx] || '';
    const category_name = cols[catIdx] || (tx_type === 'income' ? 'Income' : 'General');

    drafts.push({
      tx_type,
      amount,
      tx_date,
      description,
      merchant,
      category_name,
      reference_hash: buildTransactionHash(tx_date, amount, tx_type, description),
      source: 'csv',
    });
  }

  return drafts;
}

export function exportTransactionsToCSV(transactions: Transaction[]): string {
  const header = ['date', 'type', 'amount', 'currency', 'category', 'merchant', 'description', 'source'];
  const rows = transactions.map((t) => [
    t.tx_date,
    t.tx_type,
    t.amount.toFixed(2),
    t.currency,
    `"${(t.category_name || '').replace(/"/g, '""')}"`,
    `"${(t.merchant || '').replace(/"/g, '""')}"`,
    `"${(t.description || '').replace(/"/g, '""')}"`,
    t.source,
  ]);
  return [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

export function calculateAccountBalance(
  initialBalance: number,
  accountId: string,
  transactions: Transaction[]
): number {
  let balance = Number(initialBalance) || 0;
  for (const tx of transactions) {
    const amt = Number(tx.amount) || 0;
    if (tx.account_id === accountId) {
      if (tx.tx_type === 'income') balance += amt;
      else if (tx.tx_type === 'expense') balance -= amt;
      else if (tx.tx_type === 'transfer') balance -= amt;
    }
    if (tx.tx_type === 'transfer' && tx.to_account_id === accountId) {
      balance += amt;
    }
  }
  return Math.round(balance * 100) / 100;
}
