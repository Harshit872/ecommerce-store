import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  acquireCheckoutLocks,
  checkoutItemSchema,
  getSessionLockState,
  releaseCheckoutLocks,
} from '@/lib/checkout';
import { checkRateLimit, extractClientIp } from '@/lib/rateLimit';

const LOCK_LIMIT = 30;
const LOCK_WINDOW_MS = 10 * 60 * 1000;

const lockRequestSchema = z.object({
  sessionId: z.string().min(1, { error: 'Checkout sessionId is required' }),
  items: z.array(checkoutItemSchema).min(1, { error: 'Cart items are required' }),
});

export async function GET(request) {
  try {
    const sessionId = request.nextUrl.searchParams.get('sessionId');
    if (!sessionId) {
      return NextResponse.json(
        { error: 'sessionId query parameter is required' },
        { status: 400 }
      );
    }
    const state = await getSessionLockState({ sessionId });
    return NextResponse.json(state, { status: 200 });
  } catch (error) {
    console.error('GET /api/checkout/lock error:', error);
    return NextResponse.json(
      { error: 'Failed to inspect checkout lock state' },
      { status: 500 }
    );
  }
}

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

    const parsed = lockRequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid lock request payload', details: parsed.error.format() },
        { status: 400 }
      );
    }

    const ip = extractClientIp(request);
    const rateLimit = await checkRateLimit({
      key: `checkout_lock:${ip}`,
      limit: LOCK_LIMIT,
      windowMs: LOCK_WINDOW_MS,
    });

    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error:
            'Too many stock reservation attempts. Please wait a few minutes before trying again.',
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

    const { sessionId, items } = parsed.data;
    const result = await acquireCheckoutLocks({ sessionId, items });

    if (!result.ok) {
      return NextResponse.json(
        {
          error:
            result.error ||
            'Some items in your bag are no longer available in the requested quantity.',
          conflicts: result.conflicts || [],
        },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        reused: result.reused,
        expiresAt: result.expiresAt,
        locks: result.locks,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('POST /api/checkout/lock error:', error);
    return NextResponse.json(
      { error: 'Failed to reserve inventory for checkout' },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  try {
    let sessionId = request.nextUrl.searchParams.get('sessionId');
    if (!sessionId) {
      const body = await request.json().catch(() => ({}));
      sessionId = body?.sessionId;
    }

    if (!sessionId) {
      return NextResponse.json(
        { error: 'sessionId is required' },
        { status: 400 }
      );
    }

    await releaseCheckoutLocks({ sessionId });
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    console.error('DELETE /api/checkout/lock error:', error);
    return NextResponse.json(
      { error: 'Failed to release checkout locks' },
      { status: 500 }
    );
  }
}
