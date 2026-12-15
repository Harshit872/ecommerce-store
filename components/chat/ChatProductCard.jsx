'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, ImageOff } from 'lucide-react';
import { formatINR } from '@/lib/utils';

function isSafeHttpUrl(url) {
  const trimmed = String(url || '').trim();
  return trimmed.startsWith('https://') || trimmed.startsWith('http://');
}

function ProductThumbnail({ src, alt }) {
  const trimmed = String(src || '').trim();
  const [brokenSrc, setBrokenSrc] = useState('');
  const safe = isSafeHttpUrl(trimmed);
  const broken = !safe || brokenSrc === trimmed;

  if (broken) {
    return (
      <div className="flex w-16 aspect-[4/5] shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-400">
        <ImageOff className="h-5 w-5" aria-hidden="true" />
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={trimmed}
      alt={alt || 'Product preview'}
      onError={() => setBrokenSrc(trimmed)}
      className="w-16 aspect-[4/5] shrink-0 rounded-lg border border-slate-200 bg-slate-100 object-cover"
    />
  );
}

export default function ChatProductCard({
  product,
  onQuickAdd,
  onOpenBag,
  pendingAddKey = '',
  addedKeys = {},
}) {
  const inStockVariants = (product?.inStockVariants || []).filter(
    (v) => v.availableStock > 0
  );
  const [selectedSku, setSelectedSku] = useState(
    () => inStockVariants[0]?.sku || ''
  );

  if (!product) return null;

  const activeVariant =
    inStockVariants.find((v) => v.sku === selectedSku) ||
    inStockVariants[0] ||
    null;

  const displayPrice = activeVariant
    ? activeVariant.price
    : product.minPrice || 0;

  const addKey = activeVariant
    ? `${product.productId}:${activeVariant.sku}`
    : '';
  const isAdding = Boolean(pendingAddKey && pendingAddKey === addKey);
  const isAnyAdding = Boolean(pendingAddKey);
  const isAdded = Boolean(addKey && addedKeys?.[addKey]);

  return (
    <div className="flex gap-4 rounded-xl border border-slate-200 bg-white p-4">
      <ProductThumbnail src={product.image} alt={product.name} />

      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <h3 className="truncate text-sm font-semibold text-slate-900">
            {product.name}
          </h3>
          <span className="shrink-0 text-base font-semibold leading-tight text-slate-900 tabular-nums">
            {formatINR(displayPrice)}
          </span>
        </div>

        {inStockVariants.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {inStockVariants.slice(0, 6).map((variant) => {
              const isSelected = activeVariant?.sku === variant.sku;
              return (
                <button
                  key={variant.sku}
                  type="button"
                  onClick={() => setSelectedSku(variant.sku)}
                  aria-pressed={isSelected}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
                    isSelected
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-900'
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-300"
                    style={{ backgroundColor: variant.colorHex || '#0f172a' }}
                    aria-hidden="true"
                  />
                  <span>
                    {variant.size} · {variant.color}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-2">
          {isAdded ? (
            <button
              type="button"
              onClick={() => onOpenBag?.()}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
            >
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-emerald-700"
                aria-hidden="true"
              />
              <span>Added · Open Bag</span>
            </button>
          ) : (
            typeof onQuickAdd === 'function' &&
            activeVariant && (
              <button
                type="button"
                disabled={isAnyAdding}
                onClick={() => onQuickAdd(product, activeVariant)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
              >
                {isAdding ? 'Adding...' : 'Quick Add'}
              </button>
            )
          )}
          <Link
            href={`/products/${encodeURIComponent(product.slug || '')}`}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:border-slate-900 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
          >
            View Product
          </Link>
        </div>
      </div>
    </div>
  );
}
