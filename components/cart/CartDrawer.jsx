'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { AlertCircle, Minus, Plus, ShoppingBag, Trash2, Truck, X } from 'lucide-react';
import { useCart } from '@/components/providers/CartProvider';
import { formatINR } from '@/lib/utils';

const FREE_SHIPPING_THRESHOLD_PAISE = 99900;

export default function CartDrawer() {
  const {
    items,
    pricing,
    notices,
    itemCount,
    isOpen,
    closeDrawer,
    clearNotices,
    updateQuantity,
    removeItem,
  } = useCart();

  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(e) {
      if (e.key === 'Escape') closeDrawer();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, closeDrawer]);

  if (!isOpen) return null;

  const subtotal = pricing?.subtotal || 0;
  const remaining = Math.max(0, FREE_SHIPPING_THRESHOLD_PAISE - subtotal);
  const progressPct = Math.min(100, Math.round((subtotal / FREE_SHIPPING_THRESHOLD_PAISE) * 100));

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/40 backdrop-blur-xs transition-opacity"
        onClick={closeDrawer}
        aria-hidden="true"
      />

      {/* Drawer Panel */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Shopping Bag"
        className="relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-slate-900" />
            <h2 className="text-base font-semibold text-slate-900">
              Your Bag ({itemCount})
            </h2>
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close bag drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Free Shipping Progress Bar */}
        <div className="border-b border-slate-100 bg-slate-50 px-6 py-3">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <Truck className="h-4 w-4 shrink-0 text-slate-900" />
            {remaining > 0 ? (
              <span>
                Add <strong>{formatINR(remaining)}</strong> more for free shipping
              </span>
            ) : (
              <span className="text-emerald-700">
                You&apos;ve unlocked <strong>Free Shipping</strong>!
              </span>
            )}
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-slate-900 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Merge / Stock Adjustment Notices */}
        {notices.length > 0 && (
          <div className="border-b border-amber-200 bg-amber-50 px-6 py-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2 text-xs text-amber-900">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <ul className="space-y-1">
                  {notices.map((msg, idx) => (
                    <li key={idx}>{msg}</li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                onClick={clearNotices}
                className="text-xs font-medium text-amber-800 underline"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Item List */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-12 text-center">
              <ShoppingBag className="h-10 w-10 text-slate-300" />
              <p className="mt-3 text-sm font-medium text-slate-900">Your bag is empty</p>
              <p className="mt-1 text-xs text-slate-500">
                Explore our contemporary apparel collection to get started.
              </p>
              <Link
                href="/products"
                onClick={closeDrawer}
                className="mt-6 rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                Shop Collection
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {items.map((item) => {
                const maxAllowed = Math.min(10, item.availableStock ?? 10);
                const atStockCeiling = item.quantity >= maxAllowed;

                return (
                  <li key={`${item.productId}:${item.sku}`} className="flex gap-4 py-4">
                    <Link
                      href={item.slug ? `/products/${item.slug}` : '/products'}
                      onClick={closeDrawer}
                      className="relative h-24 w-20 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
                    >
                      <Image
                        src={
                          item.image ||
                          'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=400&q=80'
                        }
                        alt={item.name}
                        fill
                        sizes="80px"
                        className="object-cover object-center"
                      />
                    </Link>

                    <div className="flex min-w-0 flex-1 flex-col justify-between">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            href={item.slug ? `/products/${item.slug}` : '/products'}
                            onClick={closeDrawer}
                            className="block truncate text-sm font-medium text-slate-900 hover:underline"
                          >
                            {item.name}
                          </Link>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {item.color} · Size {item.size}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(item.productId, item.sku)}
                          className="text-slate-400 hover:text-red-600"
                          aria-label={`Remove ${item.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-3 flex items-center justify-between">
                        <div className="inline-flex items-center rounded-lg border border-slate-200">
                          <button
                            type="button"
                            onClick={() =>
                              updateQuantity(item.productId, item.sku, item.quantity - 1)
                            }
                            className="px-2 py-1 text-slate-600 hover:text-slate-900"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="px-2.5 text-xs font-semibold text-slate-900">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            disabled={atStockCeiling}
                            onClick={() =>
                              updateQuantity(item.productId, item.sku, item.quantity + 1)
                            }
                            className="px-2 py-1 text-slate-600 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30"
                            aria-label="Increase quantity"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <p className="text-sm font-semibold text-slate-900">
                          {formatINR(item.unitPrice * item.quantity)}
                        </p>
                      </div>

                      {atStockCeiling && (
                        <p className="mt-1.5 text-[11px] font-medium text-amber-700">
                          Max available stock reached
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Footer Summary */}
        {items.length > 0 && (
          <div className="border-t border-slate-200 bg-white px-6 py-4">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-slate-600">Subtotal</span>
              <span className="text-base font-semibold text-slate-900">
                {formatINR(subtotal)}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Inclusive of all taxes (12% GST) · Shipping calculated at checkout
            </p>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <Link
                href="/cart"
                onClick={closeDrawer}
                className="flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-medium text-slate-900 transition hover:bg-slate-50"
              >
                View Full Bag
              </Link>
              <Link
                href="/checkout"
                onClick={closeDrawer}
                className="flex items-center justify-center rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-medium text-white transition hover:bg-slate-800"
              >
                Proceed to Checkout
              </Link>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
