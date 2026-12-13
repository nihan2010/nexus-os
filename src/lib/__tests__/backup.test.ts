import { describe, expect, it } from 'vitest';
import { BackupPayloadSchema } from '@/lib/backup';

describe('backup validation', () => {
  it('validates a well-formed NEXUS_OS backup payload', () => {
    const sample = {
      app: 'NEXUS_OS',
      version: '1.0.0',
      exported_at: '2026-12-13T00:00:00Z',
      user_id: 'user-123',
      tables: {
        memories: [{ id: 'm-1', title: 'Test Memory' }],
      },
    };
    const res = BackupPayloadSchema.safeParse(sample);
    expect(res.success).toBe(true);
  });

  it('rejects invalid backup payloads safely', () => {
    const res = BackupPayloadSchema.safeParse({ app: 'OTHER', tables: {} });
    expect(res.success).toBe(false);
  });
});
