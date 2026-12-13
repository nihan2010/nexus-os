import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Wallet,
  Plus,
  Upload,
  Download,
  MessageSquareText,
  Trash2,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  PiggyBank,
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { db } from '@/lib/db';
import { useAuth } from '@/contexts/AuthContext';
import { useFormSuggestions } from '@/hooks/useFormSuggestions';
import { deleteRecord, logActivity, upsertRecord } from '@/lib/sync';
import {
  buildTransactionHash,
  calculateAccountBalance,
  exportTransactionsToCSV,
  parseBankSMSText,
  parseTransactionsCSV,
} from '@/lib/financeParser';
import { currentMonthKey, formatDate, formatINR, generateId, nowISO, todayISO } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, Input, Modal, Select, Textarea } from '@/components/ui/Primitives';
import type { Account, AccountType, Budget, Transaction, TransactionType } from '@/types/nexus';
import { toast } from 'sonner';

const CHART_COLORS = ['#A855F7', '#8B5CF6', '#EC4899', '#10B981', '#F59E0B', '#38BDF8'];

export function FinancePage() {
  const { user } = useAuth();
  const userId = user?.id || '';

  const accounts = useLiveQuery(() => db.accounts.where('user_id').equals(userId).toArray(), [userId]) || [];
  const transactions = useLiveQuery(() => db.transactions.where('user_id').equals(userId).toArray(), [userId]) || [];
  const budgets = useLiveQuery(() => db.budgets.where('user_id').equals(userId).toArray(), [userId]) || [];

  const [tab, setTab] = useState<'overview' | 'transactions' | 'accounts' | 'budgets'>('overview');
  const [accountModal, setAccountModal] = useState(false);
  const [txModal, setTxModal] = useState(false);
  const [budgetModal, setBudgetModal] = useState(false);
  const [smsModal, setSmsModal] = useState(false);

  // Account form
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<AccountType>('bank');
  const [accInitial, setAccInitial] = useState('0');
  const [accInst, setAccInst] = useState('');

  // Transaction form
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [txAccountId, setTxAccountId] = useState('');
  const [txToAccountId, setTxToAccountId] = useState('');
  const [txAmount, setTxAmount] = useState('');
  const [txCategory, setTxCategory] = useState('Food & Dining');
  const [txDate, setTxDate] = useState(todayISO());
  const [txDesc, setTxDesc] = useState('');
  const [txMerchant, setTxMerchant] = useState('');

  // Budget form
  const [budCategory, setBudCategory] = useState('Food & Dining');
  const [budLimit, setBudLimit] = useState('');

  // SMS import
  const [smsText, setSmsText] = useState('');
  const [smsAccountId, setSmsAccountId] = useState('');

  const txSuggestions = useFormSuggestions({
    formType: 'finance_expense',
    values: { description: txDesc, merchant: txMerchant, amount: txAmount, category: txCategory },
    userId,
  });

  const monthKey = currentMonthKey();

  const computedBalances = useMemo(() => {
    const map: Record<string, number> = {};
    for (const acc of accounts) {
      map[acc.id] = calculateAccountBalance(acc.initial_balance, acc.id, transactions);
    }
    return map;
  }, [accounts, transactions]);

  const totalNetWorth = useMemo(
    () => accounts.filter((a) => !a.is_archived).reduce((s, a) => s + (computedBalances[a.id] ?? 0), 0),
    [accounts, computedBalances]
  );

  const monthIncome = useMemo(
    () =>
      transactions
        .filter((t) => t.tx_type === 'income' && t.tx_date.startsWith(monthKey))
        .reduce((s, t) => s + Number(t.amount), 0),
    [transactions, monthKey]
  );

  const monthExpense = useMemo(
    () =>
      transactions
        .filter((t) => t.tx_type === 'expense' && t.tx_date.startsWith(monthKey))
        .reduce((s, t) => s + Number(t.amount), 0),
    [transactions, monthKey]
  );

  const categoryChartData = useMemo(() => {
    const grouped: Record<string, number> = {};
    for (const t of transactions) {
      if (t.tx_type === 'expense' && t.tx_date.startsWith(monthKey)) {
        grouped[t.category_name] = (grouped[t.category_name] || 0) + Number(t.amount);
      }
    }
    return Object.entries(grouped)
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
  }, [transactions, monthKey]);

  const syncAccountBalance = async (accountId: string, allTx: Transaction[]) => {
    const acc = accounts.find((a) => a.id === accountId);
    if (!acc) return;
    const bal = calculateAccountBalance(acc.initial_balance, acc.id, allTx);
    await upsertRecord('accounts', { ...acc, current_balance: bal });
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !accName.trim()) return;
    const now = nowISO();
    const initial = parseFloat(accInitial) || 0;
    const acc: Account = {
      id: generateId(),
      user_id: user.id,
      name: accName.trim(),
      account_type: accType,
      currency: 'INR',
      initial_balance: initial,
      current_balance: initial,
      institution: accInst.trim(),
      is_archived: false,
      created_at: now,
      updated_at: now,
    };
    await upsertRecord('accounts', acc);
    await logActivity(user.id, 'finance', 'create', `Added account "${acc.name}"`, 'account', acc.id);
    toast.success('Account created');
    setAccName('');
    setAccInitial('0');
    setAccInst('');
    setAccountModal(false);
  };

  const handleCreateTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const targetAccId = txAccountId || accounts[0]?.id;
    if (!targetAccId) {
      toast.error('Create an account first.');
      return;
    }
    const amt = parseFloat(txAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error('Enter a valid positive amount.');
      return;
    }

    const now = nowISO();
    const tx: Transaction = {
      id: generateId(),
      user_id: user.id,
      account_id: targetAccId,
      to_account_id: txType === 'transfer' ? txToAccountId || null : null,
      category_id: null,
      category_name: txType === 'transfer' ? 'Transfer' : txCategory.trim() || 'General',
      tx_type: txType,
      amount: amt,
      currency: 'INR',
      tx_date: txDate,
      description: txDesc.trim() || txCategory,
      merchant: txMerchant.trim(),
      reference_hash: buildTransactionHash(txDate, amt, txType, txDesc || txCategory),
      source: 'manual',
      project_id: null,
      is_business: false,
      created_at: now,
      updated_at: now,
    };

    await upsertRecord('transactions', tx);
    const updatedTx = [...transactions, tx];
    await syncAccountBalance(targetAccId, updatedTx);
    if (tx.to_account_id) await syncAccountBalance(tx.to_account_id, updatedTx);

    await logActivity(user.id, 'finance', 'create', `Recorded ${tx.tx_type} of ${formatINR(tx.amount)}`, 'transaction', tx.id);
    toast.success('Transaction recorded');
    setTxAmount('');
    setTxDesc('');
    setTxMerchant('');
    setTxModal(false);
  };

  const handleDeleteTx = async (tx: Transaction) => {
    await deleteRecord('transactions', tx.id, userId);
    const remaining = transactions.filter((t) => t.id !== tx.id);
    await syncAccountBalance(tx.account_id, remaining);
    if (tx.to_account_id) await syncAccountBalance(tx.to_account_id, remaining);
    toast.success('Transaction deleted');
  };

  const handleCreateBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const limit = parseFloat(budLimit);
    if (!Number.isFinite(limit) || limit <= 0) return;
    const now = nowISO();
    const b: Budget = {
      id: generateId(),
      user_id: user.id,
      category_name: budCategory.trim(),
      monthly_limit: limit,
      currency: 'INR',
      month_key: monthKey,
      created_at: now,
      updated_at: now,
    };
    await upsertRecord('budgets', b);
    toast.success('Monthly budget saved');
    setBudLimit('');
    setBudgetModal(false);
  };

  const importDrafts = async (
    drafts: ReturnType<typeof parseBankSMSText>,
    accountId: string
  ) => {
    if (!user) return;
    const existingHashes = new Set(transactions.map((t) => t.reference_hash).filter(Boolean));
    let added = 0;
    let duplicates = 0;
    const newList: Transaction[] = [];

    for (const d of drafts) {
      if (existingHashes.has(d.reference_hash)) {
        duplicates++;
        continue;
      }
      existingHashes.add(d.reference_hash);
      const now = nowISO();
      const tx: Transaction = {
        id: generateId(),
        user_id: user.id,
        account_id: accountId,
        to_account_id: null,
        category_id: null,
        category_name: d.category_name,
        tx_type: d.tx_type,
        amount: d.amount,
        currency: 'INR',
        tx_date: d.tx_date,
        description: d.description,
        merchant: d.merchant,
        reference_hash: d.reference_hash,
        source: d.source,
        project_id: null,
        is_business: false,
        created_at: now,
        updated_at: now,
      };
      await upsertRecord('transactions', tx);
      newList.push(tx);
      added++;
    }

    if (added > 0) {
      await syncAccountBalance(accountId, [...transactions, ...newList]);
    }
    toast.success(`Imported ${added} transaction(s). Skipped ${duplicates} duplicate(s).`);
  };

  const handleCSVUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const targetAccId = accounts[0]?.id;
    if (!targetAccId) {
      toast.error('Create an account before importing CSV.');
      return;
    }
    const text = await file.text();
    const drafts = parseTransactionsCSV(text);
    if (drafts.length === 0) {
      toast.error('No valid transactions found in CSV.');
      return;
    }
    await importDrafts(drafts, targetAccId);
    e.target.value = '';
  };

  const handleCSVExport = () => {
    const csv = exportTransactionsToCSV(transactions);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexus-finance-${todayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('CSV exported');
  };

  const handleSMSImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetAccId = smsAccountId || accounts[0]?.id;
    if (!targetAccId) {
      toast.error('Create an account first.');
      return;
    }
    const drafts = parseBankSMSText(smsText);
    if (drafts.length === 0) {
      toast.error('Could not detect any INR amounts in the pasted SMS text.');
      return;
    }
    await importDrafts(drafts, targetAccId);
    setSmsText('');
    setSmsModal(false);
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-xl border border-[var(--nx-border)] bg-[var(--nx-card)] p-1">
          {(['overview', 'transactions', 'accounts', 'budgets'] as const).map((t) => (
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

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setSmsModal(true)}>
            <MessageSquareText className="h-3.5 w-3.5" /> SMS Import
          </Button>
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--nx-border)] px-3 h-8 text-xs font-medium hover:bg-[var(--nx-border)]/40 cursor-pointer">
            <Upload className="h-3.5 w-3.5" /> CSV Import
            <input type="file" accept=".csv" className="hidden" onChange={handleCSVUpload} />
          </label>
          <Button size="sm" variant="outline" onClick={handleCSVExport}>
            <Download className="h-3.5 w-3.5" /> Export
          </Button>
          <Button size="sm" onClick={() => setTxModal(true)}>
            <Plus className="h-3.5 w-3.5" /> Add Transaction
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <div className="text-xs text-[var(--nx-text-muted)]">Total Net Balance</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{formatINR(totalNetWorth)}</div>
          <div className="mt-1 text-[11px] text-[var(--nx-text-muted)]">{accounts.length} active account(s)</div>
        </Card>
        <Card>
          <div className="text-xs text-[var(--nx-text-muted)]">Monthly Income ({monthKey})</div>
          <div className="mt-1 text-2xl font-semibold text-emerald-400 tabular-nums">{formatINR(monthIncome)}</div>
        </Card>
        <Card>
          <div className="text-xs text-[var(--nx-text-muted)]">Monthly Expenses ({monthKey})</div>
          <div className="mt-1 text-2xl font-semibold text-rose-400 tabular-nums">{formatINR(monthExpense)}</div>
        </Card>
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card>
            <h3 className="text-sm font-semibold mb-4">Monthly Spending by Category</h3>
            {categoryChartData.length === 0 ? (
              <div className="py-12 text-center text-xs text-[var(--nx-text-muted)]">
                No expenses recorded this month yet.
              </div>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryChartData}>
                    <XAxis dataKey="name" stroke="#92929D" fontSize={11} />
                    <YAxis stroke="#92929D" fontSize={11} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#17171D', borderColor: '#292932', borderRadius: 12 }}
                      formatter={(val: unknown) => formatINR(Number(val))}
                    />
                    <Bar dataKey="total" radius={[8, 8, 0, 0]}>
                      {categoryChartData.map((_, i) => (
                        <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <Card>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold">Recent Transactions</h3>
              <button onClick={() => setTab('transactions')} className="text-xs text-[#A855F7] hover:underline cursor-pointer">
                View All →
              </button>
            </div>
            {transactions.length === 0 ? (
              <EmptyState
                icon={<Wallet className="h-5 w-5" />}
                title="No transactions yet"
                description="Add an account and record your first real income or expense."
                action={<Button size="sm" onClick={() => setAccountModal(true)}>Add Account</Button>}
              />
            ) : (
              <div className="space-y-2">
                {transactions
                  .slice()
                  .sort((a, b) => b.tx_date.localeCompare(a.tx_date))
                  .slice(0, 6)
                  .map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]/50 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {tx.tx_type === 'income' ? (
                          <ArrowDownLeft className="h-4 w-4 text-emerald-400 shrink-0" />
                        ) : tx.tx_type === 'expense' ? (
                          <ArrowUpRight className="h-4 w-4 text-rose-400 shrink-0" />
                        ) : (
                          <ArrowLeftRight className="h-4 w-4 text-sky-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="truncate font-medium">{tx.description || tx.category_name}</div>
                          <div className="text-[10px] text-[var(--nx-text-muted)]">
                            {tx.category_name} • {formatDate(tx.tx_date)}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`font-semibold tabular-nums ${
                          tx.tx_type === 'income' ? 'text-emerald-400' : tx.tx_type === 'expense' ? 'text-rose-400' : 'text-sky-400'
                        }`}
                      >
                        {tx.tx_type === 'income' ? '+' : tx.tx_type === 'expense' ? '-' : ''}
                        {formatINR(tx.amount)}
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === 'transactions' && (
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold">All Transactions ({transactions.length})</h3>
          </div>
          {transactions.length === 0 ? (
            <EmptyState
              icon={<Wallet className="h-5 w-5" />}
              title="No transactions"
              description="Record transactions manually, or import via CSV / Bank SMS."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--nx-border)] text-[var(--nx-text-muted)]">
                  <tr>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Description</th>
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 pr-3">Source</th>
                    <th className="py-2 pr-3 text-right">Amount</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--nx-border)]/50">
                  {transactions
                    .slice()
                    .sort((a, b) => b.tx_date.localeCompare(a.tx_date))
                    .map((tx) => (
                      <tr key={tx.id}>
                        <td className="py-2.5 pr-3 whitespace-nowrap">{formatDate(tx.tx_date)}</td>
                        <td className="py-2.5 pr-3 font-medium">{tx.description}</td>
                        <td className="py-2.5 pr-3">
                          <Badge>{tx.category_name}</Badge>
                        </td>
                        <td className="py-2.5 pr-3 uppercase text-[10px] text-[var(--nx-text-muted)]">{tx.source}</td>
                        <td
                          className={`py-2.5 pr-3 text-right font-semibold tabular-nums ${
                            tx.tx_type === 'income' ? 'text-emerald-400' : tx.tx_type === 'expense' ? 'text-rose-400' : 'text-sky-400'
                          }`}
                        >
                          {formatINR(tx.amount)}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            onClick={() => void handleDeleteTx(tx)}
                            className="text-[var(--nx-text-muted)] hover:text-red-400 cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'accounts' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setAccountModal(true)}>
              <Plus className="h-4 w-4" /> New Account
            </Button>
          </div>
          {accounts.length === 0 ? (
            <EmptyState
              icon={<Wallet className="h-5 w-5" />}
              title="No accounts configured"
              description="Add your bank, UPI, cash, or savings accounts to track accurate INR balances."
              action={<Button size="sm" onClick={() => setAccountModal(true)}>Create Account</Button>}
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {accounts.map((acc) => (
                <Card key={acc.id} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Badge variant="accent">{acc.account_type.toUpperCase()}</Badge>
                    <button
                      onClick={() => void deleteRecord('accounts', acc.id, userId)}
                      className="text-[var(--nx-text-muted)] hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="text-base font-semibold">{acc.name}</div>
                  <div className="text-xl font-bold tabular-nums">{formatINR(computedBalances[acc.id] ?? 0)}</div>
                  {acc.institution && <div className="text-xs text-[var(--nx-text-muted)]">{acc.institution}</div>}
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'budgets' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setBudgetModal(true)}>
              <Plus className="h-4 w-4" /> Set Monthly Budget
            </Button>
          </div>
          {budgets.length === 0 ? (
            <EmptyState
              icon={<PiggyBank className="h-5 w-5" />}
              title="No budgets set"
              description="Define monthly spending limits per category."
              action={<Button size="sm" onClick={() => setBudgetModal(true)}>Set Budget</Button>}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {budgets.map((b) => {
                const spent = transactions
                  .filter(
                    (t) =>
                      t.tx_type === 'expense' &&
                      t.tx_date.startsWith(b.month_key) &&
                      t.category_name.toLowerCase() === b.category_name.toLowerCase()
                  )
                  .reduce((s, t) => s + Number(t.amount), 0);
                const pct = Math.min(100, Math.round((spent / b.monthly_limit) * 100));
                return (
                  <Card key={b.id} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">{b.category_name}</span>
                      <span className="text-xs text-[var(--nx-text-muted)]">
                        {formatINR(spent)} / {formatINR(b.monthly_limit)}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[var(--nx-border)]">
                      <div
                        className={`h-2 rounded-full ${pct > 90 ? 'bg-rose-500' : 'bg-[#A855F7]'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Account Modal */}
      <Modal open={accountModal} onClose={() => setAccountModal(false)} title="Create Account">
        <form onSubmit={handleCreateAccount} className="space-y-3">
          <Input required placeholder="Account Name (e.g., HDFC Savings)" value={accName} onChange={(e) => setAccName(e.target.value)} />
          <Select value={accType} onChange={(e) => setAccType(e.target.value as AccountType)}>
            <option value="bank">Bank Account</option>
            <option value="upi">UPI Wallet</option>
            <option value="cash">Cash</option>
            <option value="credit_card">Credit Card</option>
            <option value="savings">Savings</option>
            <option value="investment">Investment</option>
          </Select>
          <Input type="number" step="0.01" placeholder="Initial Balance (INR)" value={accInitial} onChange={(e) => setAccInitial(e.target.value)} />
          <Input placeholder="Institution (optional)" value={accInst} onChange={(e) => setAccInst(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setAccountModal(false)}>Cancel</Button>
            <Button type="submit">Create Account</Button>
          </div>
        </form>
      </Modal>

      {/* Transaction Modal */}
      <Modal open={txModal} onClose={() => setTxModal(false)} title="Record Transaction">
        <form onSubmit={handleCreateTx} className="space-y-3">
          <Select value={txType} onChange={(e) => setTxType(e.target.value as TransactionType)}>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
            <option value="transfer">Transfer</option>
          </Select>
          <Select value={txAccountId || accounts[0]?.id || ''} onChange={(e) => setTxAccountId(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </Select>
          {txType === 'transfer' && (
            <Select value={txToAccountId} onChange={(e) => setTxToAccountId(e.target.value)}>
              <option value="">Select Destination Account</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </Select>
          )}
          <Input required type="number" step="0.01" placeholder="Amount (INR)" value={txAmount} onChange={(e) => setTxAmount(e.target.value)} />
          {txSuggestions.amount.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {txSuggestions.amount.map((chip) => (
                <button
                  key={chip.value}
                  type="button"
                  onClick={() => setTxAmount(chip.value)}
                  className="rounded-full border border-[var(--nx-border)] bg-[var(--nx-bg)] px-2.5 py-0.5 text-[11px] text-[var(--nx-text-muted)] hover:border-[#A855F7] hover:text-[#C084FC] cursor-pointer"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          )}
          <Input type="date" value={txDate} onChange={(e) => setTxDate(e.target.value)} />
          {txType !== 'transfer' && (
            <>
              <Input placeholder="Category (e.g., Food & Dining, Salary)" value={txCategory} onChange={(e) => setTxCategory(e.target.value)} />
              {txSuggestions.category.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] text-[var(--nx-text-muted)] mr-1">
                    {txSuggestions.source === 'nvidia' ? 'NVIDIA AI:' : 'Local:'}
                  </span>
                  {txSuggestions.category.map((chip) => (
                    <button
                      key={chip.value}
                      type="button"
                      onClick={() => setTxCategory(chip.value)}
                      className="rounded-full border border-[var(--nx-border)] bg-[var(--nx-bg)] px-2.5 py-0.5 text-[11px] text-[var(--nx-text-muted)] hover:border-[#A855F7] hover:text-[#C084FC] cursor-pointer"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          <Input placeholder="Merchant / Payee (optional)" value={txMerchant} onChange={(e) => setTxMerchant(e.target.value)} />
          <Input placeholder="Description" value={txDesc} onChange={(e) => setTxDesc(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setTxModal(false)}>Cancel</Button>
            <Button type="submit">Save Transaction</Button>
          </div>
        </form>
      </Modal>

      {/* Budget Modal */}
      <Modal open={budgetModal} onClose={() => setBudgetModal(false)} title="Set Monthly Budget">
        <form onSubmit={handleCreateBudget} className="space-y-3">
          <Input required placeholder="Category Name" value={budCategory} onChange={(e) => setBudCategory(e.target.value)} />
          <Input required type="number" step="0.01" placeholder="Monthly Limit (INR)" value={budLimit} onChange={(e) => setBudLimit(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setBudgetModal(false)}>Cancel</Button>
            <Button type="submit">Save Budget</Button>
          </div>
        </form>
      </Modal>

      {/* Bank SMS Modal */}
      <Modal open={smsModal} onClose={() => setSmsModal(false)} title="Import Bank SMS Text">
        <form onSubmit={handleSMSImport} className="space-y-3">
          <p className="text-xs text-[var(--nx-text-muted)]">
            Paste one or more Indian bank / UPI SMS alerts. Duplicates are automatically skipped.
          </p>
          <Select value={smsAccountId || accounts[0]?.id || ''} onChange={(e) => setSmsAccountId(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </Select>
          <Textarea
            rows={5}
            required
            placeholder="e.g., Rs.450.00 debited from A/c **1234 on 12-12-26 at Swiggy via UPI"
            value={smsText}
            onChange={(e) => setSmsText(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setSmsModal(false)}>Cancel</Button>
            <Button type="submit">Parse & Import</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
