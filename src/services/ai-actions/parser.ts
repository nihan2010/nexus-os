import { NexusActionSchema, type ParsedActionResult } from './schemas';
import { generateGeminiJSON, getGeminiConfig } from '@/services/gemini/client';
import { todayISO } from '@/lib/utils';

const ROUTE_MAP: Array<{
  keywords: string[];
  route:
    | '/'
    | '/intelligence'
    | '/memories'
    | '/finance'
    | '/studio'
    | '/projects'
    | '/planner'
    | '/graph'
    | '/scanner'
    | '/devices'
    | '/analytics'
    | '/settings';
  label: string;
}> = [
  { keywords: ['command center', 'home', 'dashboard'], route: '/', label: 'Command Center' },
  { keywords: ['nexus ai', 'intelligence', 'chat', 'assistant'], route: '/intelligence', label: 'Nexus AI' },
  { keywords: ['memory', 'memories', 'vault', 'notes'], route: '/memories', label: 'Memory Vault' },
  { keywords: ['finance', 'money', 'expense', 'income', 'budget', 'accounts'], route: '/finance', label: 'Finance' },
  { keywords: ['studio', 'client', 'clients', 'leads', 'invoice'], route: '/studio', label: 'Studio Manager' },
  { keywords: ['project', 'projects', 'lab'], route: '/projects', label: 'Project Lab' },
  { keywords: ['planner', 'task', 'tasks', 'habit', 'habits', 'calendar'], route: '/planner', label: 'Life Planner' },
  { keywords: ['graph', 'knowledge graph', 'network'], route: '/graph', label: 'Knowledge Graph' },
  { keywords: ['scanner', 'ocr', 'scan'], route: '/scanner', label: 'Smart Scanner' },
  { keywords: ['device', 'devices', 'telemetry'], route: '/devices', label: 'Device Hub' },
  { keywords: ['analytics', 'charts', 'reports'], route: '/analytics', label: 'Analytics' },
  { keywords: ['settings', 'backup', 'restore'], route: '/settings', label: 'Settings & Backup' },
];

function inferExpenseCategory(text: string): string {
  const lower = text.toLowerCase();
  if (/swiggy|zomato|food|lunch|dinner|breakfast|coffee|cafe|restaurant/.test(lower)) return 'Food & Dining';
  if (/uber|ola|fuel|petrol|diesel|metro|bus|cab|auto|train|flight/.test(lower)) return 'Transport';
  if (/amazon|flipkart|shopping|clothes|shoes/.test(lower)) return 'Shopping';
  if (/rent|electricity|wifi|internet|bill|recharge|water/.test(lower)) return 'Bills & Utilities';
  if (/esp32|arduino|sensor|resistor|pcb|component|hardware/.test(lower)) return 'Hardware & Components';
  return 'General';
}

export function parseCommandRuleBased(input: string): ParsedActionResult {
  const text = input.trim();
  const lower = text.toLowerCase();

  if (!text) {
    return { status: 'unknown', engine: 'rule-based' };
  }

  // 1. Navigation intent
  if (/^(go to|open|show|navigate to|switch to)\s+/i.test(lower)) {
    const target = lower.replace(/^(go to|open|show|navigate to|switch to)\s+/i, '').trim();
    const match = ROUTE_MAP.find((r) => r.keywords.some((k) => target.includes(k)));
    if (match) {
      return {
        status: 'ready',
        action: { type: 'navigate', route: match.route, label: match.label },
        engine: 'rule-based',
      };
    }
  }

  // 2. Income intent
  if (/\b(received|earned|income|salary|credited|got paid|client paid)\b/i.test(lower)) {
    const amtMatch = text.match(/(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d{1,2})?)/i);
    const amount = amtMatch ? parseFloat(amtMatch[1]) : NaN;
    const category = /salary/i.test(lower) ? 'Salary' : /freelance|client/i.test(lower) ? 'Freelance' : 'Income';

    if (!Number.isFinite(amount) || amount <= 0) {
      return {
        status: 'needs_followup',
        missingField: 'amount',
        followupPrompt: `How much income did you receive for "${text}" (in INR)?`,
        partialDraft: { type: 'add_income', currency: 'INR', category, note: text, date: todayISO() },
        engine: 'rule-based',
      };
    }

    const parsed = NexusActionSchema.safeParse({
      type: 'add_income',
      amount,
      currency: 'INR',
      category,
      note: text,
      date: todayISO(),
    });
    if (parsed.success) {
      return { status: 'ready', action: parsed.data, engine: 'rule-based' };
    }
  }

  // 3. Expense intent
  if (/\b(spent|expense|paid|bought|cost|rs\.?|inr|₹)\b/i.test(lower)) {
    const amtMatch = text.match(/(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d{1,2})?)/i);
    const amount = amtMatch ? parseFloat(amtMatch[1]) : NaN;
    const category = inferExpenseCategory(text);
    const forMatch = text.match(/\b(?:on|for|at)\s+([a-zA-Z0-9 &._-]{2,40})/i);
    const note = forMatch ? forMatch[1].trim() : text;

    if (!Number.isFinite(amount) || amount <= 0) {
      return {
        status: 'needs_followup',
        missingField: 'amount',
        followupPrompt: `How much was the expense for "${note}" (in INR)?`,
        partialDraft: { type: 'add_expense', currency: 'INR', category, note, date: todayISO() },
        engine: 'rule-based',
      };
    }

    const parsed = NexusActionSchema.safeParse({
      type: 'add_expense',
      amount,
      currency: 'INR',
      category,
      note,
      date: todayISO(),
    });
    if (parsed.success) {
      return { status: 'ready', action: parsed.data, engine: 'rule-based' };
    }
  }

  // 4. Project intent
  if (/\b(new project|create project|add project|start project)\b/i.test(lower)) {
    const cleaned = text.replace(/\b(new project|create project|add project|start project)\b[:\s]*/i, '').trim();
    if (!cleaned) {
      return {
        status: 'needs_followup',
        missingField: 'title',
        followupPrompt: 'What should the new project be titled?',
        partialDraft: { type: 'create_project', category: 'software', status: 'active' },
        engine: 'rule-based',
      };
    }

    let category: 'esp32' | 'arduino' | 'electronics' | 'website' | 'software' = 'software';
    if (/esp32/i.test(cleaned)) category = 'esp32';
    else if (/arduino/i.test(cleaned)) category = 'arduino';
    else if (/pcb|circuit|electronics|sensor/i.test(cleaned)) category = 'electronics';
    else if (/web|site|landing|react/i.test(cleaned)) category = 'website';

    const techs: string[] = [];
    if (/esp32/i.test(cleaned)) techs.push('ESP32');
    if (/arduino/i.test(cleaned)) techs.push('Arduino');
    if (/react/i.test(cleaned)) techs.push('React');
    if (/mqtt/i.test(cleaned)) techs.push('MQTT');

    const parsed = NexusActionSchema.safeParse({
      type: 'create_project',
      title: cleaned,
      category,
      technologies: techs,
      status: 'active',
    });
    if (parsed.success) {
      return { status: 'ready', action: parsed.data, engine: 'rule-based' };
    }
  }

  // 5. Task intent
  if (/\b(add task|new task|create task|todo|remind me to)\b/i.test(lower)) {
    let title = text.replace(/\b(add task|new task|create task|todo|remind me to)\b[:\s]*/i, '').trim();
    let priority: 'low' | 'medium' | 'high' | 'urgent' = 'medium';
    if (/\burgent\b/i.test(title)) {
      priority = 'urgent';
      title = title.replace(/\burgent\b/i, '').trim();
    } else if (/\bhigh priority\b|\bhigh\b/i.test(title)) {
      priority = 'high';
      title = title.replace(/\bhigh priority\b|\bhigh\b/i, '').trim();
    } else if (/\blow priority\b|\blow\b/i.test(title)) {
      priority = 'low';
      title = title.replace(/\blow priority\b|\blow\b/i, '').trim();
    }

    let dueDate: string | undefined;
    if (/\btoday\b/i.test(title)) {
      dueDate = todayISO();
      title = title.replace(/\btoday\b/i, '').trim();
    } else if (/\btomorrow\b/i.test(title)) {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      dueDate = d.toISOString().slice(0, 10);
      title = title.replace(/\btomorrow\b/i, '').trim();
    }

    if (!title) {
      return {
        status: 'needs_followup',
        missingField: 'title',
        followupPrompt: 'What is the task title?',
        partialDraft: { type: 'create_task', priority, dueDate },
        engine: 'rule-based',
      };
    }

    const parsed = NexusActionSchema.safeParse({
      type: 'create_task',
      title,
      priority,
      dueDate,
    });
    if (parsed.success) {
      return { status: 'ready', action: parsed.data, engine: 'rule-based' };
    }
  }

  // 6. Memory intent
  if (/\b(save memory|new memory|create memory|add memory|remember|note that|idea:)\b/i.test(lower)) {
    const cleaned = text
      .replace(/\b(save memory|new memory|create memory|add memory|remember|note that|idea:)\b[:\s]*/i, '')
      .trim();
    if (!cleaned) {
      return {
        status: 'needs_followup',
        missingField: 'title',
        followupPrompt: 'What would you like to save to Memory Vault?',
        partialDraft: { type: 'add_memory', memoryType: 'note' },
        engine: 'rule-based',
      };
    }
    const isIdea = /\bidea\b/i.test(lower);
    const parsed = NexusActionSchema.safeParse({
      type: 'add_memory',
      title: cleaned.slice(0, 60),
      content: cleaned,
      memoryType: isIdea ? 'idea' : 'note',
      category: isIdea ? 'Ideas' : 'General',
    });
    if (parsed.success) {
      return { status: 'ready', action: parsed.data, engine: 'rule-based' };
    }
  }

  return { status: 'unknown', engine: 'rule-based' };
}

export async function parseCommandWithAI(params: {
  input: string;
  ollamaUrl?: string;
  ollamaModel?: string;
  contextHints?: { accounts?: string[]; projects?: string[]; categories?: string[] };
}): Promise<ParsedActionResult> {
  const { input, ollamaUrl, ollamaModel, contextHints } = params;

  // 1. Try Gemini free-tier structured JSON if configured & online
  const geminiCfg = getGeminiConfig();
  if (geminiCfg.apiKey) {
    const hints = [
      contextHints?.accounts?.length ? `Accounts: ${contextHints.accounts.join(', ')}` : '',
      contextHints?.categories?.length ? `Categories: ${contextHints.categories.join(', ')}` : '',
      contextHints?.projects?.length ? `Projects: ${contextHints.projects.join(', ')}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    const gemRes = await generateGeminiJSON({
      prompt: `Today is ${todayISO()}. ${hints ? `User records: ${hints}. ` : ''}Command: "${input}"`,
      systemInstruction:
        'Parse the user command into a single JSON object matching one of: ' +
        '{"type":"add_expense","amount":number,"currency":"INR","category":string,"account"?:string,"note":string,"date"?:YYYY-MM-DD} | ' +
        '{"type":"add_income","amount":number,"currency":"INR","category":string,"account"?:string,"note":string,"date"?:YYYY-MM-DD} | ' +
        '{"type":"create_project","title":string,"category":"esp32"|"arduino"|"electronics"|"software"|"website"|"client"|"other","budget":number,"notes":string,"status":"active","technologies":string[]} | ' +
        '{"type":"create_task","title":string,"priority":"low"|"medium"|"high"|"urgent","dueDate"?:YYYY-MM-DD,"projectOrTag"?:string} | ' +
        '{"type":"add_memory","title":string,"content":string,"tags":string[],"category":string,"memoryType":"note"|"idea"} | ' +
        '{"type":"navigate","route":"/"|"/finance"|"/memories"|"/projects"|"/planner"|"/studio"|"/graph"|"/scanner"|"/analytics"|"/devices"|"/settings"|"/intelligence"}. ' +
        'If critical fields like amount or title are missing, return {"needs_followup":true,"missingField":string,"followupPrompt":string}. Return ONLY valid JSON.',
      validate: (raw) => raw as Record<string, unknown>,
    });

    if (gemRes.ok && gemRes.data) {
      if (gemRes.data.needs_followup === true && typeof gemRes.data.followupPrompt === 'string') {
        return {
          status: 'needs_followup',
          missingField: String(gemRes.data.missingField || 'title'),
          followupPrompt: gemRes.data.followupPrompt,
          partialDraft: {},
          engine: 'gemini',
        };
      }
      const validated = NexusActionSchema.safeParse(gemRes.data);
      if (validated.success) {
        return { status: 'ready', action: validated.data, engine: 'gemini' };
      }
    }
  }

  // 2. Try local Ollama if configured
  if (ollamaUrl) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const cleanUrl = ollamaUrl.replace(/\/+$/, '');
      const res = await fetch(`${cleanUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: ollamaModel || 'llama3.2',
          stream: false,
          format: 'json',
          messages: [
            {
              role: 'system',
              content:
                'Extract one JSON object matching add_expense, add_income, create_project, create_task, add_memory, or navigate. Return ONLY valid JSON.',
            },
            { role: 'user', content: input },
          ],
        }),
      });
      clearTimeout(timeout);

      if (res.ok) {
        const data = (await res.json()) as { message?: { content?: string } };
        if (data.message?.content) {
          const parsedJson = JSON.parse(data.message.content);
          const validated = NexusActionSchema.safeParse(parsedJson);
          if (validated.success) {
            return { status: 'ready', action: validated.data, engine: 'ollama' };
          }
        }
      }
    } catch {
      // Fall back cleanly to deterministic rule-based parser
    }
  }

  return parseCommandRuleBased(input);
}
