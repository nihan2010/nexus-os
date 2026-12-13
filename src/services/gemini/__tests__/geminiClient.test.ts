import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearLocalGeminiConfig,
  generateGeminiJSON,
  generateGeminiText,
  getGeminiConfig,
  saveLocalGeminiConfig,
} from '@/services/gemini/client';

describe('gemini client', () => {
  beforeEach(() => {
    clearLocalGeminiConfig();
    vi.restoreAllMocks();
  });

  it('reports unconfigured cleanly without crashing when no API key exists', async () => {
    const cfg = getGeminiConfig();
    if (cfg.source === 'none') {
      const res = await generateGeminiText({ prompt: 'Hello' });
      expect(res.ok).toBe(false);
      expect(res.unconfigured).toBe(true);
    }
  });

  it('handles 429 rate-limit responses gracefully', async () => {
    saveLocalGeminiConfig('test-key-123', 'gemini-2.5-flash-lite');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
      })
    );

    const res = await generateGeminiJSON({
      prompt: 'Test',
      validate: (x) => x,
    });
    expect(res.ok).toBe(false);
    expect(res.rateLimited).toBe(true);
    expect(res.error).toMatch(/429/);
  });

  it('parses valid structured JSON responses from Gemini', async () => {
    saveLocalGeminiConfig('test-key-123', 'gemini-2.5-flash-lite');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: '{"categories":["Food & Dining"]}' }] } }],
        }),
      })
    );

    const res = await generateGeminiJSON<{ categories: string[] }>({
      prompt: 'Test',
      validate: (raw) =>
        raw && typeof raw === 'object' && 'categories' in raw ? (raw as { categories: string[] }) : null,
    });
    expect(res.ok).toBe(true);
    expect(res.data?.categories).toEqual(['Food & Dining']);
  });
});
