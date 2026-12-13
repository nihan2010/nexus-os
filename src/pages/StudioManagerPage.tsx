import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Briefcase, Plus, Trash2, Globe, Mail, Phone, FileText, ArrowRight, CheckCircle2 } from 'lucide-react';
import { db } from '@/lib/db';
import { useAuth } from '@/contexts/AuthContext';
import { deleteRecord, logActivity, upsertRecord } from '@/lib/sync';
import { formatDate, formatINR, generateId, nowISO, todayISO } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, Input, Modal, Select, Textarea } from '@/components/ui/Primitives';
import type { Client, Lead, LeadStage, StudioInvoice } from '@/types/nexus';
import { toast } from 'sonner';

const LEAD_STAGES: LeadStage[] = ['New', 'Contacted', 'Interested', 'Proposal', 'Won', 'Lost'];

export function StudioManagerPage() {
  const { user } = useAuth();
  const userId = user?.id || '';

  const clients = useLiveQuery(() => db.clients.where('user_id').equals(userId).toArray(), [userId]) || [];
  const leads = useLiveQuery(() => db.leads.where('user_id').equals(userId).toArray(), [userId]) || [];
  const invoices = useLiveQuery(() => db.studio_invoices.where('user_id').equals(userId).toArray(), [userId]) || [];

  const [tab, setTab] = useState<'leads' | 'clients' | 'invoices'>('leads');
  const [clientModal, setClientModal] = useState(false);
  const [leadModal, setLeadModal] = useState(false);
  const [invModal, setInvModal] = useState(false);

  // Client form
  const [cName, setCName] = useState('');
  const [cCompany, setCCompany] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cWeb, setCWeb] = useState('');
  const [cNotes, setCNotes] = useState('');

  // Lead form
  const [lName, setLName] = useState('');
  const [lCompany, setLCompany] = useState('');
  const [lEmail, setLEmail] = useState('');
  const [lValue, setLValue] = useState('0');
  const [lStage, setLStage] = useState<LeadStage>('New');
  const [lFollowUp, setLFollowUp] = useState('');

  // Invoice form
  const [invClientId, setInvClientId] = useState('');
  const [invType, setInvType] = useState<'invoice' | 'quotation'>('invoice');
  const [invItemDesc, setInvItemDesc] = useState('');
  const [invAmount, setInvAmount] = useState('');

  const totalBilled = invoices
    .filter((i) => i.doc_type === 'invoice')
    .reduce((s, i) => s + Number(i.total_amount), 0);
  const totalPaid = invoices
    .filter((i) => i.doc_type === 'invoice')
    .reduce((s, i) => s + Number(i.paid_amount), 0);
  const outstanding = Math.max(0, totalBilled - totalPaid);

  const handleAddClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !cName.trim()) return;
    const now = nowISO();
    const client: Client = {
      id: generateId(),
      user_id: user.id,
      name: cName.trim(),
      company: cCompany.trim(),
      email: cEmail.trim(),
      phone: cPhone.trim(),
      website_url: cWeb.trim(),
      notes: cNotes.trim(),
      status: 'active',
      created_at: now,
      updated_at: now,
    };
    await upsertRecord('clients', client);
    await logActivity(user.id, 'studio', 'create', `Added client "${client.name}"`, 'client', client.id);
    toast.success('Client added');
    setCName('');
    setCCompany('');
    setCEmail('');
    setCPhone('');
    setCWeb('');
    setCNotes('');
    setClientModal(false);
  };

  const handleAddLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !lName.trim()) return;
    const now = nowISO();
    const lead: Lead = {
      id: generateId(),
      user_id: user.id,
      name: lName.trim(),
      company: lCompany.trim(),
      email: lEmail.trim(),
      stage: lStage,
      estimated_value: parseFloat(lValue) || 0,
      follow_up_date: lFollowUp || null,
      created_at: now,
      updated_at: now,
    };
    await upsertRecord('leads', lead);
    toast.success('Lead added to pipeline');
    setLName('');
    setLCompany('');
    setLEmail('');
    setLValue('0');
    setLeadModal(false);
  };

  const convertLeadToClient = async (lead: Lead) => {
    if (!user) return;
    const now = nowISO();
    const client: Client = {
      id: generateId(),
      user_id: user.id,
      name: lead.name,
      company: lead.company || '',
      email: lead.email || '',
      phone: lead.phone || '',
      website_url: lead.website_url || '',
      notes: lead.notes || '',
      status: 'active',
      created_at: now,
      updated_at: now,
    };
    await upsertRecord('clients', client);
    await upsertRecord('leads', { ...lead, stage: 'Won', converted_client_id: client.id });
    toast.success(`Converted ${lead.name} to Client`);
  };

  const handleAddInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const targetClient = invClientId || clients[0]?.id;
    if (!targetClient) {
      toast.error('Create a client first.');
      return;
    }
    const amt = parseFloat(invAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;

    const now = nowISO();
    const doc: StudioInvoice = {
      id: generateId(),
      user_id: user.id,
      client_id: targetClient,
      doc_type: invType,
      doc_number: `${invType === 'invoice' ? 'INV' : 'QT'}-${Date.now().toString().slice(-5)}`,
      items: [{ description: invItemDesc.trim() || 'Consulting & Development', quantity: 1, rate: amt }],
      total_amount: amt,
      paid_amount: 0,
      currency: 'INR',
      status: 'sent',
      issue_date: todayISO(),
      created_at: now,
      updated_at: now,
    };
    await upsertRecord('studio_invoices', doc);
    toast.success(`${invType === 'invoice' ? 'Invoice' : 'Quotation'} created`);
    setInvItemDesc('');
    setInvAmount('');
    setInvModal(false);
  };

  const markInvoicePaid = async (inv: StudioInvoice) => {
    await upsertRecord('studio_invoices', {
      ...inv,
      paid_amount: inv.total_amount,
      status: 'paid',
    });
    toast.success(`Marked ${inv.doc_number} as Paid`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-xl border border-[var(--nx-border)] bg-[var(--nx-card)] p-1">
          {(['leads', 'clients', 'invoices'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-all cursor-pointer ${
                tab === t ? 'bg-[#A855F7] text-white' : 'text-[var(--nx-text-muted)] hover:text-[var(--nx-text)]'
              }`}
            >
              {t === 'invoices' ? 'Quotations & Invoices' : t}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          {tab === 'leads' && (
            <Button size="sm" onClick={() => setLeadModal(true)}>
              <Plus className="h-3.5 w-3.5" /> New Lead
            </Button>
          )}
          {tab === 'clients' && (
            <Button size="sm" onClick={() => setClientModal(true)}>
              <Plus className="h-3.5 w-3.5" /> New Client
            </Button>
          )}
          {tab === 'invoices' && (
            <Button size="sm" onClick={() => setInvModal(true)}>
              <Plus className="h-3.5 w-3.5" /> New Document
            </Button>
          )}
        </div>
      </div>

      {/* Revenue Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <div className="text-xs text-[var(--nx-text-muted)]">Collected Revenue</div>
          <div className="mt-1 text-2xl font-semibold text-emerald-400 tabular-nums">{formatINR(totalPaid)}</div>
        </Card>
        <Card>
          <div className="text-xs text-[var(--nx-text-muted)]">Outstanding Balance</div>
          <div className="mt-1 text-2xl font-semibold text-amber-400 tabular-nums">{formatINR(outstanding)}</div>
        </Card>
        <Card>
          <div className="text-xs text-[var(--nx-text-muted)]">Active Clients / Leads</div>
          <div className="mt-1 text-2xl font-semibold">
            {clients.length} / {leads.length}
          </div>
        </Card>
      </div>

      {tab === 'leads' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {LEAD_STAGES.map((stage) => {
            const stageLeads = leads.filter((l) => l.stage === stage);
            return (
              <Card key={stage} className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[var(--nx-text-muted)]">
                    {stage}
                  </span>
                  <Badge variant={stage === 'Won' ? 'success' : stage === 'Lost' ? 'danger' : 'accent'}>
                    {stageLeads.length}
                  </Badge>
                </div>
                {stageLeads.length === 0 ? (
                  <p className="text-xs text-[var(--nx-text-muted)] py-3">No leads in {stage}</p>
                ) : (
                  <div className="space-y-2">
                    {stageLeads.map((lead) => (
                      <div
                        key={lead.id}
                        className="rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]/50 p-3 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-sm">{lead.name}</span>
                          <button
                            onClick={() => void deleteRecord('leads', lead.id, userId)}
                            className="text-[var(--nx-text-muted)] hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="text-[var(--nx-text-muted)]">
                          {lead.company || 'Independent'} • Est. {formatINR(lead.estimated_value)}
                        </div>
                        {lead.follow_up_date && (
                          <div className="text-[11px] text-amber-400">Follow-up: {formatDate(lead.follow_up_date)}</div>
                        )}
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <Select
                            className="h-7 text-xs"
                            value={lead.stage}
                            onChange={(e) =>
                              void upsertRecord('leads', { ...lead, stage: e.target.value as LeadStage })
                            }
                          >
                            {LEAD_STAGES.map((s) => (
                              <option key={s} value={s}>{s}</option>
                            ))}
                          </Select>
                          {!lead.converted_client_id && (
                            <Button size="sm" variant="secondary" onClick={() => void convertLeadToClient(lead)}>
                              <ArrowRight className="h-3 w-3" /> Client
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {tab === 'clients' && (
        <>
          {clients.length === 0 ? (
            <EmptyState
              icon={<Briefcase className="h-6 w-6" />}
              title="No clients yet"
              description="Add freelance or agency clients to track contacts, projects, and invoices."
              action={<Button size="sm" onClick={() => setClientModal(true)}>Add Client</Button>}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {clients.map((c) => (
                <Card key={c.id} className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold">{c.name}</h3>
                    <button
                      onClick={() => void deleteRecord('clients', c.id, userId)}
                      className="text-[var(--nx-text-muted)] hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {c.company && <div className="text-xs text-[#A855F7]">{c.company}</div>}
                  <div className="space-y-1 text-xs text-[var(--nx-text-muted)]">
                    {c.email && (
                      <div className="flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5" /> {c.email}
                      </div>
                    )}
                    {c.phone && (
                      <div className="flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5" /> {c.phone}
                      </div>
                    )}
                    {c.website_url && (
                      <a
                        href={c.website_url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-1.5 text-[#A855F7] hover:underline"
                      >
                        <Globe className="h-3.5 w-3.5" /> {c.website_url}
                      </a>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'invoices' && (
        <Card>
          {invoices.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-6 w-6" />}
              title="No quotations or invoices"
              description="Create quotations and invoices linked to your clients."
              action={<Button size="sm" onClick={() => setInvModal(true)}>Create Document</Button>}
            />
          ) : (
            <div className="space-y-2">
              {invoices.map((inv) => {
                const client = clients.find((c) => c.id === inv.client_id);
                return (
                  <div
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]/50 px-4 py-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-sm">
                        {inv.doc_number} • {client?.name || 'Client'}
                      </div>
                      <div className="text-[var(--nx-text-muted)]">
                        {inv.doc_type.toUpperCase()} • Issued {formatDate(inv.issue_date)}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <div className="font-semibold text-sm tabular-nums">{formatINR(inv.total_amount)}</div>
                        <Badge variant={inv.status === 'paid' ? 'success' : 'warning'}>{inv.status}</Badge>
                      </div>
                      {inv.status !== 'paid' && inv.doc_type === 'invoice' && (
                        <Button size="sm" variant="secondary" onClick={() => void markInvoicePaid(inv)}>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Mark Paid
                        </Button>
                      )}
                      <button
                        onClick={() => void deleteRecord('studio_invoices', inv.id, userId)}
                        className="text-[var(--nx-text-muted)] hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* Modals */}
      <Modal open={clientModal} onClose={() => setClientModal(false)} title="New Client">
        <form onSubmit={handleAddClient} className="space-y-3">
          <Input required placeholder="Client Name" value={cName} onChange={(e) => setCName(e.target.value)} />
          <Input placeholder="Company" value={cCompany} onChange={(e) => setCCompany(e.target.value)} />
          <Input type="email" placeholder="Email" value={cEmail} onChange={(e) => setCEmail(e.target.value)} />
          <Input placeholder="Phone" value={cPhone} onChange={(e) => setCPhone(e.target.value)} />
          <Input placeholder="Website URL" value={cWeb} onChange={(e) => setCWeb(e.target.value)} />
          <Textarea rows={2} placeholder="Notes" value={cNotes} onChange={(e) => setCNotes(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setClientModal(false)}>Cancel</Button>
            <Button type="submit">Save Client</Button>
          </div>
        </form>
      </Modal>

      <Modal open={leadModal} onClose={() => setLeadModal(false)} title="New Lead">
        <form onSubmit={handleAddLead} className="space-y-3">
          <Input required placeholder="Lead Name" value={lName} onChange={(e) => setLName(e.target.value)} />
          <Input placeholder="Company" value={lCompany} onChange={(e) => setLCompany(e.target.value)} />
          <Input type="email" placeholder="Email" value={lEmail} onChange={(e) => setLEmail(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Input type="number" placeholder="Est. Value (INR)" value={lValue} onChange={(e) => setLValue(e.target.value)} />
            <Select value={lStage} onChange={(e) => setLStage(e.target.value as LeadStage)}>
              {LEAD_STAGES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </Select>
          </div>
          <Input type="date" value={lFollowUp} onChange={(e) => setLFollowUp(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setLeadModal(false)}>Cancel</Button>
            <Button type="submit">Add Lead</Button>
          </div>
        </form>
      </Modal>

      <Modal open={invModal} onClose={() => setInvModal(false)} title="Create Quotation / Invoice">
        <form onSubmit={handleAddInvoice} className="space-y-3">
          <Select value={invType} onChange={(e) => setInvType(e.target.value as 'invoice' | 'quotation')}>
            <option value="invoice">Invoice</option>
            <option value="quotation">Quotation</option>
          </Select>
          <Select value={invClientId || clients[0]?.id || ''} onChange={(e) => setInvClientId(e.target.value)}>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
          <Input required placeholder="Service / Deliverable description" value={invItemDesc} onChange={(e) => setInvItemDesc(e.target.value)} />
          <Input required type="number" step="0.01" placeholder="Total Amount (INR)" value={invAmount} onChange={(e) => setInvAmount(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setInvModal(false)}>Cancel</Button>
            <Button type="submit">Create Document</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
