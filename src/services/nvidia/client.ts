export const NVIDIA_FREE_MODELS = [
  { id: 'nvidia/nemotron-3.5-lightning-30b-a3b', label: 'NVIDIA Nemotron 3.5 Lightning 30B (Default)' },
  { id: 'nvidia/nemotron-3.5-bolt-e4b', label: 'NVIDIA Nemotron 3.5 Bolt (Fastest)' },
  { id: 'mistralai/mistral-large-4-1t-a52b', label: 'Mistral Large 4 (Deep Reasoning)' },
  { id: 'z-ai/glm-5.3-flash', label: 'GLM 5.3 Flash' },
  { id: 'google/gemma-3-12b-it', label: 'Gemma 3 12B Instruct' },
] as const;

const DEFAULT_NVIDIA_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';
const LOCAL_KEY_STORAGE = 'nexus_nvidia_api_key';
const LOCAL_MODEL_STORAGE = 'nexus_nvidia_model';

export function getNvidiaConfig(): {
  apiKey: string;
  model: string;
  source: 'env' | 'local' | 'none';
} {
  const envKey = import.meta.env.VITE_NVIDIA_API_KEY?.trim() || '';
  const envModel = import.meta.env.VITE_NVIDIA_MODEL?.trim() || '';

  const localModelRaw =
    typeof window !== 'undefined' ? window.localStorage.getItem(LOCAL_MODEL_STORAGE)?.trim() || '' : '';
  const isRetired = /^(meta\/llama-3\.|qwen\/qwen2\.5|mistralai\/mistral-small|google\/gemma-3-12b-it)/i.test(
    localModelRaw
  );
  if (isRetired && typeof window !== 'undefined') {
    window.localStorage.setItem(LOCAL_MODEL_STORAGE, DEFAULT_NVIDIA_MODEL);
  }
  const localModel = isRetired ? DEFAULT_NVIDIA_MODEL : localModelRaw;
  const model = localModel || envModel || DEFAULT_NVIDIA_MODEL;

  if (envKey) {
    return { apiKey: envKey, model, source: 'env' };
  }

  if (typeof window !== 'undefined') {
    const localKey = window.localStorage.getItem(LOCAL_KEY_STORAGE)?.trim() || '';
    if (localKey) {
      return { apiKey: localKey, model, source: 'local' };
    }
  }

  return { apiKey: '', model, source: 'none' };
}

export function saveLocalNvidiaConfig(apiKey: string, model: string): void {
  if (typeof window === 'undefined') return;
  if (apiKey.trim()) {
    window.localStorage.setItem(LOCAL_KEY_STORAGE, apiKey.trim());
  }
  if (model.trim()) {
    window.localStorage.setItem(LOCAL_MODEL_STORAGE, model.trim());
  }
}

export function clearLocalNvidiaConfig(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(LOCAL_KEY_STORAGE);
}

export async function fetchAccountNvidiaModels(): Promise<string[]> {
  const cfg = getNvidiaConfig();
  try {
    const res = await fetch('/api/nvidia', {
      method: 'GET',
      headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {},
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { data?: Array<{ id: string }> };
    return (data.data || [])
      .map((m) => m.id)
      .filter((id) => !/embed|guard|safety|clip|detector|translate|pii|calibration/i.test(id));
  } catch {
    return [];
  }
}

export interface NvidiaResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  rateLimited?: boolean;
  unconfigured?: boolean;
}

export async function generateNvidiaText(params: {
  prompt: string;
  systemInstruction?: string;
  model?: string;
  jsonMode?: boolean;
  timeoutMs?: number;
}): Promise<NvidiaResult<string>> {
  const cfg = getNvidiaConfig();
  if (!cfg.apiKey) {
    return { ok: false, unconfigured: true, error: 'NVIDIA API key is not configured.' };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, error: 'Device is offline.' };
  }

  const targetModel = params.model || cfg.model;
  const endpoint = '/api/nvidia';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 12000);

  try {
    const messages: Array<{ role: string; content: string }> = [];
    if (params.systemInstruction) {
      messages.push({ role: 'system', content: params.systemInstruction });
    }
    messages.push({ role: 'user', content: params.prompt });

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: targetModel,
        messages,
        temperature: params.jsonMode ? 0.1 : 0.6,
        max_tokens: 1024,
        stream: false,
      }),
      signal: controller.signal,
    });

    if (res.status === 429) {
      return {
        ok: false,
        rateLimited: true,
        error: 'NVIDIA API rate limit (429) reached. Using local fallback.',
      };
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        error: `NVIDIA API error (${res.status}): ${errText.slice(0, 140) || res.statusText}`,
      };
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = json.choices?.[0]?.message?.content?.trim();
    if (!text) {
      return { ok: false, error: 'Empty response from NVIDIA AI.' };
    }

    return { ok: true, data: text };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'NVIDIA API request failed.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function streamNvidiaChat(params: {
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  model?: string;
  onToken: (accumulated: string) => void;
  timeoutMs?: number;
}): Promise<NvidiaResult<string>> {
  const cfg = getNvidiaConfig();
  if (!cfg.apiKey) {
    return { ok: false, unconfigured: true, error: 'NVIDIA API key is not configured.' };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, error: 'Device is offline.' };
  }

  const targetModel = params.model || cfg.model;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 20000);

  try {
    const res = await fetch('/api/nvidia', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: targetModel,
        messages: params.messages,
        temperature: 0.6,
        max_tokens: 1024,
        stream: true,
      }),
      signal: controller.signal,
    });

    if (res.status === 429) {
      return {
        ok: false,
        rateLimited: true,
        error: 'NVIDIA API rate limit (429) reached. Using local fallback.',
      };
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        error: `NVIDIA API error (${res.status}): ${errText.slice(0, 140) || res.statusText}`,
      };
    }

    if (!res.body) {
      // Fallback to JSON if body stream isn't exposed
      const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const full = json.choices?.[0]?.message?.content?.trim() || '';
      if (full) params.onToken(full);
      return full ? { ok: true, data: full } : { ok: false, error: 'Empty response from NVIDIA AI.' };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let accumulated = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string } }>;
          };
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) {
            accumulated += delta;
            params.onToken(accumulated);
          }
        } catch {
          // ignore partial SSE JSON frames
        }
      }
    }

    if (!accumulated.trim()) {
      return { ok: false, error: 'Empty stream from NVIDIA AI.' };
    }
    return { ok: true, data: accumulated.trim() };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'NVIDIA stream failed.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function generateNvidiaJSON<T>(params: {
  prompt: string;
  systemInstruction?: string;
  model?: string;
  validate: (raw: unknown) => T | null;
}): Promise<NvidiaResult<T>> {
  const res = await generateNvidiaText({
    prompt: params.prompt,
    systemInstruction: params.systemInstruction,
    model: params.model,
    jsonMode: true,
  });

  if (!res.ok || !res.data) {
    return {
      ok: false,
      error: res.error,
      rateLimited: res.rateLimited,
      unconfigured: res.unconfigured,
    };
  }

  try {
    const cleaned = res.data.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : cleaned);
    const validated = params.validate(parsed);
    if (!validated) {
      return { ok: false, error: 'NVIDIA JSON did not match expected schema.' };
    }
    return { ok: true, data: validated };
  } catch {
    return { ok: false, error: 'Failed to parse NVIDIA JSON output.' };
  }
}
