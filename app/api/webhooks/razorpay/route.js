import { NextResponse } from 'next/server';
import { verifyRazorpayWebhookSignature } from '@/lib/razorpay';
import {
  confirmRazorpayOrder,
  failRazorpayOrder,
} from '@/lib/orderConfirmation';

export async function POST(request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get('x-razorpay-signature');
    const eventId = request.headers.get('x-razorpay-event-id');

    const isValid = verifyRazorpayWebhookSignature({ rawBody, signature });
    if (!isValid) {
      return NextResponse.json(
        { error: 'Invalid webhook signature' },
        { status: 400 }
      );
    }

    const event = JSON.parse(rawBody);
    const eventName = event?.event;
    const paymentEntity = event?.payload?.payment?.entity;

    if (eventName === 'payment.captured' || eventName === 'order.paid') {
      const result = await confirmRazorpayOrder({
        razorpayOrderId: paymentEntity?.order_id,
        razorpayPaymentId: paymentEntity?.id,
        webhookEventId: eventId || null,
        paidAmountPaise: paymentEntity?.amount,
        currency: paymentEntity?.currency || 'INR',
      });

      if (result.status === 'amount_mismatch') {
        return NextResponse.json(
          { error: 'Payment amount or currency mismatch' },
          { status: 400 }
        );
      }

      return NextResponse.json({ status: result.status }, { status: 200 });
    }

    if (eventName === 'payment.failed') {
      const result = await failRazorpayOrder({
        razorpayOrderId: paymentEntity?.order_id,
        webhookEventId: eventId || null,
      });
      return NextResponse.json({ status: result.status }, { status: 200 });
    }

    return NextResponse.json({ status: 'ignored' }, { status: 200 });
  } catch (error) {
    console.error('POST /api/webhooks/razorpay error:', error);
    return NextResponse.json(
      { error: 'Webhook processing failed' },
      { status: 500 }
    );
  }
}
