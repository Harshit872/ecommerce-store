import crypto from 'node:crypto';
import { describe, it, expect, vi } from 'vitest';
import {
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from '@/lib/razorpay';
import {
  confirmRazorpayOrder,
  failRazorpayOrder,
} from '@/lib/orderConfirmation';

describe('Razorpay HMAC SHA256 signature verification', () => {
  it('verifies exact raw-body webhook signature and rejects whitespace-mutated JSON', () => {
    const secret = 'whsec_test_secret_123';
    const rawBody = '{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_1"}}}}';
    const signature = crypto
      .createHmac('sha256', secret)
      .update(rawBody)
      .digest('hex');

    expect(
      verifyRazorpayWebhookSignature({ rawBody, signature, secret })
    ).toBe(true);

    // Re-formatted JSON with extra space changes raw bytes and must fail
    const mutatedBody = JSON.stringify(JSON.parse(rawBody), null, 2);
    expect(
      verifyRazorpayWebhookSignature({ rawBody: mutatedBody, signature, secret })
    ).toBe(false);

    expect(
      verifyRazorpayWebhookSignature({
        rawBody,
        signature: 'bad_sig',
        secret,
      })
    ).toBe(false);
  });

  it('verifies client checkout callback signature over order_id|payment_id', () => {
    const secret = 'rzp_secret_abc';
    const sig = crypto
      .createHmac('sha256', secret)
      .update('order_123|pay_456')
      .digest('hex');

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId: 'order_123',
        razorpayPaymentId: 'pay_456',
        razorpaySignature: sig,
        secret,
      })
    ).toBe(true);

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId: 'order_123',
        razorpayPaymentId: 'pay_tampered',
        razorpaySignature: sig,
        secret,
      })
    ).toBe(false);
  });
});

describe('confirmRazorpayOrder & failRazorpayOrder', () => {
  it('deduplicates repeated x-razorpay-event-id webhook deliveries', async () => {
    const processedEvents = new Set(['evt_dup_1']);
    const OrderModel = {
      findOne: vi.fn().mockResolvedValue({
        _id: 'ord_1',
        orderNumber: 'ATL-20261213-AAAAAA',
        email: 'buyer@example.com',
        pricing: { total: 199900 },
        paymentStatus: 'paid',
        stockCommitted: true,
      }),
      findOneAndUpdate: vi.fn().mockImplementation(async (filter) => {
        const evt = filter?.webhookEventIds?.$ne;
        if (evt && processedEvents.has(evt)) return null;
        return {};
      }),
    };

    const res = await confirmRazorpayOrder({
      razorpayOrderId: 'order_rzp_1',
      razorpayPaymentId: 'pay_rzp_1',
      webhookEventId: 'evt_dup_1',
      paidAmountPaise: 199900,
      currency: 'INR',
      deps: { connectFn: vi.fn(), OrderModel },
    });

    expect(res.status).toBe('already_processed');
  });

  it('rejects amount mismatch without confirming the order', async () => {
    const findOneAndUpdate = vi.fn();
    const OrderModel = {
      findOne: vi.fn().mockResolvedValue({
        _id: 'ord_2',
        orderNumber: 'ATL-20261213-BBBBBB',
        pricing: { total: 199900 },
        paymentStatus: 'pending',
      }),
      findOneAndUpdate,
    };

    const res = await confirmRazorpayOrder({
      razorpayOrderId: 'order_rzp_2',
      razorpayPaymentId: 'pay_rzp_2',
      webhookEventId: 'evt_amt_1',
      paidAmountPaise: 100,
      currency: 'INR',
      deps: { connectFn: vi.fn(), OrderModel },
    });

    expect(res.status).toBe('amount_mismatch');
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('confirms pending -> paid atomically when inventory commit succeeds', async () => {
    const cartUpdate = vi.fn().mockResolvedValue({ modifiedCount: 1 });
    const orderUpdate = vi.fn().mockResolvedValue({
      _id: 'ord_3',
      orderNumber: 'ATL-20261213-CCCCCC',
      paymentStatus: 'paid',
    });

    const OrderModel = {
      findOne: vi.fn().mockResolvedValue({
        _id: 'ord_3',
        orderNumber: 'ATL-20261213-CCCCCC',
        userId: 'user_1',
        email: 'buyer@example.com',
        checkoutSessionId: 'sess_3',
        couponCode: 'FIRST20',
        items: [{ productId: 'p1', sku: 'SKU-1', quantity: 1 }],
        pricing: { total: 159900 },
        paymentStatus: 'pending',
        stockCommitted: false,
      }),
      findOneAndUpdate: orderUpdate,
    };

    const res = await confirmRazorpayOrder({
      razorpayOrderId: 'order_rzp_3',
      razorpayPaymentId: 'pay_rzp_3',
      webhookEventId: 'evt_ok_1',
      paidAmountPaise: 159900,
      currency: 'INR',
      deps: {
        connectFn: vi.fn(),
        OrderModel,
        CartModel: { updateOne: cartUpdate },
        InventoryLockModel: {
          find: vi.fn().mockReturnValue({
            lean: vi.fn().mockResolvedValue([{ _id: 'l1' }]),
          }),
        },
        commitFn: vi.fn().mockResolvedValue({ ok: true }),
      },
    });

    expect(res.status).toBe('confirmed');
    expect(cartUpdate).toHaveBeenCalledTimes(1);
    expect(orderUpdate).toHaveBeenCalledTimes(2);
  });

  it('triggers automatic Razorpay refund and marks refunded/Cancelled on expired unfulfillable late capture', async () => {
    const refundMock = vi.fn().mockResolvedValue({ id: 'rfnd_1' });
    const releaseMock = vi.fn().mockResolvedValue({ deletedCount: 0 });
    const orderUpdate = vi.fn().mockResolvedValue({});

    const OrderModel = {
      findOne: vi.fn().mockResolvedValue({
        _id: 'ord_4',
        orderNumber: 'ATL-20261213-DDDDDD',
        email: 'late@example.com',
        checkoutSessionId: 'sess_expired',
        items: [{ productId: 'p1', sku: 'SKU-1', quantity: 1 }],
        pricing: { total: 199900 },
        paymentStatus: 'pending',
        stockCommitted: false,
      }),
      findOneAndUpdate: orderUpdate,
    };

    const res = await confirmRazorpayOrder({
      razorpayOrderId: 'order_rzp_4',
      razorpayPaymentId: 'pay_late_4',
      webhookEventId: 'evt_late_1',
      paidAmountPaise: 199900,
      currency: 'INR',
      deps: {
        connectFn: vi.fn(),
        OrderModel,
        CartModel: { updateOne: vi.fn() },
        InventoryLockModel: {
          find: vi.fn().mockReturnValue({
            lean: vi.fn().mockResolvedValue([]),
          }),
        },
        commitFn: vi.fn().mockResolvedValue({
          ok: false,
          code: 'INSUFFICIENT_STOCK',
          error: 'Insufficient available stock for SKU SKU-1',
        }),
        releaseFn: releaseMock,
        getRazorpayFn: () => ({ payments: { refund: refundMock } }),
      },
    });

    expect(res.status).toBe('refunded_unavailable');
    expect(refundMock).toHaveBeenCalledWith(
      'pay_late_4',
      expect.objectContaining({ speed: 'normal' })
    );
    expect(orderUpdate).toHaveBeenLastCalledWith(
      { _id: 'ord_4', paymentStatus: { $ne: 'paid' } },
      {
        $set: {
          paymentStatus: 'refunded',
          fulfillmentStatus: 'Cancelled',
          razorpayPaymentId: 'pay_late_4',
        },
      },
      { new: true }
    );
    expect(releaseMock).toHaveBeenCalledWith({ sessionId: 'sess_expired' });
  });

  it('marks order failed and releases checkout locks on payment.failed', async () => {
    const releaseMock = vi.fn().mockResolvedValue({ deletedCount: 1 });
    const orderUpdate = vi.fn().mockResolvedValue({ paymentStatus: 'failed' });
    const OrderModel = {
      findOne: vi.fn().mockResolvedValue({
        _id: 'ord_5',
        orderNumber: 'ATL-20261213-EEEEEE',
        checkoutSessionId: 'sess_fail',
        paymentStatus: 'pending',
      }),
      findOneAndUpdate: orderUpdate,
    };

    const res = await failRazorpayOrder({
      razorpayOrderId: 'order_rzp_5',
      webhookEventId: 'evt_fail_1',
      deps: { connectFn: vi.fn(), OrderModel, releaseFn: releaseMock },
    });

    expect(res.status).toBe('failed');
    expect(releaseMock).toHaveBeenCalledWith({ sessionId: 'sess_fail' });
  });

  it('auto-refunds and refuses to resurrect an already-Cancelled unpaid order on late webhook capture', async () => {
    const refundMock = vi.fn().mockResolvedValue({ id: 'rfnd_cancelled_1' });
    const releaseMock = vi.fn().mockResolvedValue({ deletedCount: 0 });
    const commitMock = vi.fn();
    const orderUpdate = vi.fn().mockResolvedValue({
      _id: 'ord_cancelled_late',
      orderNumber: 'ATL-20261215-CANCEL1',
      paymentStatus: 'refunded',
      fulfillmentStatus: 'Cancelled',
    });

    const OrderModel = {
      findOne: vi.fn().mockResolvedValue({
        _id: 'ord_cancelled_late',
        orderNumber: 'ATL-20261215-CANCEL1',
        email: 'cancelled@example.com',
        checkoutSessionId: 'sess_cancelled_1',
        items: [{ productId: 'p1', sku: 'SKU-1', quantity: 1 }],
        pricing: { total: 199900 },
        paymentStatus: 'failed',
        fulfillmentStatus: 'Cancelled',
        stockCommitted: false,
      }),
      findOneAndUpdate: orderUpdate,
    };

    const res = await confirmRazorpayOrder({
      razorpayOrderId: 'order_rzp_cancelled_1',
      razorpayPaymentId: 'pay_rzp_cancelled_1',
      webhookEventId: 'evt_cancelled_late_1',
      paidAmountPaise: 199900,
      currency: 'INR',
      deps: {
        connectFn: vi.fn(),
        OrderModel,
        CartModel: { updateOne: vi.fn() },
        InventoryLockModel: { find: vi.fn() },
        commitFn: commitMock,
        releaseFn: releaseMock,
        getRazorpayFn: () => ({ payments: { refund: refundMock } }),
      },
    });

    expect(res).toEqual({
      status: 'refunded_unavailable',
      orderNumber: 'ATL-20261215-CANCEL1',
      reason: 'Order was cancelled before payment capture',
    });
    expect(commitMock).not.toHaveBeenCalled();
    expect(refundMock).toHaveBeenCalledWith('pay_rzp_cancelled_1', {
      speed: 'normal',
      notes: {
        orderNumber: 'ATL-20261215-CANCEL1',
        reason: 'Order was cancelled before payment capture',
      },
    });
    expect(orderUpdate).toHaveBeenLastCalledWith(
      { _id: 'ord_cancelled_late', paymentStatus: { $ne: 'paid' } },
      {
        $set: {
          paymentStatus: 'refunded',
          razorpayPaymentId: 'pay_rzp_cancelled_1',
        },
      },
      { new: true }
    );
    expect(releaseMock).toHaveBeenCalledWith({ sessionId: 'sess_cancelled_1' });
  });
});
