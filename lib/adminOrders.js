import { dbConnect } from '@/lib/db';
import Order from '@/models/Order';
import Product from '@/models/Product';
import { getRazorpayClient } from '@/lib/razorpay';

export const FULFILLMENT_STEPS = ['Placed', 'Packed', 'Shipped', 'Delivered'];

export const ALLOWED_NEXT_STATUS = {
  Placed: 'Packed',
  Packed: 'Shipped',
  Shipped: 'Delivered',
};

/**
 * Advance an order strictly one step forward along Placed -> Packed -> Shipped -> Delivered.
 * Automatically marks pending COD orders as paid when advancing to Delivered.
 */
export async function advanceOrderStatus({ orderId, targetStatus, deps = {} }) {
  const { connectFn = dbConnect, OrderModel = Order } = deps;

  await connectFn();

  const order = await OrderModel.findById(orderId).lean();
  if (!order) {
    return { ok: false, statusCode: 404, error: 'Order not found' };
  }

  if (ALLOWED_NEXT_STATUS[order.fulfillmentStatus] !== targetStatus) {
    return {
      ok: false,
      statusCode: 400,
      error: `Invalid fulfillment transition from ${order.fulfillmentStatus} to ${targetStatus}`,
    };
  }

  const updateSet = { fulfillmentStatus: targetStatus };
  if (
    targetStatus === 'Delivered' &&
    order.paymentMethod === 'cod' &&
    order.paymentStatus === 'pending'
  ) {
    updateSet.paymentStatus = 'paid';
  }

  const updated = await OrderModel.findOneAndUpdate(
    { _id: orderId, fulfillmentStatus: order.fulfillmentStatus },
    { $set: updateSet },
    { new: true }
  ).lean();

  if (!updated) {
    return {
      ok: false,
      statusCode: 409,
      error: 'Order status changed concurrently; please refresh',
    };
  }

  return { ok: true, statusCode: 200, order: updated };
}

/**
 * Cancel an unshipped (Placed or Packed) order atomically so concurrent requests
 * can never restore variant stock twice, and refund paid Razorpay orders.
 */
export async function cancelAdminOrder({ orderId, reason = '', deps = {} }) {
  const {
    connectFn = dbConnect,
    OrderModel = Order,
    ProductModel = Product,
    getRazorpayFn = getRazorpayClient,
  } = deps;

  await connectFn();

  const order = await OrderModel.findById(orderId).lean();
  if (!order) {
    return { ok: false, statusCode: 404, error: 'Order not found' };
  }

  if (!['Placed', 'Packed'].includes(order.fulfillmentStatus)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Only Placed or Packed orders can be cancelled',
    };
  }

  const claimed = await OrderModel.findOneAndUpdate(
    { _id: orderId, fulfillmentStatus: { $in: ['Placed', 'Packed'] } },
    { $set: { fulfillmentStatus: 'Cancelled' } },
    { new: true }
  ).lean();

  if (!claimed) {
    return {
      ok: false,
      statusCode: 409,
      error: 'Order was already cancelled or shipped',
    };
  }

  if (claimed.stockCommitted) {
    for (const item of claimed.items || []) {
      await ProductModel.updateOne(
        { _id: item.productId, 'variants.sku': item.sku },
        { $inc: { 'variants.$[elem].stock': item.quantity } },
        { arrayFilters: [{ 'elem.sku': item.sku }] }
      );
    }
  }

  let finalOrder = claimed;
  let refundWarning = null;

  if (
    claimed.paymentMethod === 'razorpay' &&
    claimed.paymentStatus === 'paid' &&
    claimed.razorpayPaymentId
  ) {
    try {
      const rzp = getRazorpayFn();
      await rzp.payments.refund(claimed.razorpayPaymentId, {
        speed: 'normal',
        notes: {
          orderNumber: claimed.orderNumber,
          reason: reason || 'Admin cancelled order',
        },
      });

      const refundedOrder = await OrderModel.findByIdAndUpdate(
        claimed._id,
        { $set: { paymentStatus: 'refunded' } },
        { new: true }
      ).lean();

      finalOrder = refundedOrder || {
        ...claimed,
        paymentStatus: 'refunded',
      };
    } catch (refundErr) {
      console.error(
        `Razorpay refund failed while cancelling order ${claimed.orderNumber}:`,
        refundErr
      );
      refundWarning =
        refundErr?.message ||
        'Order cancelled and stock restored, but Razorpay refund failed. Please issue the refund manually.';
    }
  }

  return {
    ok: true,
    statusCode: 200,
    order: finalOrder,
    ...(refundWarning ? { refundWarning } : {}),
  };
}
