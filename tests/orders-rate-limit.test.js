import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/rateLimit', () => ({
  extractClientIp: vi.fn(),
  checkRateLimit: vi.fn(),
}));

vi.mock('@/auth', () => ({
  auth: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/lib/db', () => ({
  default: vi.fn().mockResolvedValue({}),
}));

vi.mock('@/models/Order', () => ({
  default: {
    create: vi.fn().mockResolvedValue({}),
    findOne: vi.fn().mockImplementation((filter) =>
      filter?.paymentStatus === 'paid'
        ? Promise.resolve(null)
        : { sort: vi.fn().mockResolvedValue(null) }
    ),
    updateMany: vi.fn().mockResolvedValue({ modifiedCount: 0 }),
  },
}));

vi.mock('@/models/Cart', () => ({
  default: {
    updateOne: vi.fn().mockResolvedValue({}),
  },
}));

vi.mock('@/lib/pricing', () => ({
  calculateOrderQuote: vi.fn(),
}));

vi.mock('@/lib/razorpay', () => ({
  getRazorpayClient: vi.fn(),
}));

vi.mock('@/lib/checkout', async () => {
  const actual = await vi.importActual('@/lib/checkout');
  return {
    ...actual,
    commitOrderInventoryAndCoupon: vi.fn(),
    generateOrderNumber: vi.fn(() => 'ATL-20261215-TEST01'),
    getSessionLockState: vi.fn(),
    signReceiptToken: vi.fn(() => 'signed_token_123'),
  };
});

import { POST } from '@/app/api/orders/route';
import { extractClientIp, checkRateLimit } from '@/lib/rateLimit';
import dbConnect from '@/lib/db';
import Order from '@/models/Order';
import { calculateOrderQuote } from '@/lib/pricing';
import { getRazorpayClient } from '@/lib/razorpay';
import {
  commitOrderInventoryAndCoupon,
  getSessionLockState,
} from '@/lib/checkout';

function makeCodPayload() {
  return {
    email: 'shopper@example.com',
    sessionId: 'sess_test_123',
    paymentMethod: 'cod',
    shippingAddress: {
      name: 'Aarav Sharma',
      phone: '9876543210',
      line1: '42 Linking Road, Bandra West',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400050',
    },
    items: [
      {
        productId: '65f1a0000000000000000001',
        sku: 'LIN-M-IVORY',
        quantity: 1,
      },
    ],
  };
}

describe('POST /api/orders — COD RateLimitBucket protection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    extractClientIp.mockReturnValue('203.0.113.88');
    calculateOrderQuote.mockResolvedValue({
      items: [
        {
          productId: '65f1a0000000000000000001',
          sku: 'LIN-M-IVORY',
          name: 'Relaxed Linen Camp Shirt',
          size: 'M',
          color: 'Ivory White',
          quantity: 1,
          unitPrice: 149900,
        },
      ],
      pricing: {
        subtotal: 149900,
        discount: 0,
        gst: 16061,
        shipping: 0,
        total: 149900,
        couponValid: false,
      },
      coupon: null,
    });
    getSessionLockState.mockResolvedValue({ active: true });
    commitOrderInventoryAndCoupon.mockResolvedValue({ ok: true });
  });

  it('blocks burst COD submissions with 429 and Retry-After header when RateLimitBucket denies', async () => {
    checkRateLimit.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      count: 11,
      resetAt: new Date('2026-12-15T08:15:00.000Z'),
      retryAfterSeconds: 480,
    });

    const req = new Request('http://localhost/api/orders', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '203.0.113.88',
      },
      body: JSON.stringify(makeCodPayload()),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(extractClientIp).toHaveBeenCalledTimes(1);
    expect(checkRateLimit).toHaveBeenCalledWith({
      key: 'order_cod:203.0.113.88',
      limit: 10,
      windowMs: 900000,
    });
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('480');
    expect(data.retryAfterSeconds).toBe(480);
    expect(dbConnect).not.toHaveBeenCalled();
    expect(Order.create).not.toHaveBeenCalled();
  });

  it('allows normal COD checkout (201) when checkRateLimit permits', async () => {
    checkRateLimit.mockResolvedValueOnce({
      allowed: true,
      remaining: 9,
      count: 1,
      resetAt: new Date('2026-12-15T08:15:00.000Z'),
      retryAfterSeconds: 0,
    });

    const req = new Request('http://localhost/api/orders', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '203.0.113.88',
      },
      body: JSON.stringify(makeCodPayload()),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(checkRateLimit).toHaveBeenCalledWith({
      key: 'order_cod:203.0.113.88',
      limit: 10,
      windowMs: 900000,
    });
    expect(res.status).toBe(201);
    expect(data.ok).toBe(true);
    expect(data.paymentMethod).toBe('cod');
    expect(Order.create).toHaveBeenCalledTimes(1);
  });

  it('returns 400 on malformed JSON without calling checkRateLimit', async () => {
    const req = new Request('http://localhost/api/orders', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not-valid-json',
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(checkRateLimit).not.toHaveBeenCalled();
  });

  it('blocks burst Razorpay order initiation with 429 and Retry-After header when RateLimitBucket denies', async () => {
    const rzpOrdersCreate = vi.fn();
    getRazorpayClient.mockReturnValue({
      orders: { create: rzpOrdersCreate },
    });
    checkRateLimit.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      count: 16,
      resetAt: new Date('2026-12-15T08:15:00.000Z'),
      retryAfterSeconds: 600,
    });

    const req = new Request('http://localhost/api/orders', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '203.0.113.88',
      },
      body: JSON.stringify({ ...makeCodPayload(), paymentMethod: 'razorpay' }),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(extractClientIp).toHaveBeenCalledTimes(1);
    expect(checkRateLimit).toHaveBeenCalledWith({
      key: 'order_razorpay:203.0.113.88',
      limit: 15,
      windowMs: 900000,
    });
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('600');
    expect(data.retryAfterSeconds).toBe(600);
    expect(dbConnect).not.toHaveBeenCalled();
    expect(rzpOrdersCreate).not.toHaveBeenCalled();
  });
});
