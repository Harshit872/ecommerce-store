import { NextResponse } from 'next/server';
import { releaseCheckoutLocks } from '@/lib/checkout';

export async function POST(request) {
  try {
    const text = await request.text();
    let sessionId = null;

    if (text) {
      try {
        const parsed = JSON.parse(text);
        sessionId = parsed?.sessionId || null;
      } catch {
        sessionId = null;
      }
    }

    if (!sessionId) {
      sessionId = request.nextUrl.searchParams.get('sessionId');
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
    console.error('POST /api/checkout/release error:', error);
    return NextResponse.json(
      { error: 'Failed to release checkout locks' },
      { status: 500 }
    );
  }
}
