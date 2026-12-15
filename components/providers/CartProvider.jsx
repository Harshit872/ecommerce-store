'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSession } from 'next-auth/react';
import { runDeduplicatedUserSync } from '@/lib/cartClient';

const GUEST_CART_KEY = 'atelier_guest_cart_v1';
const FREE_SHIPPING_THRESHOLD_PAISE = 99900;
const SHIPPING_FEE_PAISE = 7900;
const MAX_ITEM_QTY = 10;

const EMPTY_PRICING = {
  subtotal: 0,
  discount: 0,
  postDiscountSubtotal: 0,
  gst: 0,
  shipping: 0,
  total: 0,
  freeShippingRemaining: FREE_SHIPPING_THRESHOLD_PAISE,
};

function computeOptimisticPricing(items) {
  const subtotal = items.reduce(
    (sum, item) => sum + (Number(item.unitPrice) || 0) * item.quantity,
    0
  );
  if (subtotal === 0) return EMPTY_PRICING;
  const gst = Math.round((subtotal * 12) / 112);
  const shipping = subtotal >= FREE_SHIPPING_THRESHOLD_PAISE ? 0 : SHIPPING_FEE_PAISE;
  return {
    subtotal,
    discount: 0,
    postDiscountSubtotal: subtotal,
    gst,
    shipping,
    total: subtotal + shipping,
    freeShippingRemaining: Math.max(0, FREE_SHIPPING_THRESHOLD_PAISE - subtotal),
  };
}

function readGuestCart() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GUEST_CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => ({
        productId: String(item?.productId || ''),
        sku: String(item?.sku || ''),
        quantity: Math.min(MAX_ITEM_QTY, Math.max(1, Number(item?.quantity || 1))),
      }))
      .filter((item) => item.productId && item.sku);
  } catch {
    return [];
  }
}

function writeGuestCart(items) {
  if (typeof window === 'undefined') return;
  try {
    const minimal = items.map((item) => ({
      productId: item.productId,
      sku: item.sku,
      quantity: item.quantity,
    }));
    if (minimal.length === 0) {
      window.localStorage.removeItem(GUEST_CART_KEY);
    } else {
      window.localStorage.setItem(GUEST_CART_KEY, JSON.stringify(minimal));
    }
  } catch {
    // Ignore storage quota/privacy errors
  }
}

const CartContext = createContext(null);

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return ctx;
}

export default function CartProvider({ children }) {
  const { data: session, status } = useSession();
  const [items, setItems] = useState([]);
  const [pricing, setPricing] = useState(EMPTY_PRICING);
  const [notices, setNotices] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const mergedUserIdRef = useRef(null);
  const inFlightSyncRef = useRef(null);
  const itemsRef = useRef(items);
  const pricingRef = useRef(pricing);

  useEffect(() => {
    itemsRef.current = items;
    pricingRef.current = pricing;
  }, [items, pricing]);

  const hydrateGuest = useCallback(async (rawItems) => {
    if (!rawItems.length) {
      setItems([]);
      setPricing(EMPTY_PRICING);
      setLoading(false);
      return;
    }
    try {
      const res = await fetch('/api/cart/hydrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: rawItems }),
      });
      if (!res.ok) return;
      const data = await res.json();
      setItems(data.items || []);
      setPricing(data.pricing || EMPTY_PRICING);
      if (data.notices?.length) {
        setNotices(data.notices);
      }
      if (data.rawItems) {
        writeGuestCart(data.rawItems);
      }
    } catch (err) {
      console.error('Guest cart hydration error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const syncWithServer = useCallback(
    async (nextItems, prevItems, prevPricing) => {
      const minimal = nextItems.map((item) => ({
        productId: item.productId,
        sku: item.sku,
        quantity: item.quantity,
      }));

      if (status === 'authenticated') {
        try {
          const res = await fetch('/api/cart', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: minimal }),
          });
          if (!res.ok) throw new Error('Sync failed');
          const data = await res.json();
          setItems(data.items || []);
          setPricing(data.pricing || EMPTY_PRICING);
          if (data.notices?.length) {
            setNotices(data.notices);
          }
        } catch (err) {
          console.error('Cart PUT sync failed:', err);
          setItems(prevItems);
          setPricing(prevPricing);
        }
      } else {
        writeGuestCart(minimal);
        await hydrateGuest(minimal);
      }
    },
    [status, hydrateGuest]
  );

  useEffect(() => {
    if (status === 'loading') return undefined;

    let active = true;

    Promise.resolve().then(async () => {
      if (!active) return;

      if (status === 'authenticated' && session?.user?.id) {
        const userId = session.user.id;
        if (mergedUserIdRef.current === userId) {
          if (active) setLoading(false);
          return;
        }

        setLoading(true);

        const result = await runDeduplicatedUserSync({
          userId,
          inFlightSyncRef,
          mergedUserIdRef,
          readGuestCartFn: readGuestCart,
          clearGuestCartFn: () => {
            if (typeof window !== 'undefined') {
              window.localStorage.removeItem(GUEST_CART_KEY);
            }
          },
        });

        if (!active) return;

        if (result.alreadySynced) {
          setLoading(false);
          return;
        }

        if (result.ok) {
          setItems(result.items || []);
          setPricing(result.pricing || EMPTY_PRICING);
          setNotices(result.notices || []);
          setLoading(false);
          return;
        }

        if (result.fallbackGuestItems?.length > 0) {
          await hydrateGuest(result.fallbackGuestItems);
        } else {
          setLoading(false);
        }
        return;
      }

      // Unauthenticated (including after sign-out)
      inFlightSyncRef.current = null;
      if (mergedUserIdRef.current !== null) {
        mergedUserIdRef.current = null;
        setItems([]);
        setPricing(EMPTY_PRICING);
        setNotices([]);
      }

      const guestItems = readGuestCart();
      if (active) {
        await hydrateGuest(guestItems);
      }
    });

    return () => {
      active = false;
    };
  }, [status, session?.user?.id, hydrateGuest]);

  // Cross-tab guest cart sync
  useEffect(() => {
    if (status === 'authenticated') return;
    function onStorage(event) {
      if (event.key === GUEST_CART_KEY) {
        hydrateGuest(readGuestCart());
      }
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [status, hydrateGuest]);

  const addItem = useCallback(
    async (itemMeta, options = {}) => {
      const { openDrawer: shouldOpenDrawer = true } = options;
      const prevItems = itemsRef.current;
      const prevPricing = pricingRef.current;
      const addQty = Math.max(1, Number(itemMeta.quantity || 1));
      const maxAllowed = Math.min(
        MAX_ITEM_QTY,
        Number(itemMeta.availableStock ?? MAX_ITEM_QTY)
      );
      if (maxAllowed <= 0) return;

      let nextItems;
      const idx = prevItems.findIndex(
        (i) => i.productId === itemMeta.productId && i.sku === itemMeta.sku
      );

      if (idx >= 0) {
        const existing = prevItems[idx];
        const cappedQty = Math.min(maxAllowed, existing.quantity + addQty);
        nextItems = prevItems.map((item, i) =>
          i === idx ? { ...item, quantity: cappedQty } : item
        );
      } else {
        const cappedQty = Math.min(maxAllowed, addQty);
        if (cappedQty <= 0) return;
        nextItems = [
          ...prevItems,
          {
            productId: itemMeta.productId,
            sku: itemMeta.sku,
            quantity: cappedQty,
            name: itemMeta.name || 'Apparel Item',
            slug: itemMeta.slug || '',
            image: itemMeta.image || '',
            size: itemMeta.size || '',
            color: itemMeta.color || '',
            colorHex: itemMeta.colorHex || '#0f172a',
            unitPrice: itemMeta.unitPrice || 0,
            availableStock: itemMeta.availableStock ?? MAX_ITEM_QTY,
          },
        ];
      }

      const nextPricing = computeOptimisticPricing(nextItems);
      itemsRef.current = nextItems;
      pricingRef.current = nextPricing;
      setItems(nextItems);
      setPricing(nextPricing);
      if (shouldOpenDrawer) {
        setIsOpen(true);
      }

      await syncWithServer(nextItems, prevItems, prevPricing);
    },
    [syncWithServer]
  );

  const updateQuantity = useCallback(
    async (productId, sku, nextQty) => {
      const prevItems = items;
      const prevPricing = pricing;

      if (nextQty <= 0) {
        const nextItems = prevItems.filter(
          (i) => !(i.productId === productId && i.sku === sku)
        );
        setItems(nextItems);
        setPricing(computeOptimisticPricing(nextItems));
        await syncWithServer(nextItems, prevItems, prevPricing);
        return;
      }

      const nextItems = prevItems.map((item) => {
        if (item.productId !== productId || item.sku !== sku) return item;
        const maxAllowed = Math.min(
          MAX_ITEM_QTY,
          Number(item.availableStock ?? MAX_ITEM_QTY)
        );
        return { ...item, quantity: Math.min(maxAllowed, nextQty) };
      });

      setItems(nextItems);
      setPricing(computeOptimisticPricing(nextItems));
      await syncWithServer(nextItems, prevItems, prevPricing);
    },
    [items, pricing, syncWithServer]
  );

  const removeItem = useCallback(
    async (productId, sku) => {
      const prevItems = items;
      const prevPricing = pricing;
      const nextItems = prevItems.filter(
        (i) => !(i.productId === productId && i.sku === sku)
      );
      setItems(nextItems);
      setPricing(computeOptimisticPricing(nextItems));
      await syncWithServer(nextItems, prevItems, prevPricing);
    },
    [items, pricing, syncWithServer]
  );

  const clearCart = useCallback(async () => {
    const prevItems = items;
    const prevPricing = pricing;
    setItems([]);
    setPricing(EMPTY_PRICING);
    if (status !== 'authenticated') {
      writeGuestCart([]);
    } else {
      await syncWithServer([], prevItems, prevPricing);
    }
  }, [items, pricing, status, syncWithServer]);

  const itemCount = useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items]
  );

  const value = useMemo(
    () => ({
      items,
      pricing,
      notices,
      itemCount,
      isOpen,
      loading,
      openDrawer: () => setIsOpen(true),
      closeDrawer: () => setIsOpen(false),
      clearNotices: () => setNotices([]),
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
    }),
    [
      items,
      pricing,
      notices,
      itemCount,
      isOpen,
      loading,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
