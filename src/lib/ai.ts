import { db } from './db';
import { formatINR } from './utils';
import type { AIMessageSource } from '@/types/nexus';

export interface OllamaStatus {
  connected: boolean;
  models: string[];
  error?: string;
}

export async function checkOllamaStatus(baseUrl: string): Promise<OllamaStatus> {
  const cleanUrl = baseUrl.replace(/\/+$/, '');
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`${cleanUrl}/api/tags`, { signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) {
      return { connected: false, models: [], error: `HTTP ${res.status}` };
    }
    const data = (await res.json()) as { models?: Array<{ name: string }> };
    const models = (data.models || []).map((m) => m.name);
    return { connected: true, models };
  } catch (err) {
    return {
      connected: false,
      models: [],
      error: err instanceof Error ? err.message : 'Ollama unreachable',
    };
  }
}

export async function retrievePersonalContext(
  userId: string,
  query: string
): Promise<{ contextText: string; sources: AIMessageSource[] }> {
  const tokens = query
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 2);

  const [memories, tasks, projects, clients, transactions] = await Promise.all([
    db.memories.where('user_id').equals(userId).toArray(),
    db.tasks.where('user_id').equals(userId).toArray(),
    db.projects.where('user_id').equals(userId).toArray(),
    db.clients.where('user_id').equals(userId).toArray(),
    db.transactions.where('user_id').equals(userId).toArray(),
  ]);

  const sources: AIMessageSource[] = [];
  const snippets: string[] = [];

  const scoreMatch = (text: string) => {
    const lower = text.toLowerCase();
    return tokens.reduce((acc, t) => (lower.includes(t) ? acc + 1 : acc), 0);
  };

  for (const m of memories) {
    const score = scoreMatch(`${m.title} ${m.content} ${m.tags.join(' ')}`);
    if (score > 0 || tokens.length === 0) {
      sources.push({ entity_type: 'memory', entity_id: m.id, title: m.title });
      snippets.push(`[Memory: ${m.title}] ${m.content.slice(0, 280)}`);
    }
    if (snippets.length >= 4) break;
  }

  for (const p of projects) {
    const score = scoreMatch(`${p.name} ${p.description} ${p.technologies.join(' ')}`);
    if (score > 0) {
      sources.push({ entity_type: 'project', entity_id: p.id, title: p.name });
      snippets.push(
        `[Project: ${p.name}] Status: ${p.status}, Progress: ${p.progress}%, Tech: ${p.technologies.join(', ')}`
      );
    }
  }

  for (const t of tasks.filter((x) => x.status !== 'done').slice(0, 5)) {
    const score = scoreMatch(`${t.title} ${t.description || ''}`);
    if (score > 0 || query.toLowerCase().includes('task')) {
      sources.push({ entity_type: 'task', entity_id: t.id, title: t.title });
      snippets.push(`[Task: ${t.title}] Priority: ${t.priority}, Due: ${t.due_date || 'unscheduled'}`);
    }
  }

  if (query.toLowerCase().match(/spend|expense|income|balance|money|finance|budget/)) {
    const totalIncome = transactions
      .filter((tx) => tx.tx_type === 'income')
      .reduce((s, tx) => s + Number(tx.amount), 0);
    const totalExpense = transactions
      .filter((tx) => tx.tx_type === 'expense')
      .reduce((s, tx) => s + Number(tx.amount), 0);
    snippets.push(
      `[Finance Summary] Total Recorded Income: ${formatINR(totalIncome)}, Total Expenses: ${formatINR(totalExpense)}`
    );
  }

  for (const c of clients) {
    if (scoreMatch(`${c.name} ${c.company || ''}`) > 0) {
      sources.push({ entity_type: 'client', entity_id: c.id, title: c.name });
      snippets.push(`[Client: ${c.name}] Company: ${c.company || 'Independent'}, Status: ${c.status}`);
    }
  }

  return {
    contextText: snippets.slice(0, 8).join('\n'),
    sources: sources.slice(0, 6),
  };
}

export async function generateRuleBasedResponse(
  userId: string,
  prompt: string,
  usePersonalContext: boolean
): Promise<{ content: string; sources: AIMessageSource[] }> {
  const lower = prompt.toLowerCase();

  if (!usePersonalContext) {
    return {
      content:
        `### Rule-Based Assistant (Ollama Offline)\n\n` +
        `Local Ollama is not connected, and **Personal Context Retrieval** is currently disabled.\n\n` +
        `- Enable **Personal Context** in the chat bar to query your stored tasks, finances, projects, and memories offline.\n` +
        `- Or start Ollama locally (\`ollama serve\`) and configure your model in Settings for full LLM responses.`,
      sources: [],
    };
  }

  const { sources } = await retrievePersonalContext(userId, prompt);
  const [tasks, projects, transactions, habits, memories] = await Promise.all([
    db.tasks.where('user_id').equals(userId).toArray(),
    db.projects.where('user_id').equals(userId).toArray(),
    db.transactions.where('user_id').equals(userId).toArray(),
    db.habits.where('user_id').equals(userId).toArray(),
    db.memories.where('user_id').equals(userId).toArray(),
  ]);

  if (lower.match(/task|todo|plan|today|focus/)) {
    const pending = tasks.filter((t) => t.status !== 'done');
    const high = pending.filter((t) => t.priority === 'high' || t.priority === 'urgent');
    return {
      content:
        `### Rule-Based Task Brief\n\n` +
        `You have **${pending.length}** open tasks (**${high.length}** high/urgent priority).\n\n` +
        (pending.length > 0
          ? pending
              .slice(0, 5)
              .map((t) => `- **${t.title}** (${t.priority}${t.due_date ? `, due ${t.due_date}` : ''})`)
              .join('\n')
          : '_No open tasks found in your Life Planner._'),
      sources: pending.slice(0, 5).map((t) => ({ entity_type: 'task', entity_id: t.id, title: t.title })),
    };
  }

  if (lower.match(/spend|expense|income|finance|money|budget/)) {
    const income = transactions.filter((t) => t.tx_type === 'income').reduce((s, t) => s + Number(t.amount), 0);
    const expense = transactions.filter((t) => t.tx_type === 'expense').reduce((s, t) => s + Number(t.amount), 0);
    return {
      content:
        `### Rule-Based Finance Summary\n\n` +
        `- **Recorded Income:** ${formatINR(income)}\n` +
        `- **Recorded Expenses:** ${formatINR(expense)}\n` +
        `- **Net Cashflow:** ${formatINR(income - expense)}\n` +
        `- **Transactions Indexed:** ${transactions.length}`,
      sources: [],
    };
  }

  if (lower.match(/project|esp32|arduino|build|lab/)) {
    const active = projects.filter((p) => p.status === 'active');
    return {
      content:
        `### Rule-Based Project Lab Summary\n\n` +
        `You have **${active.length}** active projects out of **${projects.length}** total.\n\n` +
        active.slice(0, 5).map((p) => `- **${p.name}** (${p.category}) — ${p.progress}% complete`).join('\n'),
      sources: active.slice(0, 5).map((p) => ({ entity_type: 'project', entity_id: p.id, title: p.name })),
    };
  }

  return {
    content:
      `### Rule-Based Intelligence (Ollama Unavailable)\n\n` +
      `Here is a deterministic summary of your workspace:\n` +
      `- **Memories:** ${memories.length} stored\n` +
      `- **Open Tasks:** ${tasks.filter((t) => t.status !== 'done').length}\n` +
      `- **Active Projects:** ${projects.filter((p) => p.status === 'active').length}\n` +
      `- **Habits Tracked:** ${habits.length}\n` +
      `- **Transactions:** ${transactions.length}\n\n` +
      `Try asking about **tasks**, **finances**, or **projects**, or connect a local Ollama instance for natural-language reasoning.`,
    sources,
  };
}

export async function queryOllamaChat(params: {
  baseUrl: string;
  model: string;
  messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
}): Promise<string> {
  const cleanUrl = params.baseUrl.replace(/\/+$/, '');
  const res = await fetch(`${cleanUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: params.model,
      messages: params.messages,
      stream: false,
    }),
  });

  if (!res.ok) {
    throw new Error(`Ollama returned HTTP ${res.status}`);
  }

  const data = (await res.json()) as { message?: { content?: string } };
  if (!data.message?.content) {
    throw new Error('Empty response from Ollama');
  }
  return data.message.content;
}
