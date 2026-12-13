import { NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/auth';
import dbConnect from '@/lib/db';
import Cart from '@/models/Cart';
import { loadVariantLookup, MAX_ITEM_QTY, mergeCartItems } from '@/lib/cart';
import { computePricingBreakdown } from '@/lib/pricing';

const mergeSchema = z.object({
  guestItems: z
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
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = mergeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid merge payload' },
        { status: 400 }
      );
    }

    await dbConnect();
    const existingCart = await Cart.findOne({ userId: session.user.id });
    const existingItems = (existingCart?.items || []).map((item) => ({
      productId: item.productId.toString(),
      sku: item.sku,
      quantity: item.quantity,
    }));

    const guestItems = parsed.data.guestItems;
    const variantLookup = await loadVariantLookup([...existingItems, ...guestItems]);
    const { mergedRawItems, hydratedItems, notices } = mergeCartItems(
      existingItems,
      guestItems,
      variantLookup
    );

    await Cart.findOneAndUpdate(
      { userId: session.user.id },
      { $set: { items: mergedRawItems } },
      { upsert: true, new: true }
    );

    const pricing = computePricingBreakdown({ lineItems: hydratedItems });

    return NextResponse.json(
      { items: hydratedItems, pricing, notices },
      { status: 200 }
    );
  } catch (error) {
    console.error('POST /api/cart/merge error:', error);
    return NextResponse.json({ error: 'Failed to merge cart' }, { status: 500 });
  }
}
