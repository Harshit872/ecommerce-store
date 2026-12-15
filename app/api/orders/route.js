import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import dbConnect from '@/lib/db';
import Order from '@/models/Order';
import Cart from '@/models/Cart';
import { calculateOrderQuote } from '@/lib/pricing';
import {
  checkoutOrderSchema,
  commitOrderInventoryAndCoupon,
  generateOrderNumber,
  getSessionLockState,
  isSamePendingRazorpayOrder,
  signReceiptToken,
} from '@/lib/checkout';
import { getRazorpayClient } from '@/lib/razorpay';
import { checkRateLimit, extractClientIp } from '@/lib/rateLimit';

const COD_LIMIT = 10;
const COD_WINDOW_MS = 15 * 60 * 1000;
const RAZORPAY_LIMIT = 15;
const RAZORPAY_WINDOW_MS = 15 * 60 * 1000;

export async function POST(request) {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON request body' },
        { status: 400 }
      );
    }

    const parsed = checkoutOrderSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Please review your contact and shipping details.',
          details: parsed.error.format(),
        },
        { status: 400 }
      );
    }

    const { sessionId, items, couponCode, paymentMethod, shippingAddress } =
      parsed.data;
    const email = parsed.data.email.trim().toLowerCase();

    const ip = extractClientIp(request);
    const isCod = paymentMethod === 'cod';
    const rateLimit = await checkRateLimit({
      key: isCod ? `order_cod:${ip}` : `order_razorpay:${ip}`,
      limit: isCod ? COD_LIMIT : RAZORPAY_LIMIT,
      windowMs: isCod ? COD_WINDOW_MS : RAZORPAY_WINDOW_MS,
    });

    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error: isCod
            ? 'Too many COD order attempts. Please wait before trying again.'
            : 'Too many online payment attempts. Please wait before trying again.',
          retryAfterSeconds: rateLimit.retryAfterSeconds,
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(rateLimit.retryAfterSeconds),
          },
        }
      );
    }

    await dbConnect();

    const quote = await calculateOrderQuote({
      items,
      couponCode: couponCode ? couponCode.trim() : undefined,
    });

    if (couponCode && couponCode.trim() && !quote.pricing.couponValid) {
      return NextResponse.json(
        { error: quote.pricing.couponReason || 'Coupon is invalid or expired.' },
        { status: 400 }
      );
    }

    const lockState = await getSessionLockState({ sessionId, items });
    if (!lockState.active) {
      return NextResponse.json(
        {
          error:
            'Your 10-minute stock reservation has expired. Please re-reserve your items.',
          code: 'LOCK_EXPIRED',
        },
        { status: 409 }
      );
    }

    const paidOrder = await Order.findOne({
      checkoutSessionId: sessionId,
      paymentStatus: 'paid',
    });
    if (paidOrder) {
      return NextResponse.json(
        {
          error: 'An order for this checkout session has already been paid.',
          code: 'SESSION_ALREADY_PAID',
        },
        { status: 409 }
      );
    }

    const session = await auth();
    const userId = session?.user?.id || null;
    const orderNumber = generateOrderNumber();
    const receiptToken = signReceiptToken(orderNumber, email);
    const appliedCouponCode = quote.pricing.couponValid
      ? quote.coupon?.code || null
      : null;

    const orderItems = quote.items.map((item) => ({
      productId: item.productId,
      sku: item.sku,
      name: item.name,
      size: item.size,
      color: item.color,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    }));

    const pricingSnapshot = {
      subtotal: quote.pricing.subtotal,
      discount: quote.pricing.discount,
      gst: quote.pricing.gst,
      shipping: quote.pricing.shipping,
      total: quote.pricing.total,
    };

    if (paymentMethod === 'cod') {
      const commitResult = await commitOrderInventoryAndCoupon({
        items: quote.items,
        sessionId,
        couponCode: appliedCouponCode,
      });

      if (!commitResult.ok) {
        return NextResponse.json(
          {
            error:
              commitResult.error ||
              'Unable to complete order with current stock.',
            code: commitResult.code || 'COMMIT_FAILED',
          },
          { status: 409 }
        );
      }

      await Order.create({
        orderNumber,
        userId,
        email,
        items: orderItems,
        pricing: pricingSnapshot,
        couponCode: appliedCouponCode,
        shippingAddress,
        paymentMethod: 'cod',
        paymentStatus: 'pending',
        fulfillmentStatus: 'Placed',
        checkoutSessionId: sessionId,
        stockCommitted: true,
        couponRedeemed: Boolean(appliedCouponCode),
      });

      await Order.updateMany(
        {
          checkoutSessionId: sessionId,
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

      if (userId) {
        await Cart.updateOne({ userId }, { $set: { items: [] } });
      }

      return NextResponse.json(
        {
          ok: true,
          paymentMethod: 'cod',
          orderNumber,
          receiptToken,
        },
        { status: 201 }
      );
    }

    // Razorpay online checkout initiation (integer paise from server quote)
    const existingPending = await Order.findOne({
      checkoutSessionId: sessionId,
      paymentMethod: 'razorpay',
      paymentStatus: 'pending',
      fulfillmentStatus: { $ne: 'Cancelled' },
    }).sort({ createdAt: -1 });

    const candidateSnapshot = {
      email,
      couponCode: appliedCouponCode,
      pricing: pricingSnapshot,
      items: orderItems,
      shippingAddress,
    };

    if (
      existingPending &&
      existingPending.razorpayOrderId &&
      isSamePendingRazorpayOrder(existingPending, candidateSnapshot)
    ) {
      return NextResponse.json(
        {
          ok: true,
          reused: true,
          paymentMethod: 'razorpay',
          orderNumber: existingPending.orderNumber,
          receiptToken: signReceiptToken(
            existingPending.orderNumber,
            existingPending.email
          ),
          razorpayOrderId: existingPending.razorpayOrderId,
          amount: existingPending.pricing.total,
          currency: 'INR',
          keyId:
            process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ||
            process.env.RAZORPAY_KEY_ID ||
            '',
        },
        { status: 200 }
      );
    }

    await Order.updateMany(
      {
        checkoutSessionId: sessionId,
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

    const rzp = getRazorpayClient();
    const rzpOrder = await rzp.orders.create({
      amount: pricingSnapshot.total,
      currency: 'INR',
      receipt: orderNumber,
    });

    await Order.create({
      orderNumber,
      userId,
      email,
      items: orderItems,
      pricing: pricingSnapshot,
      couponCode: appliedCouponCode,
      shippingAddress,
      paymentMethod: 'razorpay',
      paymentStatus: 'pending',
      fulfillmentStatus: 'Placed',
      razorpayOrderId: rzpOrder.id,
      checkoutSessionId: sessionId,
      stockCommitted: false,
      couponRedeemed: false,
    });

    return NextResponse.json(
      {
        ok: true,
        paymentMethod: 'razorpay',
        orderNumber,
        receiptToken,
        razorpayOrderId: rzpOrder.id,
        amount: pricingSnapshot.total,
        currency: 'INR',
        keyId:
          process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ||
          process.env.RAZORPAY_KEY_ID ||
          '',
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('POST /api/orders error:', error);
    const status = error?.statusCode || 500;
    return NextResponse.json(
      { error: error?.message || 'Failed to initiate order' },
      { status }
    );
  }
}
