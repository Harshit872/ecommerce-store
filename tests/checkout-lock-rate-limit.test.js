import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/rateLimit', () => ({
  extractClientIp: vi.fn(),
  checkRateLimit: vi.fn(),
}));

vi.mock('@/lib/checkout', async () => {
  const actual = await vi.importActual('@/lib/checkout');
  return {
    ...actual,
    acquireCheckoutLocks: vi.fn(),
    getSessionLockState: vi.fn(),
    releaseCheckoutLocks: vi.fn(),
  };
});

import { POST } from '@/app/api/checkout/lock/route';
import { extractClientIp, checkRateLimit } from '@/lib/rateLimit';
import { acquireCheckoutLocks } from '@/lib/checkout';

function makeValidLockPayload() {
  return {
    sessionId: 'sess_lock_123',
    items: [
      {
        productId: '65f1a0000000000000000001',
        sku: 'LIN-M-IVORY',
        quantity: 2,
      },
    ],
  };
}

describe('POST /api/checkout/lock — RateLimitBucket protection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    extractClientIp.mockReturnValue('203.0.113.55');
    acquireCheckoutLocks.mockResolvedValue({
      ok: true,
      reused: false,
      expiresAt: new Date('2026-12-15T12:10:00.000Z'),
      locks: [{ sku: 'LIN-M-IVORY', quantity: 2 }],
    });
  });

  it('returns 400 on malformed JSON without calling checkRateLimit or acquireCheckoutLocks', async () => {
    const req = new Request('http://localhost/api/checkout/lock', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{invalid-json',
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toBe('Invalid JSON request body');
    expect(checkRateLimit).not.toHaveBeenCalled();
    expect(acquireCheckoutLocks).not.toHaveBeenCalled();
  });

  it('returns 400 on invalid schema payload without calling checkRateLimit or acquireCheckoutLocks', async () => {
    const req = new Request('http://localhost/api/checkout/lock', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: '', items: [] }),
    });

    const res = await POST(req);

    expect(res.status).toBe(400);
    expect(checkRateLimit).not.toHaveBeenCalled();
    expect(acquireCheckoutLocks).not.toHaveBeenCalled();
  });

  it('returns 429 with Retry-After header when RateLimitBucket denies checkout_lock', async () => {
    checkRateLimit.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      count: 31,
      resetAt: new Date('2026-12-15T12:10:00.000Z'),
      retryAfterSeconds: 420,
    });

    const req = new Request('http://localhost/api/checkout/lock', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '203.0.113.55',
      },
      body: JSON.stringify(makeValidLockPayload()),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(extractClientIp).toHaveBeenCalledTimes(1);
    expect(checkRateLimit).toHaveBeenCalledWith({
      key: 'checkout_lock:203.0.113.55',
      limit: 30,
      windowMs: 600000,
    });
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('420');
    expect(data.retryAfterSeconds).toBe(420);
    expect(acquireCheckoutLocks).not.toHaveBeenCalled();
  });

  it('calls acquireCheckoutLocks and returns 200 when checkRateLimit permits', async () => {
    checkRateLimit.mockResolvedValueOnce({
      allowed: true,
      remaining: 29,
      count: 1,
      resetAt: new Date('2026-12-15T12:10:00.000Z'),
      retryAfterSeconds: 0,
    });

    const req = new Request('http://localhost/api/checkout/lock', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '203.0.113.55',
      },
      body: JSON.stringify(makeValidLockPayload()),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(checkRateLimit).toHaveBeenCalledWith({
      key: 'checkout_lock:203.0.113.55',
      limit: 30,
      windowMs: 600000,
    });
    expect(res.status).toBe(200);
    expect(data.ok).toBe(true);
    expect(acquireCheckoutLocks).toHaveBeenCalledTimes(1);
  });
});
