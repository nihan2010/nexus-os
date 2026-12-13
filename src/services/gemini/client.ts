export const GEMINI_FREE_MODELS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Fast & Free Tier Default)' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Deep Coding & Analysis)' },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon (Frontier Reasoning)' },
] as const;

export type GeminiModelId = (typeof GEMINI_FREE_MODELS)[number]['id'] | string;

const LOCAL_KEY_STORAGE = 'nexus_gemini_api_key';
const LOCAL_MODEL_STORAGE = 'nexus_gemini_model';

export function getGeminiConfig(): {
  apiKey: string;
  model: string;
  source: 'env' | 'local' | 'none';
} {
  const envKey = import.meta.env.VITE_GEMINI_API_KEY?.trim() || '';
  const envModel = import.meta.env.VITE_GEMINI_MODEL?.trim() || '';

  const localModelRaw =
    typeof window !== 'undefined' ? window.localStorage.getItem(LOCAL_MODEL_STORAGE)?.trim() || '' : '';
  const isDeprecated = /^gemini-2\./i.test(localModelRaw);
  if (isDeprecated && typeof window !== 'undefined') {
    window.localStorage.setItem(LOCAL_MODEL_STORAGE, 'gemini-4-hydrogen');
  }
  const localModel = isDeprecated ? 'gemini-4-hydrogen' : localModelRaw;
  const model = localModel || envModel || 'gemini-4-hydrogen';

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

export function saveLocalGeminiConfig(apiKey: string, model: string): void {
  if (typeof window === 'undefined') return;
  if (apiKey.trim()) {
    window.localStorage.setItem(LOCAL_KEY_STORAGE, apiKey.trim());
  }
  if (model.trim()) {
    window.localStorage.setItem(LOCAL_MODEL_STORAGE, model.trim());
  }
}

export function clearLocalGeminiConfig(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(LOCAL_KEY_STORAGE);
}

export interface GeminiResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  rateLimited?: boolean;
  unconfigured?: boolean;
}

export async function generateGeminiText(params: {
  prompt: string;
  systemInstruction?: string;
  model?: string;
  jsonMode?: boolean;
  timeoutMs?: number;
}): Promise<GeminiResult<string>> {
  const cfg = getGeminiConfig();
  if (!cfg.apiKey) {
    return { ok: false, unconfigured: true, error: 'Gemini API key is not configured.' };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, error: 'Device is offline.' };
  }

  const targetModel = params.model || cfg.model;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    targetModel
  )}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 8000);

  try {
    const body: Record<string, unknown> = {
      contents: [{ role: 'user', parts: [{ text: params.prompt }] }],
      generationConfig: {
        temperature: params.jsonMode ? 0.1 : 0.6,
        ...(params.jsonMode ? { responseMimeType: 'application/json' } : {}),
      },
    };

    if (params.systemInstruction) {
      body.systemInstruction = { parts: [{ text: params.systemInstruction }] };
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (res.status === 429) {
      return {
        ok: false,
        rateLimited: true,
        error: 'Gemini free-tier rate limit (429) reached. Using local fallback.',
      };
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        error: `Gemini API error (${res.status}): ${errText.slice(0, 120) || res.statusText}`,
      };
    }

    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) {
      return { ok: false, error: 'Empty response from Gemini.' };
    }

    return { ok: true, data: text };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gemini request failed.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function generateGeminiJSON<T>(params: {
  prompt: string;
  systemInstruction?: string;
  model?: string;
  validate: (raw: unknown) => T | null;
}): Promise<GeminiResult<T>> {
  const res = await generateGeminiText({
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
    const parsed = JSON.parse(cleaned);
    const validated = params.validate(parsed);
    if (!validated) {
      return { ok: false, error: 'Gemini JSON did not match expected schema.' };
    }
    return { ok: true, data: validated };
  } catch {
    return { ok: false, error: 'Failed to parse Gemini JSON output.' };
  }
}
