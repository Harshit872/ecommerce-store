import dbConnect from '@/lib/db';
import Order from '@/models/Order';
import Cart from '@/models/Cart';
import InventoryLock from '@/models/InventoryLock';
import {
  commitOrderInventoryAndCoupon,
  releaseCheckoutLocks,
} from '@/lib/checkout';
import { getRazorpayClient } from '@/lib/razorpay';

/**
 * Shared atomic idempotent Razorpay payment confirmation helper used by both
 * /api/orders/verify-razorpay and /api/webhooks/razorpay.
 */
export async function confirmRazorpayOrder({
  razorpayOrderId,
  razorpayPaymentId,
  webhookEventId = null,
  paidAmountPaise = null,
  currency = 'INR',
  now = new Date(),
  deps = {},
}) {
  const {
    connectFn = dbConnect,
    OrderModel = Order,
    CartModel = Cart,
    InventoryLockModel = InventoryLock,
    commitFn = commitOrderInventoryAndCoupon,
    releaseFn = releaseCheckoutLocks,
    getRazorpayFn = getRazorpayClient,
  } = deps;

  if (!razorpayOrderId || !razorpayPaymentId) {
    return { status: 'invalid_payload' };
  }

  await connectFn();

  const order = await OrderModel.findOne({ razorpayOrderId });
  if (!order) {
    return { status: 'order_not_found' };
  }

  if (
    paidAmountPaise !== null &&
    paidAmountPaise !== undefined &&
    (Number(paidAmountPaise) !== Number(order.pricing?.total) ||
      String(currency || 'INR').toUpperCase() !== 'INR')
  ) {
    return { status: 'amount_mismatch', orderNumber: order.orderNumber };
  }

  if (webhookEventId) {
    const claimedEvent = await OrderModel.findOneAndUpdate(
      { _id: order._id, webhookEventIds: { $ne: webhookEventId } },
      { $addToSet: { webhookEventIds: webhookEventId } },
      { new: true }
    );
    if (!claimedEvent) {
      return { status: 'already_processed', orderNumber: order.orderNumber };
    }
  }

  if (order.paymentStatus === 'paid' && order.stockCommitted) {
    return {
      status: 'already_paid',
      orderNumber: order.orderNumber,
      email: order.email,
    };
  }

  if (order.paymentStatus === 'refunded') {
    return {
      status: 'already_refunded',
      orderNumber: order.orderNumber,
    };
  }

  if (order.fulfillmentStatus === 'Cancelled' && order.paymentStatus !== 'paid') {
    const cancelReason = 'Order was cancelled before payment capture';
    try {
      const rzp = getRazorpayFn();
      await rzp.payments.refund(razorpayPaymentId, {
        speed: 'normal',
        notes: {
          orderNumber: order.orderNumber,
          reason: cancelReason,
        },
      });
    } catch (refundErr) {
      console.error(
        `Auto-refund error for cancelled order ${order.orderNumber}:`,
        refundErr
      );
    }

    await OrderModel.findOneAndUpdate(
      { _id: order._id, paymentStatus: { $ne: 'paid' } },
      {
        $set: {
          paymentStatus: 'refunded',
          razorpayPaymentId,
        },
      },
      { new: true }
    );

    if (order.checkoutSessionId) {
      await releaseFn({ sessionId: order.checkoutSessionId });
    }

    return {
      status: 'refunded_unavailable',
      orderNumber: order.orderNumber,
      reason: cancelReason,
    };
  }

  let hasActiveLock = false;
  if (order.checkoutSessionId) {
    const activeLocks = await InventoryLockModel.find({
      sessionId: order.checkoutSessionId,
      expiresAt: { $gt: now },
    }).lean();
    hasActiveLock = activeLocks.length > 0;
  }

  const commitItems = (order.items || []).map((item) => ({
    productId: item.productId?.toString?.() || String(item.productId),
    sku: item.sku,
    quantity: item.quantity,
  }));

  const commitResult = await commitFn({
    items: commitItems,
    sessionId: order.checkoutSessionId || null,
    couponCode: order.couponCode || null,
    skipLockCheck: !hasActiveLock,
    now,
  });

  if (commitResult.ok) {
    const updatedOrder = await OrderModel.findOneAndUpdate(
      { _id: order._id, paymentStatus: { $ne: 'paid' } },
      {
        $set: {
          paymentStatus: 'paid',
          fulfillmentStatus: 'Placed',
          razorpayPaymentId,
          stockCommitted: true,
          couponRedeemed: Boolean(order.couponCode),
        },
      },
      { new: true }
    );

    if (!updatedOrder) {
      return {
        status: 'already_paid',
        orderNumber: order.orderNumber,
        email: order.email,
      };
    }

    if (order.userId) {
      await CartModel.updateOne(
        { userId: order.userId },
        { $set: { items: [] } }
      );
    }

    return {
      status: 'confirmed',
      orderNumber: order.orderNumber,
      email: order.email,
    };
  }

  // Late capture on expired & unfulfillable hold -> automatic Razorpay refund
  try {
    const rzp = getRazorpayFn();
    await rzp.payments.refund(razorpayPaymentId, {
      speed: 'normal',
      notes: {
        orderNumber: order.orderNumber,
        reason:
          commitResult.error ||
          'Inventory hold expired and variant stock unavailable',
      },
    });
  } catch (refundErr) {
    console.error(
      `Auto-refund error for order ${order.orderNumber}:`,
      refundErr
    );
  }

  await OrderModel.findOneAndUpdate(
    { _id: order._id, paymentStatus: { $ne: 'paid' } },
    {
      $set: {
        paymentStatus: 'refunded',
        fulfillmentStatus: 'Cancelled',
        razorpayPaymentId,
      },
    },
    { new: true }
  );

  if (order.checkoutSessionId) {
    await releaseFn({ sessionId: order.checkoutSessionId });
  }

  return {
    status: 'refunded_unavailable',
    orderNumber: order.orderNumber,
    reason: commitResult.error,
  };
}

/**
 * Mark a pending Razorpay order as failed and release its checkout InventoryLock.
 */
export async function failRazorpayOrder({
  razorpayOrderId,
  webhookEventId = null,
  deps = {},
}) {
  const {
    connectFn = dbConnect,
    OrderModel = Order,
    releaseFn = releaseCheckoutLocks,
  } = deps;

  if (!razorpayOrderId) return { status: 'invalid_payload' };

  await connectFn();

  const order = await OrderModel.findOne({ razorpayOrderId });
  if (!order) {
    return { status: 'order_not_found' };
  }

  if (webhookEventId) {
    const claimedEvent = await OrderModel.findOneAndUpdate(
      { _id: order._id, webhookEventIds: { $ne: webhookEventId } },
      { $addToSet: { webhookEventIds: webhookEventId } },
      { new: true }
    );
    if (!claimedEvent) {
      return { status: 'already_processed', orderNumber: order.orderNumber };
    }
  }

  await OrderModel.findOneAndUpdate(
    { _id: order._id, paymentStatus: 'pending' },
    { $set: { paymentStatus: 'failed' } },
    { new: true }
  );

  if (order.checkoutSessionId) {
    await releaseFn({ sessionId: order.checkoutSessionId });
  }

  return { status: 'failed', orderNumber: order.orderNumber };
}
