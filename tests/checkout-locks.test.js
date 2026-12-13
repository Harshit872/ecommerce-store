import { describe, it, expect, vi, beforeEach } from 'vitest';
import { evaluateLockCapacity } from '@/lib/checkout';

describe('evaluateLockCapacity (_id-ordered lock serialization)', () => {
  it('allows the first lock and blocks the second concurrent lock when stock is 1', () => {
    const orderedLocks = [
      { _id: '675c00000000000000000001', quantity: 1 },
      { _id: '675c00000000000000000002', quantity: 1 },
    ];

    const first = evaluateLockCapacity({
      physicalStock: 1,
      orderedActiveLocks: orderedLocks,
      targetLockId: '675c00000000000000000001',
      targetQty: 1,
    });
    const second = evaluateLockCapacity({
      physicalStock: 1,
      orderedActiveLocks: orderedLocks,
      targetLockId: '675c00000000000000000002',
      targetQty: 1,
    });

    expect(first.ok).toBe(true);
    expect(first.availableExcludingTarget).toBe(1);
    expect(second.ok).toBe(false);
    expect(second.availableExcludingTarget).toBe(0);
  });

  it('reports remaining availableExcludingTarget accurately on partial stock conflict', () => {
    const orderedLocks = [
      { _id: '675c00000000000000000001', quantity: 2 },
      { _id: '675c00000000000000000002', quantity: 2 },
    ];

    const second = evaluateLockCapacity({
      physicalStock: 3,
      orderedActiveLocks: orderedLocks,
      targetLockId: '675c00000000000000000002',
      targetQty: 2,
    });

    expect(second.ok).toBe(false);
    expect(second.availableExcludingTarget).toBe(1);
  });

  it('allows multiple non-conflicting locks up to physicalStock', () => {
    const orderedLocks = [
      { _id: '675c00000000000000000001', quantity: 2 },
      { _id: '675c00000000000000000002', quantity: 3 },
    ];

    const second = evaluateLockCapacity({
      physicalStock: 5,
      orderedActiveLocks: orderedLocks,
      targetLockId: '675c00000000000000000002',
      targetQty: 3,
    });

    expect(second.ok).toBe(true);
    expect(second.cumulative).toBe(5);
  });
});

describe('acquireCheckoutLocks & commitOrderInventoryAndCoupon (mocked DB)', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('reuses active session locks on page reload without resetting expiresAt', async () => {
    const existingExpiry = new Date(Date.now() + 5 * 60 * 1000);
    const deleteManyMock = vi.fn();

    vi.doMock('@/lib/db', () => ({ default: vi.fn().mockResolvedValue({}) }));
    vi.doMock('@/lib/inventory', () => ({
      cleanupExpiredLocks: vi.fn().mockResolvedValue(undefined),
      getActiveLocksMap: vi.fn().mockResolvedValue(new Map()),
    }));
    vi.doMock('@/models/InventoryLock', () => ({
      default: {
        find: vi.fn().mockReturnValue({
          lean: vi.fn().mockResolvedValue([
            {
              _id: 'lock1',
              sessionId: 'sess-reload',
              productId: '507f1f77bcf86cd799439011',
              sku: 'SKU-M-BLK',
              quantity: 2,
              expiresAt: existingExpiry,
            },
          ]),
        }),
        deleteMany: deleteManyMock,
      },
    }));
    vi.doMock('@/models/Product', () => ({ default: {} }));
    vi.doMock('@/models/Coupon', () => ({ default: {} }));

    const { acquireCheckoutLocks } = await import('@/lib/checkout');
    const result = await acquireCheckoutLocks({
      sessionId: 'sess-reload',
      items: [
        { productId: '507f1f77bcf86cd799439011', sku: 'SKU-M-BLK', quantity: 2 },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.reused).toBe(true);
    expect(result.expiresAt).toEqual(existingExpiry);
    expect(deleteManyMock).not.toHaveBeenCalled();
  });

  it('rolls back decremented product stock if coupon atomic maxUses check fails', async () => {
    const updateOneMock = vi.fn().mockResolvedValue({ modifiedCount: 1 });
    const findOneAndUpdateProductMock = vi.fn().mockResolvedValue({ _id: 'p1' });
    const findOneAndUpdateCouponMock = vi.fn().mockResolvedValue(null);

    vi.doMock('@/lib/db', () => ({ default: vi.fn().mockResolvedValue({}) }));
    vi.doMock('@/lib/inventory', () => ({
      cleanupExpiredLocks: vi.fn().mockResolvedValue(undefined),
      getActiveLocksMap: vi.fn().mockResolvedValue(new Map()),
    }));
    vi.doMock('@/models/InventoryLock', () => ({
      default: {
        find: vi.fn().mockReturnValue({
          lean: vi.fn().mockResolvedValue([
            {
              _id: 'l1',
              sessionId: 'sess-1',
              productId: '507f1f77bcf86cd799439011',
              sku: 'SKU-1',
              quantity: 1,
              expiresAt: new Date(Date.now() + 60000),
            },
          ]),
        }),
        deleteMany: vi.fn().mockResolvedValue({ deletedCount: 1 }),
      },
    }));
    vi.doMock('@/models/Product', () => ({
      default: {
        findOneAndUpdate: findOneAndUpdateProductMock,
        updateOne: updateOneMock,
      },
    }));
    vi.doMock('@/models/Coupon', () => ({
      default: {
        findOneAndUpdate: findOneAndUpdateCouponMock,
      },
    }));

    const { commitOrderInventoryAndCoupon } = await import('@/lib/checkout');
    const res = await commitOrderInventoryAndCoupon({
      items: [{ productId: '507f1f77bcf86cd799439011', sku: 'SKU-1', quantity: 1 }],
      sessionId: 'sess-1',
      couponCode: 'LIMITED1',
    });

    expect(res.ok).toBe(false);
    expect(res.code).toBe('COUPON_EXHAUSTED');
    expect(findOneAndUpdateProductMock).toHaveBeenCalledTimes(1);
    expect(updateOneMock).toHaveBeenCalledTimes(1);
  });
});
