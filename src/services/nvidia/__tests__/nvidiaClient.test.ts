import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearLocalNvidiaConfig,
  generateNvidiaJSON,
  generateNvidiaText,
  getNvidiaConfig,
  saveLocalNvidiaConfig,
  streamNvidiaChat,
} from '@/services/nvidia/client';

describe('nvidia client', () => {
  beforeEach(() => {
    clearLocalNvidiaConfig();
    vi.restoreAllMocks();
  });

  it('reports unconfigured cleanly without crashing when no API key exists', async () => {
    const cfg = getNvidiaConfig();
    if (cfg.source === 'none') {
      const res = await generateNvidiaText({ prompt: 'Hello' });
      expect(res.ok).toBe(false);
      expect(res.unconfigured).toBe(true);
    }
  });

  it('handles 429 rate-limit responses gracefully', async () => {
    saveLocalNvidiaConfig('nvapi-test-123', 'google/gemma-3-12b-it');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
      })
    );

    const res = await generateNvidiaJSON({
      prompt: 'Test',
      validate: (x) => x,
    });
    expect(res.ok).toBe(false);
    expect(res.rateLimited).toBe(true);
    expect(res.error).toMatch(/429/);
  });

  it('parses valid structured JSON responses from NVIDIA NIM', async () => {
    saveLocalNvidiaConfig('nvapi-test-123', 'google/gemma-3-12b-it');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: '{"categories":["Food & Dining"]}' } }],
        }),
      })
    );

    const res = await generateNvidiaJSON<{ categories: string[] }>({
      prompt: 'Test',
      validate: (raw) =>
        raw && typeof raw === 'object' && 'categories' in raw ? (raw as { categories: string[] }) : null,
    });
    expect(res.ok).toBe(true);
    expect(res.data?.categories).toEqual(['Food & Dining']);
  });

  it('streams SSE delta tokens progressively via streamNvidiaChat', async () => {
    saveLocalNvidiaConfig('nvapi-test-123', 'nvidia/nemotron-3.5-lightning-30b-a3b');
    const ssePayload =
      'data: {"choices":[{"delta":{"content":"Hello "}}]}\n\n' +
      'data: {"choices":[{"delta":{"content":"NEXUS!"}}]}\n\n' +
      'data: [DONE]\n\n';
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(ssePayload));
        controller.close();
      },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        body: stream,
      })
    );

    const partials: string[] = [];
    const res = await streamNvidiaChat({
      messages: [{ role: 'user', content: 'Hi' }],
      onToken: (acc) => partials.push(acc),
    });

    expect(res.ok).toBe(true);
    expect(res.data).toBe('Hello NEXUS!');
    expect(partials).toEqual(['Hello ', 'Hello NEXUS!']);
  });
});
