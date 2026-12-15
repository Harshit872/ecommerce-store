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
  isSamePendingRazorpayOrder,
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

describe('isSamePendingRazorpayOrder & POST /api/orders Razorpay retry deduplication', () => {
  const baseAddress = {
    name: 'Aarav Sharma',
    phone: '9876543210',
    line1: '42 Linking Road, Bandra West',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400050',
  };

  const baseSnapshot = {
    email: 'shopper@example.com',
    couponCode: null,
    pricing: { total: 149900 },
    shippingAddress: baseAddress,
    items: [
      {
        productId: '65f1a0000000000000000001',
        sku: 'LIN-M-IVORY',
        quantity: 1,
      },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    extractClientIp.mockReturnValue('203.0.113.88');
    checkRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 14,
      count: 1,
      resetAt: new Date('2026-12-15T08:15:00.000Z'),
      retryAfterSeconds: 0,
    });
    Order.findOne.mockImplementation((filter) =>
      filter?.paymentStatus === 'paid'
        ? Promise.resolve(null)
        : { sort: vi.fn().mockResolvedValue(null) }
    );
    Order.updateMany.mockResolvedValue({ modifiedCount: 0 });
    Order.create.mockResolvedValue({});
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

  it('compares order snapshots structurally in isSamePendingRazorpayOrder', () => {
    const existing = {
      email: ' Shopper@Example.com ',
      couponCode: null,
      pricing: { total: 149900 },
      shippingAddress: {
        name: ' Aarav Sharma ',
        phone: '9876543210',
        line1: '42 Linking Road, Bandra West',
        city: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400050',
      },
      items: [
        {
          productId: { toString: () => '65f1a0000000000000000001' },
          sku: 'LIN-M-IVORY',
          quantity: 1,
        },
      ],
    };

    expect(isSamePendingRazorpayOrder(existing, baseSnapshot)).toBe(true);
    expect(
      isSamePendingRazorpayOrder(existing, {
        ...baseSnapshot,
        couponCode: 'FIRST20',
      })
    ).toBe(false);
    expect(
      isSamePendingRazorpayOrder(existing, {
        ...baseSnapshot,
        pricing: { total: 119920 },
      })
    ).toBe(false);
    expect(
      isSamePendingRazorpayOrder(existing, {
        ...baseSnapshot,
        email: 'other@example.com',
      })
    ).toBe(false);
    expect(
      isSamePendingRazorpayOrder(existing, {
        ...baseSnapshot,
        shippingAddress: { ...baseAddress, pincode: '400051' },
      })
    ).toBe(false);
    expect(
      isSamePendingRazorpayOrder(existing, {
        ...baseSnapshot,
        items: [
          {
            productId: '65f1a0000000000000000001',
            sku: 'LIN-M-IVORY',
            quantity: 2,
          },
        ],
      })
    ).toBe(false);
  });

  it('reuses existing pending Razorpay order (200, reused: true) when modal is retried with identical snapshot', async () => {
    const rzpOrdersCreate = vi.fn();
    getRazorpayClient.mockReturnValue({ orders: { create: rzpOrdersCreate } });

    const existingPending = {
      orderNumber: 'ATL-20261215-OLD111',
      email: 'shopper@example.com',
      couponCode: null,
      pricing: { total: 149900 },
      shippingAddress: baseAddress,
      items: [
        {
          productId: '65f1a0000000000000000001',
          sku: 'LIN-M-IVORY',
          quantity: 1,
        },
      ],
      razorpayOrderId: 'order_existing_rzp_1',
    };

    Order.findOne.mockImplementation((filter) =>
      filter?.paymentStatus === 'paid'
        ? Promise.resolve(null)
        : { sort: vi.fn().mockResolvedValue(existingPending) }
    );

    const req = new Request('http://localhost/api/orders', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...makeCodPayload(), paymentMethod: 'razorpay' }),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data).toMatchObject({
      ok: true,
      reused: true,
      paymentMethod: 'razorpay',
      orderNumber: 'ATL-20261215-OLD111',
      razorpayOrderId: 'order_existing_rzp_1',
      amount: 149900,
      currency: 'INR',
    });
    expect(rzpOrdersCreate).not.toHaveBeenCalled();
    expect(Order.create).not.toHaveBeenCalled();
    expect(Order.updateMany).not.toHaveBeenCalled();
  });

  it('supersedes prior pending Razorpay order before creating a new one when cart/coupon/address changes', async () => {
    const rzpOrdersCreate = vi.fn().mockResolvedValue({ id: 'order_new_rzp_2' });
    getRazorpayClient.mockReturnValue({ orders: { create: rzpOrdersCreate } });

    const stalePending = {
      orderNumber: 'ATL-20261215-OLD111',
      email: 'shopper@example.com',
      couponCode: null,
      pricing: { total: 149900 },
      shippingAddress: { ...baseAddress, pincode: '400001' },
      items: [
        {
          productId: '65f1a0000000000000000001',
          sku: 'LIN-M-IVORY',
          quantity: 1,
        },
      ],
      razorpayOrderId: 'order_existing_rzp_1',
    };

    Order.findOne.mockImplementation((filter) =>
      filter?.paymentStatus === 'paid'
        ? Promise.resolve(null)
        : { sort: vi.fn().mockResolvedValue(stalePending) }
    );

    const req = new Request('http://localhost/api/orders', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...makeCodPayload(), paymentMethod: 'razorpay' }),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(201);
    expect(data.ok).toBe(true);
    expect(data.razorpayOrderId).toBe('order_new_rzp_2');
    expect(Order.updateMany).toHaveBeenCalledWith(
      {
        checkoutSessionId: 'sess_test_123',
        paymentMethod: 'razorpay',
        paymentStatus: 'pending',
        stockCommitted: false,
      },
      {
        $set: {
          paymentStatus: 'failed',
          fulfillmentStatus: 'Cancelled',
        },
      }
    );
    expect(rzpOrdersCreate).toHaveBeenCalledTimes(1);
    expect(Order.create).toHaveBeenCalledTimes(1);
  });

  it('supersedes leftover pending Razorpay orders when switching to COD', async () => {
    const req = new Request('http://localhost/api/orders', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(makeCodPayload()),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(201);
    expect(data.ok).toBe(true);
    expect(Order.create).toHaveBeenCalledTimes(1);
    expect(Order.updateMany).toHaveBeenCalledWith(
      {
        checkoutSessionId: 'sess_test_123',
        paymentMethod: 'razorpay',
        paymentStatus: 'pending',
        stockCommitted: false,
      },
      {
        $set: {
          paymentStatus: 'failed',
          fulfillmentStatus: 'Cancelled',
        },
      }
    );
  });

  it('returns 409 if checkoutSessionId already has a paid order', async () => {
    const rzpOrdersCreate = vi.fn();
    getRazorpayClient.mockReturnValue({ orders: { create: rzpOrdersCreate } });

    Order.findOne.mockImplementation((filter) =>
      filter?.paymentStatus === 'paid'
        ? Promise.resolve({
            _id: 'ord_paid_1',
            orderNumber: 'ATL-20261215-PAID1',
            paymentStatus: 'paid',
          })
        : { sort: vi.fn().mockResolvedValue(null) }
    );

    const req = new Request('http://localhost/api/orders', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...makeCodPayload(), paymentMethod: 'razorpay' }),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(409);
    expect(data.code).toBe('SESSION_ALREADY_PAID');
    expect(rzpOrdersCreate).not.toHaveBeenCalled();
    expect(commitOrderInventoryAndCoupon).not.toHaveBeenCalled();
    expect(Order.create).not.toHaveBeenCalled();
  });
});
