import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import dbConnect from '@/lib/db';
import Product from '@/models/Product';
import InventoryLock from '@/models/InventoryLock';
import Coupon from '@/models/Coupon';
import { cleanupExpiredLocks, getActiveLocksMap } from '@/lib/inventory';
import {
  INDIAN_STATES,
  normalizeIndianPhone,
  checkoutAddressSchema,
} from '@/lib/checkoutValidation';

export { INDIAN_STATES, normalizeIndianPhone, checkoutAddressSchema };

export const CHECKOUT_LOCK_DURATION_MS = 10 * 60 * 1000;

export const checkoutItemSchema = z.object({
  productId: z.string().min(1),
  sku: z.string().min(1),
  quantity: z.number().int().min(1).max(10),
});

export const checkoutOrderSchema = checkoutAddressSchema.extend({
  sessionId: z.string().min(1, { error: 'Checkout session ID is required' }),
  items: z.array(checkoutItemSchema).min(1, { error: 'Your bag is empty' }),
  couponCode: z.string().trim().optional().nullable(),
  paymentMethod: z.enum(['razorpay', 'cod']),
});

function getReceiptSecret() {
  return process.env.NEXTAUTH_SECRET || 'dev-receipt-fallback-secret';
}

/**
 * Pure _id-ordered lock serialization helper.
 * Breaks ties deterministically across concurrent lock inserts on standalone MongoDB.
 */
export function evaluateLockCapacity({
  physicalStock,
  orderedActiveLocks,
  targetLockId,
  targetQty,
}) {
  const targetStr = String(targetLockId);
  let sumBefore = 0;
  let found = false;

  for (const lock of orderedActiveLocks) {
    const lockIdStr = String(lock._id);
    if (lockIdStr === targetStr) {
      found = true;
      break;
    }
    sumBefore += Number(lock.quantity || 0);
  }

  const cumulative = found ? sumBefore + targetQty : sumBefore + targetQty;
  const availableExcludingTarget = Math.max(0, physicalStock - sumBefore);

  return {
    ok: found && cumulative <= physicalStock,
    cumulative,
    availableExcludingTarget,
  };
}

function normalizeRequestedItems(items = []) {
  const map = new Map();
  for (const item of items) {
    const productId = String(item?.productId || '').trim();
    const sku = String(item?.sku || '').trim();
    const quantity = Number(item?.quantity || 0);
    if (!productId || !sku || quantity <= 0) continue;
    const key = `${productId}:${sku}`;
    const prev = map.get(key);
    if (prev) {
      prev.quantity += quantity;
    } else {
      map.set(key, { productId, sku, quantity });
    }
  }
  return Array.from(map.values());
}

function locksMatchItems(locks, normalizedItems) {
  if (!locks || locks.length !== normalizedItems.length) return false;
  const lockMap = new Map(
    locks.map((l) => [`${String(l.productId)}:${l.sku}`, Number(l.quantity)])
  );
  return normalizedItems.every(
    (item) => lockMap.get(`${item.productId}:${item.sku}`) === item.quantity
  );
}

const ADDRESS_FIELDS = ['name', 'phone', 'line1', 'city', 'state', 'pincode'];

/**
 * Pure structural comparator for reusing an existing pending Razorpay Order
 * when the shopper retries checkout within the same checkoutSessionId.
 */
export function isSamePendingRazorpayOrder(existingOrder, candidate) {
  if (!existingOrder || !candidate) return false;

  const existingEmail = String(existingOrder.email || '').trim().toLowerCase();
  const candidateEmail = String(candidate.email || '').trim().toLowerCase();
  if (!existingEmail || existingEmail !== candidateEmail) return false;

  const existingCoupon = existingOrder.couponCode || null;
  const candidateCoupon = candidate.couponCode || null;
  if (existingCoupon !== candidateCoupon) return false;

  const existingTotal = Number(existingOrder.pricing?.total);
  const candidateTotal = Number(candidate.pricing?.total);
  if (!Number.isFinite(existingTotal) || existingTotal !== candidateTotal) {
    return false;
  }

  const existingAddress = existingOrder.shippingAddress || {};
  const candidateAddress = candidate.shippingAddress || {};
  for (const field of ADDRESS_FIELDS) {
    const a = String(existingAddress[field] || '').trim();
    const b = String(candidateAddress[field] || '').trim();
    if (a !== b) return false;
  }

  const existingItems = normalizeRequestedItems(existingOrder.items || []);
  const candidateItems = normalizeRequestedItems(candidate.items || []);
  if (existingItems.length === 0 || existingItems.length !== candidateItems.length) {
    return false;
  }

  const existingItemMap = new Map(
    existingItems.map((item) => [`${item.productId}:${item.sku}`, item.quantity])
  );
  return candidateItems.every(
    (item) => existingItemMap.get(`${item.productId}:${item.sku}`) === item.quantity
  );
}

/**
 * Atomically acquire (or reuse for the same sessionId) 10-minute InventoryLock holds.
 */
export async function acquireCheckoutLocks({
  sessionId,
  items,
  now = new Date(),
}) {
  await dbConnect();
  await cleanupExpiredLocks(now);

  const normalized = normalizeRequestedItems(items);
  if (!sessionId || normalized.length === 0) {
    return {
      ok: false,
      conflicts: [],
      error: 'Valid checkout session and items are required',
    };
  }

  const existingLocks = await InventoryLock.find({
    sessionId,
    expiresAt: { $gt: now },
  }).lean();

  if (locksMatchItems(existingLocks, normalized)) {
    return {
      ok: true,
      reused: true,
      expiresAt: existingLocks[0].expiresAt,
      locks: existingLocks,
    };
  }

  // Clear previous stale/changed locks for this session before acquiring fresh ones
  await InventoryLock.deleteMany({ sessionId });

  const validProductIds = normalized
    .map((i) => i.productId)
    .filter((id) => mongoose.Types.ObjectId.isValid(id));

  const products = await Product.find({
    _id: { $in: validProductIds },
    isActive: true,
  }).lean();

  const productMap = new Map(products.map((p) => [p._id.toString(), p]));
  const otherLocksMap = await getActiveLocksMap(
    products.map((p) => p._id),
    now
  );

  const conflicts = [];
  const itemMeta = [];

  for (const item of normalized) {
    const product = productMap.get(item.productId);
    const variant = product?.variants?.find((v) => v.sku === item.sku);

    if (!product || !variant) {
      conflicts.push({
        productId: item.productId,
        sku: item.sku,
        name: product?.name || 'Apparel Item',
        size: variant?.size || '',
        color: variant?.color || '',
        requestedQty: item.quantity,
        availableStock: 0,
      });
      continue;
    }

    const otherLocked = otherLocksMap.get(`${item.productId}:${item.sku}`) || 0;
    const availableStock = Math.max(0, variant.stock - otherLocked);

    if (availableStock < item.quantity) {
      conflicts.push({
        productId: item.productId,
        sku: item.sku,
        name: product.name,
        size: variant.size,
        color: variant.color,
        requestedQty: item.quantity,
        availableStock,
      });
      continue;
    }

    itemMeta.push({ item, product, variant });
  }

  if (conflicts.length > 0) {
    return { ok: false, conflicts };
  }

  const expiresAt = new Date(now.getTime() + CHECKOUT_LOCK_DURATION_MS);
  const insertedLocks = await InventoryLock.insertMany(
    normalized.map((item) => ({
      sessionId,
      productId: item.productId,
      sku: item.sku,
      quantity: item.quantity,
      expiresAt,
    }))
  );

  // Concurrent race verification using deterministic _id ascending serialization
  const raceConflicts = [];
  for (let i = 0; i < insertedLocks.length; i += 1) {
    const lockDoc = insertedLocks[i];
    const { item, product, variant } = itemMeta[i];
    const orderedActiveLocks = await InventoryLock.find({
      productId: lockDoc.productId,
      sku: lockDoc.sku,
      expiresAt: { $gt: now },
    })
      .sort({ _id: 1 })
      .select('_id quantity')
      .lean();

    const capacity = evaluateLockCapacity({
      physicalStock: variant.stock,
      orderedActiveLocks,
      targetLockId: lockDoc._id,
      targetQty: item.quantity,
    });

    if (!capacity.ok) {
      raceConflicts.push({
        productId: item.productId,
        sku: item.sku,
        name: product.name,
        size: variant.size,
        color: variant.color,
        requestedQty: item.quantity,
        availableStock: capacity.availableExcludingTarget,
      });
    }
  }

  if (raceConflicts.length > 0) {
    await InventoryLock.deleteMany({ sessionId });
    return { ok: false, conflicts: raceConflicts };
  }

  return {
    ok: true,
    reused: false,
    expiresAt,
    locks: insertedLocks.map((l) => (l.toObject ? l.toObject() : l)),
  };
}

/**
 * Inspect active non-expired locks for a checkout session.
 */
export async function getSessionLockState({
  sessionId,
  items = null,
  now = new Date(),
}) {
  if (!sessionId) {
    return { active: false, expiresAt: null, locks: [] };
  }
  await dbConnect();
  await cleanupExpiredLocks(now);

  const locks = await InventoryLock.find({
    sessionId,
    expiresAt: { $gt: now },
  }).lean();

  if (locks.length === 0) {
    return { active: false, expiresAt: null, locks: [] };
  }

  if (items) {
    const normalized = normalizeRequestedItems(items);
    if (!locksMatchItems(locks, normalized)) {
      return { active: false, expiresAt: null, locks: [] };
    }
  }

  return {
    active: true,
    expiresAt: locks[0].expiresAt,
    locks,
  };
}

/**
 * Release all InventoryLock holds held by a checkout session.
 */
export async function releaseCheckoutLocks({ sessionId }) {
  if (!sessionId) return { deletedCount: 0 };
  await dbConnect();
  return InventoryLock.deleteMany({ sessionId });
}

/**
 * Generate a non-sequential alphanumeric order number (ATL-YYYYMMDD-XXXXXX).
 */
export function generateOrderNumber(now = new Date()) {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ATL-${yyyy}${mm}${dd}-${rand}`;
}

/**
 * Create a scoped HMAC-SHA256 receipt token for /checkout/success access.
 */
export function signReceiptToken(orderNumber, email) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  return crypto
    .createHmac('sha256', getReceiptSecret())
    .update(`${orderNumber}:${normalizedEmail}`)
    .digest('hex');
}

/**
 * Verify a scoped /checkout/success receipt token using timing-safe comparison.
 */
export function verifyReceiptToken({ orderNumber, email, token }) {
  if (!orderNumber || !email || !token || typeof token !== 'string') {
    return false;
  }
  const expected = signReceiptToken(orderNumber, email);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(token.trim(), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function rollbackStockDecrements(decremented) {
  for (const item of decremented) {
    await Product.updateOne(
      { _id: item.productId, 'variants.sku': item.sku },
      { $inc: { 'variants.$[elem].stock': item.quantity } },
      { arrayFilters: [{ 'elem.sku': item.sku }] }
    );
  }
}

/**
 * Atomically deduct variant stock, release session locks, and increment coupon usage.
 * Rolls back variant stock cleanly if any SKU or coupon usage cap fails.
 */
export async function commitOrderInventoryAndCoupon({
  items,
  sessionId = null,
  couponCode = null,
  skipLockCheck = false,
  now = new Date(),
}) {
  await dbConnect();
  const normalized = normalizeRequestedItems(items);

  if (!skipLockCheck) {
    const lockState = await getSessionLockState({
      sessionId,
      items: normalized,
      now,
    });
    if (!lockState.active) {
      return {
        ok: false,
        code: 'LOCK_EXPIRED',
        error: 'Your 10-minute stock reservation has expired. Please re-reserve your items.',
      };
    }
  } else {
    // Late capture path: make sure we don't steal stock held by other active shoppers
    await cleanupExpiredLocks(now);
    const productIds = normalized
      .map((i) => i.productId)
      .filter((id) => mongoose.Types.ObjectId.isValid(id));
    const activeLocks = await InventoryLock.find({
      productId: { $in: productIds },
      expiresAt: { $gt: now },
      ...(sessionId ? { sessionId: { $ne: sessionId } } : {}),
    }).lean();

    const otherMap = new Map();
    for (const lock of activeLocks) {
      const k = `${String(lock.productId)}:${lock.sku}`;
      otherMap.set(k, (otherMap.get(k) || 0) + Number(lock.quantity || 0));
    }

    const products = await Product.find({
      _id: { $in: productIds },
      isActive: true,
    }).lean();
    const productMap = new Map(products.map((p) => [p._id.toString(), p]));

    for (const item of normalized) {
      const product = productMap.get(item.productId);
      const variant = product?.variants?.find((v) => v.sku === item.sku);
      const otherHeld = otherMap.get(`${item.productId}:${item.sku}`) || 0;
      const freeStock = variant ? Math.max(0, variant.stock - otherHeld) : 0;
      if (freeStock < item.quantity) {
        return {
          ok: false,
          code: 'INSUFFICIENT_STOCK',
          error: `Insufficient available stock for SKU ${item.sku}`,
        };
      }
    }
  }

  const decremented = [];
  for (const item of normalized) {
    const updated = await Product.findOneAndUpdate(
      { _id: item.productId, 'variants.sku': item.sku },
      { $inc: { 'variants.$[elem].stock': -item.quantity } },
      {
        new: true,
        arrayFilters: [
          { 'elem.sku': item.sku, 'elem.stock': { $gte: item.quantity } },
        ],
      }
    );

    if (!updated) {
      await rollbackStockDecrements(decremented);
      return {
        ok: false,
        code: 'INSUFFICIENT_STOCK',
        error: `Variant ${item.sku} is no longer available in the requested quantity.`,
      };
    }
    decremented.push(item);
  }

  if (couponCode) {
    const redeemed = await Coupon.findOneAndUpdate(
      {
        code: couponCode.toUpperCase().trim(),
        isActive: true,
        expiresAt: { $gt: now },
        $expr: { $lt: ['$usedCount', '$maxUses'] },
      },
      { $inc: { usedCount: 1 } },
      { new: true }
    );

    if (!redeemed) {
      await rollbackStockDecrements(decremented);
      return {
        ok: false,
        code: 'COUPON_EXHAUSTED',
        error: 'Promo coupon is expired or has reached its maximum usage limit.',
      };
    }
  }

  if (sessionId) {
    await InventoryLock.deleteMany({ sessionId });
  }

  return { ok: true };
}
