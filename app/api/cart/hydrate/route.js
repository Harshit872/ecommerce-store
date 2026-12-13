import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hydrateCart, MAX_ITEM_QTY } from '@/lib/cart';

const hydrateSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        sku: z.string().min(1),
        quantity: z.number().int().min(1).max(MAX_ITEM_QTY),
      })
    )
    .max(50),
});

export async function POST(request) {
  try {
    const body = await request.json();
    const parsed = hydrateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid cart items' },
        { status: 400 }
      );
    }

    const { items, rawItems, pricing, notices } = await hydrateCart(parsed.data.items);
    return NextResponse.json({ items, rawItems, pricing, notices }, { status: 200 });
  } catch (error) {
    console.error('POST /api/cart/hydrate error:', error);
    return NextResponse.json({ error: 'Failed to hydrate cart' }, { status: 500 });
  }
}
