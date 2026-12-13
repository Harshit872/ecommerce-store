import { NextResponse } from 'next/server';
import { z } from 'zod';
import { signReceiptToken } from '@/lib/checkout';
import { verifyRazorpayPaymentSignature } from '@/lib/razorpay';
import {
  confirmRazorpayOrder,
  failRazorpayOrder,
} from '@/lib/orderConfirmation';

const verifySchema = z.object({
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});

export async function POST(request) {
  try {
    const body = await request.json();
    const parsed = verifySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid payment verification payload' },
        { status: 400 }
      );
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } =
      parsed.data;

    const validSignature = verifyRazorpayPaymentSignature({
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
    });

    if (!validSignature) {
      await failRazorpayOrder({ razorpayOrderId: razorpay_order_id });
      return NextResponse.json(
        { error: 'Payment signature verification failed' },
        { status: 400 }
      );
    }

    const result = await confirmRazorpayOrder({
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
    });

    if (result.status === 'confirmed' || result.status === 'already_paid') {
      const receiptToken = signReceiptToken(result.orderNumber, result.email);
      return NextResponse.json(
        {
          ok: true,
          status: result.status,
          orderNumber: result.orderNumber,
          receiptToken,
        },
        { status: 200 }
      );
    }

    if (result.status === 'refunded_unavailable') {
      return NextResponse.json(
        {
          error:
            'Your hold expired before payment completed and your payment has been automatically refunded.',
          code: 'REFUNDED_UNAVAILABLE',
          orderNumber: result.orderNumber,
        },
        { status: 409 }
      );
    }

    if (result.status === 'order_not_found') {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    return NextResponse.json(
      { error: 'Unable to verify payment for this order' },
      { status: 400 }
    );
  } catch (error) {
    console.error('POST /api/orders/verify-razorpay error:', error);
    return NextResponse.json(
      { error: 'Failed to verify Razorpay payment' },
      { status: 500 }
    );
  }
}
