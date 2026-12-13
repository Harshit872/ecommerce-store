import mongoose from 'mongoose';
import dbConnect from '@/lib/db';
import Product from '@/models/Product';
import { attachAvailableStock, getActiveLocksMap } from '@/lib/inventory';
import { computePricingBreakdown } from '@/lib/pricing';

export const MAX_ITEM_QTY = 10;

/**
 * Pure merge helper combining existing DB items and guest items by (productId, sku),
 * clamping quantities to live availableStock and MAX_ITEM_QTY, and emitting adjustment notices.
 */
export function mergeCartItems(existingItems = [], guestItems = [], variantLookup = new Map()) {
  const combined = new Map();
  const order = [];

  for (const item of [...existingItems, ...guestItems]) {
    const productId = item?.productId?.toString?.() || String(item?.productId || '');
    const sku = String(item?.sku || '').trim();
    const qty = Number(item?.quantity || 0);
    if (!productId || !sku || qty <= 0) continue;

    const key = `${productId}:${sku}`;
    if (!combined.has(key)) {
      order.push(key);
      combined.set(key, { productId, sku, requestedQty: 0 });
    }
    combined.get(key).requestedQty += qty;
  }

  const mergedRawItems = [];
  const hydratedItems = [];
  const notices = [];

  for (const key of order) {
    const entry = combined.get(key);
    const variant = variantLookup.get(key);

    if (!variant) {
      notices.push(`An item (${entry.sku}) is no longer available and was removed from your bag.`);
      continue;
    }

    if (variant.availableStock <= 0) {
      notices.push(
        `${variant.name} (${variant.color}, ${variant.size}) is currently out of stock and was removed from your bag.`
      );
      continue;
    }

    const maxAllowed = Math.min(MAX_ITEM_QTY, variant.availableStock);
    const finalQty = Math.min(entry.requestedQty, maxAllowed);

    if (entry.requestedQty > finalQty) {
      notices.push(
        `Adjusted ${variant.name} (${variant.color}, ${variant.size}) quantity from ${entry.requestedQty} to ${finalQty} based on available stock.`
      );
    }

    mergedRawItems.push({
      productId: entry.productId,
      sku: entry.sku,
      quantity: finalQty,
    });

    hydratedItems.push({
      productId: entry.productId,
      sku: entry.sku,
      quantity: finalQty,
      name: variant.name,
      slug: variant.slug,
      image: variant.image,
      size: variant.size,
      color: variant.color,
      colorHex: variant.colorHex,
      unitPrice: variant.unitPrice,
      availableStock: variant.availableStock,
    });
  }

  return { mergedRawItems, hydratedItems, notices };
}

/**
 * Load live variant metadata and stock lookup map for a list of raw cart items.
 */
export async function loadVariantLookup(rawItems = []) {
  const validIds = Array.from(
    new Set(
      rawItems
        .map((i) => i?.productId?.toString?.() || String(i?.productId || ''))
        .filter((id) => mongoose.Types.ObjectId.isValid(id))
    )
  );

  if (validIds.length === 0) {
    return new Map();
  }

  await dbConnect();
  const products = await Product.find({
    _id: { $in: validIds },
    isActive: true,
  });

  const locksMap = await getActiveLocksMap(products.map((p) => p._id));
  const variantLookup = new Map();

  for (const product of products) {
    const withStock = attachAvailableStock(product, locksMap);
    const productId = withStock._id.toString();

    for (const variant of withStock.variants || []) {
      variantLookup.set(`${productId}:${variant.sku}`, {
        productId,
        name: withStock.name,
        slug: withStock.slug,
        image: withStock.images?.[0] || '',
        sku: variant.sku,
        size: variant.size,
        color: variant.color,
        colorHex: variant.colorHex || '#0f172a',
        unitPrice: variant.price,
        availableStock: variant.availableStock,
      });
    }
  }

  return variantLookup;
}

/**
 * Hydrate raw cart items against live MongoDB product prices and stock.
 */
export async function hydrateCart(rawItems = []) {
  const variantLookup = await loadVariantLookup(rawItems);
  const { mergedRawItems, hydratedItems, notices } = mergeCartItems(
    rawItems,
    [],
    variantLookup
  );
  const pricing = computePricingBreakdown({ lineItems: hydratedItems });

  return {
    items: hydratedItems,
    rawItems: mergedRawItems,
    pricing,
    notices,
  };
}
