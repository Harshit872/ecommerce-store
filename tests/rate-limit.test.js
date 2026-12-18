import { describe, it, expect, vi } from 'vitest';
import { checkRateLimit, extractClientIp } from '@/lib/rateLimit';

describe('extractClientIp', () => {
  it('parses the first IP from x-forwarded-for, falls back to x-real-ip, then unknown', () => {
    const reqForwarded = new Request('http://localhost/api/orders/lookup', {
      headers: { 'x-forwarded-for': '203.0.113.10, 10.0.0.1' },
    });
    expect(extractClientIp(reqForwarded)).toBe('203.0.113.10');

    const reqRealIp = new Request('http://localhost/api/orders/lookup', {
      headers: { 'x-real-ip': '198.51.100.42' },
    });
    expect(extractClientIp(reqRealIp)).toBe('198.51.100.42');

    const reqUnknown = new Request('http://localhost/api/orders/lookup');
    expect(extractClientIp(reqUnknown)).toBe('unknown');
  });
});

describe('checkRateLimit', () => {
  it('increments an active non-expired bucket atomically and blocks once count exceeds limit', async () => {
    const now = new Date('2026-12-14T10:00:00.000Z');
    const expiresAt = new Date('2026-12-14T10:15:00.000Z');
    let currentCount = 8;

    const BucketModel = {
      findOneAndUpdate: vi.fn().mockImplementation(async (filter, update) => {
        if (filter.expiresAt?.$gt && update.$inc?.count === 1) {
          currentCount += 1;
          return { key: filter.key, count: currentCount, expiresAt };
        }
        return null;
      }),
    };

    const connectFn = vi.fn().mockResolvedValue({});

    const resAllowed9 = await checkRateLimit({
      key: 'order_lookup:203.0.113.10',
      limit: 10,
      windowMs: 15 * 60 * 1000,
      now,
      deps: { connectFn, BucketModel },
    });
    expect(resAllowed9).toEqual({
      allowed: true,
      remaining: 1,
      count: 9,
      resetAt: expiresAt,
      retryAfterSeconds: 0,
    });

    const resAllowed10 = await checkRateLimit({
      key: 'order_lookup:203.0.113.10',
      limit: 10,
      windowMs: 15 * 60 * 1000,
      now,
      deps: { connectFn, BucketModel },
    });
    expect(resAllowed10).toEqual({
      allowed: true,
      remaining: 0,
      count: 10,
      resetAt: expiresAt,
      retryAfterSeconds: 0,
    });

    const resBlocked11 = await checkRateLimit({
      key: 'order_lookup:203.0.113.10',
      limit: 10,
      windowMs: 15 * 60 * 1000,
      now,
      deps: { connectFn, BucketModel },
    });
    expect(resBlocked11.allowed).toBe(false);
    expect(resBlocked11.remaining).toBe(0);
    expect(resBlocked11.count).toBe(11);
    expect(resBlocked11.retryAfterSeconds).toBe(900);
    expect(connectFn).toHaveBeenCalledTimes(3);
  });

  it('resets count to 1 with fresh expiresAt when active bucket is null (new or expired)', async () => {
    const now = new Date('2026-12-14T10:00:00.000Z');
    const windowMs = 15 * 60 * 1000;
    const expectedExpiresAt = new Date(now.getTime() + windowMs);

    const findOneAndUpdate = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        key: 'order_lookup:198.51.100.1',
        count: 1,
        expiresAt: expectedExpiresAt,
      });

    const res = await checkRateLimit({
      key: 'order_lookup:198.51.100.1',
      limit: 10,
      windowMs,
      now,
      deps: { connectFn: vi.fn().mockResolvedValue({}), BucketModel: { findOneAndUpdate } },
    });

    expect(findOneAndUpdate).toHaveBeenCalledTimes(2);
    expect(findOneAndUpdate).toHaveBeenNthCalledWith(
      2,
      {
        key: 'order_lookup:198.51.100.1',
        $or: [{ expiresAt: { $lte: now } }, { expiresAt: { $exists: false } }],
      },
      { $set: { count: 1, expiresAt: expectedExpiresAt } },
      { upsert: true, new: true }
    );
    expect(res).toEqual({
      allowed: true,
      remaining: 9,
      count: 1,
      resetAt: expectedExpiresAt,
      retryAfterSeconds: 0,
    });
  });

  it('retries Step 1 increment once cleanly if concurrent upsert throws E11000', async () => {
    const now = new Date('2026-12-14T10:00:00.000Z');
    const windowMs = 15 * 60 * 1000;
    const expiresAt = new Date(now.getTime() + windowMs);

    const dupError = new Error('E11000 duplicate key error');
    dupError.code = 11000;

    const findOneAndUpdate = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(dupError)
      .mockResolvedValueOnce({
        key: 'order_lookup:race',
        count: 2,
        expiresAt,
      });

    const res = await checkRateLimit({
      key: 'order_lookup:race',
      limit: 10,
      windowMs,
      now,
      deps: { connectFn: vi.fn().mockResolvedValue({}), BucketModel: { findOneAndUpdate } },
    });

    expect(findOneAndUpdate).toHaveBeenCalledTimes(3);
    expect(res).toEqual({
      allowed: true,
      remaining: 8,
      count: 2,
      resetAt: expiresAt,
      retryAfterSeconds: 0,
    });
  });

  it('uses Upstash sliding window when upstashLimiter or Upstash env vars are active', async () => {
    const now = new Date('2026-12-14T10:00:00.000Z');
    const resetMs = now.getTime() + 45_000;
    const upstashLimiter = {
      limit: vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          limit: 5,
          remaining: 4,
          reset: resetMs,
          pending: Promise.resolve(),
        })
        .mockResolvedValueOnce({
          success: false,
          limit: 5,
          remaining: 0,
          reset: resetMs,
          pending: Promise.resolve(),
        }),
    };

    const allowedRes = await checkRateLimit({
      key: 'signup_otp_ip:203.0.113.10',
      limit: 5,
      windowMs: 15 * 60 * 1000,
      now,
      deps: { upstashLimiter },
    });
    expect(allowedRes).toEqual({
      allowed: true,
      remaining: 4,
      count: 1,
      resetAt: new Date(resetMs),
      retryAfterSeconds: 0,
    });

    const blockedRes = await checkRateLimit({
      key: 'signup_otp_ip:203.0.113.10',
      limit: 5,
      windowMs: 15 * 60 * 1000,
      now,
      deps: { upstashLimiter },
    });
    expect(blockedRes).toEqual({
      allowed: false,
      remaining: 0,
      count: 6,
      resetAt: new Date(resetMs),
      retryAfterSeconds: 45,
    });
    expect(upstashLimiter.limit).toHaveBeenCalledTimes(2);
  });
});
