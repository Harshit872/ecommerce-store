import { describe, it, expect, vi } from 'vitest';
import { executeUserCartSync, runDeduplicatedUserSync } from '@/lib/cartClient';

describe('cartClient guest-to-user sync', () => {
  it('Test 1: sends 1 POST /api/cart/merge and clears localStorage + marks merged ONLY after res.ok', async () => {
    const guestItems = [{ productId: 'p1', sku: 'SKU-1', quantity: 2 }];
    const callOrder = [];
    const clearGuestCartFn = vi.fn(() => callOrder.push('clear'));
    const markMergedFn = vi.fn((id) => callOrder.push(`mark:${id}`));

    let resolveFetch;
    const fetchFn = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        })
    );

    const syncPromise = executeUserCartSync({
      userId: 'user-1',
      guestItems,
      fetchFn,
      clearGuestCartFn,
      markMergedFn,
    });

    // Before fetch resolves, localStorage must NOT be cleared and user must NOT be marked merged
    expect(clearGuestCartFn).not.toHaveBeenCalled();
    expect(markMergedFn).not.toHaveBeenCalled();

    resolveFetch({
      ok: true,
      json: async () => ({
        items: [{ productId: 'p1', sku: 'SKU-1', quantity: 2 }],
        pricing: { subtotal: 100000, total: 100000 },
        notices: ['Merged!'],
      }),
    });

    const result = await syncPromise;

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledWith('/api/cart/merge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guestItems }),
    });
    expect(clearGuestCartFn).toHaveBeenCalledTimes(1);
    expect(markMergedFn).toHaveBeenCalledWith('user-1');
    expect(callOrder).toEqual(['clear', 'mark:user-1']);
    expect(result).toEqual({
      ok: true,
      items: [{ productId: 'p1', sku: 'SKU-1', quantity: 2 }],
      pricing: { subtotal: 100000, total: 100000 },
      notices: ['Merged!'],
    });
  });

  it('Test 2: retains guest items without clearing or marking merged on !res.ok or thrown fetch error', async () => {
    const guestItems = [{ productId: 'p1', sku: 'SKU-1', quantity: 1 }];

    // Case A: HTTP 500 (!res.ok)
    const clearOn500 = vi.fn();
    const markOn500 = vi.fn();
    const fetch500 = vi.fn(async () => ({ ok: false, status: 500 }));

    const res500 = await executeUserCartSync({
      userId: 'user-1',
      guestItems,
      fetchFn: fetch500,
      clearGuestCartFn: clearOn500,
      markMergedFn: markOn500,
    });

    expect(clearOn500).not.toHaveBeenCalled();
    expect(markOn500).not.toHaveBeenCalled();
    expect(res500).toEqual({
      ok: false,
      fallbackGuestItems: guestItems,
    });

    // Case B: Network error (thrown)
    const clearOnThrow = vi.fn();
    const markOnThrow = vi.fn();
    const fetchThrow = vi.fn(async () => {
      throw new Error('Network error');
    });

    const resThrow = await executeUserCartSync({
      userId: 'user-1',
      guestItems,
      fetchFn: fetchThrow,
      clearGuestCartFn: clearOnThrow,
      markMergedFn: markOnThrow,
    });

    expect(clearOnThrow).not.toHaveBeenCalled();
    expect(markOnThrow).not.toHaveBeenCalled();
    expect(resThrow).toEqual({
      ok: false,
      fallbackGuestItems: guestItems,
    });
  });

  it('Test 3: calls GET /api/cart when guestItems is empty and marks merged only on res.ok', async () => {
    const markOk = vi.fn();
    const clearOk = vi.fn();
    const fetchOk = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        items: [{ productId: 'p2', sku: 'SKU-2', quantity: 1 }],
        pricing: { subtotal: 50000, total: 57900 },
        notices: [],
      }),
    }));

    const resOk = await executeUserCartSync({
      userId: 'user-2',
      guestItems: [],
      fetchFn: fetchOk,
      clearGuestCartFn: clearOk,
      markMergedFn: markOk,
    });

    expect(fetchOk).toHaveBeenCalledTimes(1);
    expect(fetchOk).toHaveBeenCalledWith('/api/cart');
    expect(clearOk).not.toHaveBeenCalled();
    expect(markOk).toHaveBeenCalledWith('user-2');
    expect(resOk).toEqual({
      ok: true,
      items: [{ productId: 'p2', sku: 'SKU-2', quantity: 1 }],
      pricing: { subtotal: 50000, total: 57900 },
      notices: [],
    });

    const markFail = vi.fn();
    const fetchFail = vi.fn(async () => ({ ok: false, status: 401 }));

    const resFail = await executeUserCartSync({
      userId: 'user-2',
      guestItems: [],
      fetchFn: fetchFail,
      clearGuestCartFn: vi.fn(),
      markMergedFn: markFail,
    });

    expect(markFail).not.toHaveBeenCalled();
    expect(resFail).toEqual({
      ok: false,
      fallbackGuestItems: [],
    });
  });

  it('Test 4: deduplicates concurrent StrictMode syncs, clears inFlightSyncRef in finally, allows retry after failure, and short-circuits once merged', async () => {
    const inFlightSyncRef = { current: null };
    const mergedUserIdRef = { current: null };
    const guestItems = [{ productId: 'p1', sku: 'SKU-1', quantity: 2 }];
    const readGuestCartFn = vi.fn(() => guestItems);
    const clearGuestCartFn = vi.fn();

    let resolveFirst;
    const fetchFailOnce = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        })
    );

    // Simulate React 19 StrictMode double-mount firing two concurrent syncs
    const p1 = runDeduplicatedUserSync({
      userId: 'user-strict',
      inFlightSyncRef,
      mergedUserIdRef,
      readGuestCartFn,
      clearGuestCartFn,
      fetchFn: fetchFailOnce,
    });
    const p2 = runDeduplicatedUserSync({
      userId: 'user-strict',
      inFlightSyncRef,
      mergedUserIdRef,
      readGuestCartFn,
      clearGuestCartFn,
      fetchFn: fetchFailOnce,
    });

    expect(inFlightSyncRef.current).not.toBeNull();
    expect(inFlightSyncRef.current.userId).toBe('user-strict');
    expect(fetchFailOnce).toHaveBeenCalledTimes(1);

    resolveFirst({ ok: false, status: 503 });
    const [r1, r2] = await Promise.all([p1, p2]);

    expect(r1).toEqual({ ok: false, fallbackGuestItems: guestItems });
    expect(r2).toEqual({ ok: false, fallbackGuestItems: guestItems });
    expect(inFlightSyncRef.current).toBeNull();
    expect(mergedUserIdRef.current).toBeNull();
    expect(clearGuestCartFn).not.toHaveBeenCalled();

    // Retry should be allowed after failure
    const fetchSuccess = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        items: guestItems,
        pricing: { subtotal: 100000, total: 100000 },
        notices: [],
      }),
    }));

    const retryResult = await runDeduplicatedUserSync({
      userId: 'user-strict',
      inFlightSyncRef,
      mergedUserIdRef,
      readGuestCartFn,
      clearGuestCartFn,
      fetchFn: fetchSuccess,
    });

    expect(fetchSuccess).toHaveBeenCalledTimes(1);
    expect(clearGuestCartFn).toHaveBeenCalledTimes(1);
    expect(mergedUserIdRef.current).toBe('user-strict');
    expect(inFlightSyncRef.current).toBeNull();
    expect(retryResult.ok).toBe(true);

    // Subsequent call for same userId short-circuits without calling fetch
    const subsequentResult = await runDeduplicatedUserSync({
      userId: 'user-strict',
      inFlightSyncRef,
      mergedUserIdRef,
      readGuestCartFn,
      clearGuestCartFn,
      fetchFn: fetchSuccess,
    });

    expect(fetchSuccess).toHaveBeenCalledTimes(1);
    expect(subsequentResult).toEqual({ ok: true, alreadySynced: true });
  });
});
