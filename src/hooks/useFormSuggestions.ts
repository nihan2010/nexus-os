import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';
import { generateNvidiaJSON, getNvidiaConfig } from '@/services/nvidia/client';
import type { Account, Project, Transaction } from '@/types/nexus';

export interface SuggestionChip {
  label: string;
  value: string;
  origin?: 'local' | 'nvidia';
}

export interface FormSuggestionsResult {
  amount: SuggestionChip[];
  category: SuggestionChip[];
  account: SuggestionChip[];
  technologies: SuggestionChip[];
  tags: SuggestionChip[];
  source: 'local' | 'nvidia';
}

const suggestionMemoryCache = new Map<
  string,
  { category?: SuggestionChip[]; technologies?: SuggestionChip[] }
>();

export function computeFormSuggestions(params: {
  formType: 'finance_expense' | 'project_create';
  values: Record<string, string>;
  transactions: Transaction[];
  accounts: Account[];
  projects: Project[];
}): FormSuggestionsResult {
  const { formType, values, transactions, accounts, projects } = params;
  const out: FormSuggestionsResult = {
    amount: [],
    category: [],
    account: [],
    technologies: [],
    tags: [],
    source: 'local',
  };

  if (formType === 'finance_expense') {
    const desc = `${values.description || ''} ${values.merchant || ''}`.toLowerCase();

    const kwCategories: string[] = [];
    if (/swiggy|zomato|food|coffee|lunch|dinner|restaurant/.test(desc)) kwCategories.push('Food & Dining');
    if (/uber|ola|fuel|petrol|metro|cab|auto/.test(desc)) kwCategories.push('Transport');
    if (/amazon|flipkart|shopping|myntra/.test(desc)) kwCategories.push('Shopping');
    if (/wifi|electricity|rent|bill|recharge/.test(desc)) kwCategories.push('Bills & Utilities');
    if (/esp32|arduino|sensor|pcb|component/.test(desc)) kwCategories.push('Hardware & Components');

    const catFreq: Record<string, number> = {};
    const amtFreq: Record<string, number> = {};
    for (const tx of transactions) {
      if (tx.tx_type === 'expense') {
        catFreq[tx.category_name] = (catFreq[tx.category_name] || 0) + 1;
        const amtKey = String(tx.amount);
        amtFreq[amtKey] = (amtFreq[amtKey] || 0) + 1;
      }
    }

    const topCats = Object.entries(catFreq)
      .sort((a, b) => b[1] - a[1])
      .map(([c]) => c);

    const uniqueCats = Array.from(
      new Set([...kwCategories, ...topCats, 'Food & Dining', 'Transport', 'Bills & Utilities', 'General'])
    ).slice(0, 5);

    out.category = uniqueCats.map((c) => ({ label: c, value: c, origin: 'local' }));

    const topAmts = Object.entries(amtFreq)
      .sort((a, b) => b[1] - a[1])
      .map(([a]) => a);

    const uniqueAmts = Array.from(new Set([...topAmts, '100', '250', '500', '1000'])).slice(0, 4);
    out.amount = uniqueAmts.map((a) => ({ label: `₹${a}`, value: a, origin: 'local' }));

    out.account = accounts
      .filter((a) => !a.is_archived)
      .slice(0, 4)
      .map((a) => ({ label: a.name, value: a.id, origin: 'local' }));
  }

  if (formType === 'project_create') {
    const text = `${values.name || ''} ${values.description || ''} ${values.category || ''}`.toLowerCase();
    const suggestedTechs = new Set<string>();

    if (text.includes('esp32') || values.category === 'esp32') {
      ['ESP32', 'C++', 'MQTT', 'PlatformIO', 'WiFi'].forEach((t) => suggestedTechs.add(t));
    }
    if (text.includes('arduino') || values.category === 'arduino') {
      ['Arduino', 'C++', 'I2C', 'Sensors'].forEach((t) => suggestedTechs.add(t));
    }
    if (text.includes('web') || text.includes('react') || values.category === 'website') {
      ['React', 'TypeScript', 'Tailwind CSS', 'Vite'].forEach((t) => suggestedTechs.add(t));
    }
    if (values.category === 'software') {
      ['TypeScript', 'Node.js', 'PostgreSQL', 'Python'].forEach((t) => suggestedTechs.add(t));
    }
    if (values.category === 'electronics') {
      ['KiCad', 'PCB', '3.3V', 'Multimeter'].forEach((t) => suggestedTechs.add(t));
    }

    for (const p of projects) {
      for (const tech of p.technologies) {
        suggestedTechs.add(tech);
      }
    }

    out.technologies = Array.from(suggestedTechs)
      .slice(0, 6)
      .map((t) => ({ label: `+ ${t}`, value: t, origin: 'local' }));

    out.amount = ['500', '1500', '5000', '15000'].map((b) => ({
      label: `₹${b}`,
      value: b,
      origin: 'local',
    }));
  }

  return out;
}

export function useFormSuggestions(params: {
  formType: 'finance_expense' | 'project_create';
  values: Record<string, string>;
  userId: string;
}): FormSuggestionsResult {
  const { formType, values, userId } = params;

  const transactions =
    useLiveQuery(() => (userId ? db.transactions.where('user_id').equals(userId).toArray() : []), [userId]) || [];
  const accounts =
    useLiveQuery(() => (userId ? db.accounts.where('user_id').equals(userId).toArray() : []), [userId]) || [];
  const projects =
    useLiveQuery(() => (userId ? db.projects.where('user_id').equals(userId).toArray() : []), [userId]) || [];

  const localSuggestions = computeFormSuggestions({
    formType,
    values,
    transactions,
    accounts,
    projects,
  });

  const [aiChips, setAiChips] = useState<{
    category?: SuggestionChip[];
    technologies?: SuggestionChip[];
  } | null>(null);

  const querySeed =
    formType === 'finance_expense'
      ? `${values.description || ''} ${values.merchant || ''}`.trim()
      : `${values.name || ''} ${values.description || ''}`.trim();

  useEffect(() => {
    const cfg = getNvidiaConfig();
    if (!cfg.apiKey || querySeed.length < 4) {
      return;
    }

    const cacheKey = `${formType}::${querySeed.toLowerCase()}::${values.category || ''}`;
    const cached = suggestionMemoryCache.get(cacheKey);
    if (cached) {
      setAiChips(cached);
      return;
    }

    const timer = setTimeout(async () => {
      const prompt =
        formType === 'finance_expense'
          ? `Suggest up to 3 concise expense categories for: "${querySeed}". Return JSON {"categories": string[]}.`
          : `Suggest up to 4 concise technologies/tools for project "${querySeed}" (${values.category || 'software'}). Return JSON {"technologies": string[]}.`;

      const res = await generateNvidiaJSON<{ categories?: string[]; technologies?: string[] }>({
        prompt,
        validate: (raw) =>
          raw && typeof raw === 'object' ? (raw as { categories?: string[]; technologies?: string[] }) : null,
      });

      if (res.ok && res.data) {
        const nextChips = {
          category: (res.data.categories || []).slice(0, 3).map((c) => ({
            label: c,
            value: c,
            origin: 'nvidia' as const,
          })),
          technologies: (res.data.technologies || []).slice(0, 4).map((t) => ({
            label: `+ ${t}`,
            value: t,
            origin: 'nvidia' as const,
          })),
        };
        if (suggestionMemoryCache.size > 40) {
          const firstKey = suggestionMemoryCache.keys().next().value;
          if (firstKey) suggestionMemoryCache.delete(firstKey);
        }
        suggestionMemoryCache.set(cacheKey, nextChips);
        setAiChips(nextChips);
      }
    }, 650);

    return () => clearTimeout(timer);
  }, [formType, querySeed, values.category]);

  if (!aiChips || querySeed.length < 4) return localSuggestions;

  const mergeUnique = (aiList: SuggestionChip[] = [], localList: SuggestionChip[]) => {
    const seen = new Set<string>();
    const merged: SuggestionChip[] = [];
    for (const item of [...aiList, ...localList]) {
      if (!seen.has(item.value.toLowerCase())) {
        seen.add(item.value.toLowerCase());
        merged.push(item);
      }
    }
    return merged.slice(0, 6);
  };

  return {
    ...localSuggestions,
    category: mergeUnique(aiChips.category, localSuggestions.category),
    technologies: mergeUnique(aiChips.technologies, localSuggestions.technologies),
    source: (aiChips.category?.length || aiChips.technologies?.length) ? 'nvidia' : 'local',
  };
}
