import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  acquireCheckoutLocks,
  checkoutItemSchema,
  getSessionLockState,
  releaseCheckoutLocks,
} from '@/lib/checkout';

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
    const body = await request.json();
    const parsed = lockRequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid lock request payload', details: parsed.error.format() },
        { status: 400 }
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
