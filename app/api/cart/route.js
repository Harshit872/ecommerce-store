import { NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/auth';
import dbConnect from '@/lib/db';
import Cart from '@/models/Cart';
import { hydrateCart, MAX_ITEM_QTY } from '@/lib/cart';

const cartPayloadSchema = z.object({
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

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await dbConnect();
    const cart = await Cart.findOne({ userId: session.user.id });
    const existingRaw = (cart?.items || []).map((item) => ({
      productId: item.productId.toString(),
      sku: item.sku,
      quantity: item.quantity,
    }));

    const { items, rawItems, pricing, notices } = await hydrateCart(existingRaw);

    if (cart && notices.length > 0) {
      cart.items = rawItems;
      await cart.save();
    }

    return NextResponse.json({ items, pricing, notices }, { status: 200 });
  } catch (error) {
    console.error('GET /api/cart error:', error);
    return NextResponse.json({ error: 'Failed to load cart' }, { status: 500 });
  }
}

export async function PUT(request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = cartPayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid cart payload' },
        { status: 400 }
      );
    }

    await dbConnect();
    const { items, rawItems, pricing, notices } = await hydrateCart(parsed.data.items);

    await Cart.findOneAndUpdate(
      { userId: session.user.id },
      { $set: { items: rawItems } },
      { upsert: true, new: true }
    );

    return NextResponse.json({ items, pricing, notices }, { status: 200 });
  } catch (error) {
    console.error('PUT /api/cart error:', error);
    return NextResponse.json({ error: 'Failed to update cart' }, { status: 500 });
  }
}
