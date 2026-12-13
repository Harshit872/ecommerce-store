'use client';

import Link from 'next/link';
import Image from 'next/image';
import { AlertCircle, ArrowRight, Minus, Plus, ShoppingBag, Trash2, Truck } from 'lucide-react';
import { useCart } from '@/components/providers/CartProvider';
import { formatINR } from '@/lib/utils';

const FREE_SHIPPING_THRESHOLD_PAISE = 99900;

export default function CartPage() {
  const {
    items,
    pricing,
    notices,
    itemCount,
    loading,
    clearNotices,
    updateQuantity,
    removeItem,
  } = useCart();

  const subtotal = pricing?.subtotal || 0;
  const remaining = Math.max(0, FREE_SHIPPING_THRESHOLD_PAISE - subtotal);
  const progressPct = Math.min(
    100,
    Math.round((subtotal / FREE_SHIPPING_THRESHOLD_PAISE) * 100)
  );

  if (loading) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="h-8 w-44 animate-pulse rounded bg-slate-200" />
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
            <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
          </div>
          <div className="h-72 animate-pulse rounded-2xl bg-slate-100 lg:col-span-4" />
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="border-b border-slate-100 pb-6">
        <span className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
          Shopping Bag
        </span>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">
          Your Bag ({itemCount})
        </h1>
      </div>

      {notices.length > 0 && (
        <div className="mt-6 flex items-start justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50 px-5 py-3.5 text-sm text-amber-900">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <ul className="space-y-1 text-xs sm:text-sm">
              {notices.map((msg, idx) => (
                <li key={idx}>{msg}</li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            onClick={clearNotices}
            className="shrink-0 text-xs font-medium text-amber-800 underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {items.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-6 py-20 text-center">
          <ShoppingBag className="mx-auto h-12 w-12 text-slate-300" />
          <h2 className="mt-4 text-lg font-semibold text-slate-900">
            Your shopping bag is empty
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            Discover contemporary shirts, tees, trousers, and outerwear with live variant stock.
          </p>
          <Link
            href="/products"
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-6 py-3 text-sm font-medium text-white hover:bg-slate-800"
          >
            Explore Collection
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-12">
          {/* Left: Bag Items */}
          <div className="space-y-4 lg:col-span-8">
            {/* Live Free Shipping Bar */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-700 sm:text-sm">
                <Truck className="h-4 w-4 shrink-0 text-slate-900" />
                {remaining > 0 ? (
                  <span>
                    Add <strong>{formatINR(remaining)}</strong> more to unlock free shipping!
                  </span>
                ) : (
                  <span className="text-emerald-700">
                    Your order qualifies for <strong>Free Shipping</strong>!
                  </span>
                )}
              </div>
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-slate-900 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white px-6">
              {items.map((item) => {
                const maxAllowed = Math.min(10, item.availableStock ?? 10);
                const atStockCeiling = item.quantity >= maxAllowed;

                return (
                  <div
                    key={`${item.productId}:${item.sku}`}
                    className="flex flex-col gap-4 py-6 sm:flex-row sm:items-center"
                  >
                    <Link
                      href={item.slug ? `/products/${item.slug}` : '/products'}
                      className="relative h-32 w-24 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
                    >
                      <Image
                        src={
                          item.image ||
                          'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=400&q=80'
                        }
                        alt={item.name}
                        fill
                        sizes="96px"
                        className="object-cover object-center"
                      />
                    </Link>

                    <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <Link
                            href={item.slug ? `/products/${item.slug}` : '/products'}
                            className="text-base font-medium text-slate-900 hover:underline"
                          >
                            {item.name}
                          </Link>
                          <p className="mt-1 text-xs text-slate-500">
                            Color: {item.color} · Size: {item.size} · SKU: {item.sku}
                          </p>
                          <p className="mt-1 text-xs font-medium text-slate-700">
                            {formatINR(item.unitPrice)} each
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeItem(item.productId, item.sku)}
                          className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                          <span className="hidden sm:inline">Remove</span>
                        </button>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <div>
                          <div className="inline-flex items-center rounded-lg border border-slate-300">
                            <button
                              type="button"
                              onClick={() =>
                                updateQuantity(item.productId, item.sku, item.quantity - 1)
                              }
                              className="px-3 py-1.5 text-slate-600 hover:text-slate-900"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="px-3 text-sm font-semibold text-slate-900">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              disabled={atStockCeiling}
                              onClick={() =>
                                updateQuantity(item.productId, item.sku, item.quantity + 1)
                              }
                              className="px-3 py-1.5 text-slate-600 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30"
                              aria-label="Increase quantity"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          {atStockCeiling && (
                            <p className="mt-1 text-xs font-medium text-amber-700">
                              Max available stock reached
                            </p>
                          )}
                        </div>

                        <p className="text-base font-semibold text-slate-900">
                          {formatINR(item.unitPrice * item.quantity)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Order Summary */}
          <aside className="lg:col-span-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6">
              <h2 className="text-base font-semibold text-slate-900">Order Summary</h2>

              <dl className="mt-5 space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <dt className="text-slate-600">Subtotal</dt>
                  <dd className="font-medium text-slate-900">
                    {formatINR(pricing.subtotal)}
                  </dd>
                </div>

                <div className="flex items-center justify-between">
                  <dt className="text-slate-600">Estimated Shipping</dt>
                  <dd className="font-medium text-slate-900">
                    {pricing.shipping === 0 ? (
                      <span className="text-emerald-700">Free</span>
                    ) : (
                      formatINR(pricing.shipping)
                    )}
                  </dd>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-500">
                  <dt>Included GST (12%)</dt>
                  <dd>{formatINR(pricing.gst)}</dd>
                </div>

                <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-base font-semibold text-slate-900">
                  <dt>Total</dt>
                  <dd>{formatINR(pricing.total)}</dd>
                </div>
              </dl>

              <p className="mt-3 text-xs text-slate-500">
                Promo codes (like <span className="font-semibold text-slate-700">FIRST20</span>) can be applied at checkout.
              </p>

              <Link
                href="/checkout"
                className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 py-3 text-sm font-medium text-white transition hover:bg-slate-800"
              >
                Proceed to Checkout
                <ArrowRight className="h-4 w-4" />
              </Link>

              <Link
                href="/products"
                className="mt-3 block text-center text-xs font-medium text-slate-600 underline underline-offset-4 hover:text-slate-900"
              >
                Continue Shopping
              </Link>
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}
