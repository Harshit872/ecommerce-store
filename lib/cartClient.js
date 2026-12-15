export async function executeUserCartSync({
  userId,
  guestItems = [],
  fetchFn = fetch,
  clearGuestCartFn = () => {},
  markMergedFn = () => {},
}) {
  if (guestItems.length > 0) {
    try {
      const res = await fetchFn('/api/cart/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guestItems }),
      });

      if (!res || !res.ok) {
        return { ok: false, fallbackGuestItems: guestItems };
      }

      const data = await res.json();
      clearGuestCartFn();
      markMergedFn(userId);

      return {
        ok: true,
        items: data.items || [],
        pricing: data.pricing || null,
        notices: data.notices || [],
      };
    } catch {
      return { ok: false, fallbackGuestItems: guestItems };
    }
  }

  try {
    const res = await fetchFn('/api/cart');
    if (!res || !res.ok) {
      return { ok: false, fallbackGuestItems: [] };
    }

    const data = await res.json();
    markMergedFn(userId);

    return {
      ok: true,
      items: data.items || [],
      pricing: data.pricing || null,
      notices: data.notices || [],
    };
  } catch {
    return { ok: false, fallbackGuestItems: [] };
  }
}

export async function runDeduplicatedUserSync({
  userId,
  inFlightSyncRef,
  mergedUserIdRef,
  readGuestCartFn,
  clearGuestCartFn,
  fetchFn = fetch,
}) {
  if (mergedUserIdRef.current === userId) {
    return { ok: true, alreadySynced: true };
  }

  if (inFlightSyncRef.current && inFlightSyncRef.current.userId === userId) {
    return inFlightSyncRef.current.promise;
  }

  const promise = executeUserCartSync({
    userId,
    guestItems: readGuestCartFn(),
    fetchFn,
    clearGuestCartFn,
    markMergedFn: (id) => {
      mergedUserIdRef.current = id;
    },
  }).finally(() => {
    if (inFlightSyncRef.current && inFlightSyncRef.current.promise === promise) {
      inFlightSyncRef.current = null;
    }
  });

  inFlightSyncRef.current = { userId, promise };
  return promise;
}
