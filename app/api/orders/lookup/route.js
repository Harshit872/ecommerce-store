import { NextResponse } from 'next/server';
import { z } from 'zod';
import dbConnect from '@/lib/db';
import Order from '@/models/Order';
import { signReceiptToken } from '@/lib/checkout';
import { checkRateLimit, extractClientIp } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

const LOOKUP_LIMIT = 10;
const LOOKUP_WINDOW_MS = 15 * 60 * 1000;
const GENERIC_NOT_FOUND_ERROR =
  'No matching order found for that order number and email.';

const lookupSchema = z.object({
  orderNumber: z
    .string({ error: 'Order number is required' })
    .trim()
    .min(1, { error: 'Order number is required' }),
  email: z.email({ error: 'Please enter a valid email address' }),
});

export async function POST(request) {
  try {
    let rawBody;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON request body' },
        { status: 400 }
      );
    }

    const sanitizedBody =
      rawBody && typeof rawBody === 'object'
        ? {
            ...rawBody,
            email:
              typeof rawBody.email === 'string'
                ? rawBody.email.trim()
                : rawBody.email,
          }
        : rawBody;

    const parsed = lookupSchema.safeParse(sanitizedBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues?.[0]?.message;
      return NextResponse.json(
        {
          error: firstIssue || 'Please enter a valid order number and email.',
        },
        { status: 400 }
      );
    }

    const ip = extractClientIp(request);
    const rateLimit = await checkRateLimit({
      key: `order_lookup:${ip}`,
      limit: LOOKUP_LIMIT,
      windowMs: LOOKUP_WINDOW_MS,
    });

    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error:
            'Too many lookup attempts. Please wait a few minutes before trying again.',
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

    const orderNumber = parsed.data.orderNumber.trim().toUpperCase();
    const normalizedEmail = parsed.data.email.trim().toLowerCase();

    await dbConnect();
    const order = await Order.findOne({
      orderNumber,
      email: normalizedEmail,
    }).lean();

    if (!order) {
      return NextResponse.json(
        { error: GENERIC_NOT_FOUND_ERROR },
        { status: 404 }
      );
    }

    const token = signReceiptToken(order.orderNumber, order.email);

    return NextResponse.json(
      {
        ok: true,
        orderNumber: order.orderNumber,
        token,
        redirectUrl: `/orders/${encodeURIComponent(
          order.orderNumber
        )}?token=${encodeURIComponent(token)}`,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('POST /api/orders/lookup error:', error);
    return NextResponse.json(
      { error: 'Unable to look up order right now. Please try again.' },
      { status: 500 }
    );
  }
}
