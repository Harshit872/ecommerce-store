'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { SlidersHorizontal, X } from 'lucide-react';

const CATEGORIES = ['Shirts', 'T-Shirts', 'Trousers', 'Outerwear', 'Dresses'];
const SIZES = ['S', 'M', 'L', 'XL', '30', '32', '34'];
const PRICE_RANGES = [
  { label: 'Under ₹1,500', min: '', max: '1500' },
  { label: '₹1,500 – ₹2,500', min: '1500', max: '2500' },
  { label: '₹2,500+', min: '2500', max: '' },
];

export default function ProductFilters({ availableColors = [] }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mobileOpen, setMobileOpen] = useState(false);

  const q = searchParams.get('q') || '';
  const activeCategory = searchParams.get('category') || '';
  const activeSize = searchParams.get('size') || '';
  const activeColor = searchParams.get('color') || '';
  const activeMinPrice = searchParams.get('minPrice') || '';
  const activeMaxPrice = searchParams.get('maxPrice') || '';
  const activeInStock = searchParams.get('inStock') === 'true';
  const activeSort = searchParams.get('sort') || 'newest';

  function updateParams(updates) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (value === '' || value === null || value === undefined || value === false) {
        params.delete(key);
      } else {
        params.set(key, String(value));
      }
    }
    const qs = params.toString();
    router.push(qs ? `/products?${qs}` : '/products');
  }

  function clearAll() {
    router.push('/products');
  }

  const hasFilters = Boolean(
    q ||
      activeCategory ||
      activeSize ||
      activeColor ||
      activeMinPrice ||
      activeMaxPrice ||
      activeInStock ||
      (activeSort && activeSort !== 'newest')
  );

  const filterBody = (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-bold tracking-widest text-slate-900 uppercase">
          Filters
        </h2>
        {hasFilters && (
          <button
            type="button"
            onClick={clearAll}
            className="text-xs font-medium text-slate-500 underline underline-offset-4 hover:text-slate-900"
          >
            Clear all
          </button>
        )}
      </div>

      {/* Search */}
      <div>
        <label htmlFor="filter-q" className="block text-xs font-semibold text-slate-700">
          Search
        </label>
        <input
          id="filter-q"
          type="text"
          defaultValue={q}
          key={q}
          placeholder="Linen, Oxford, Chino..."
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              updateParams({ q: e.currentTarget.value.trim() });
            }
          }}
          className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-slate-900"
        />
      </div>

      {/* Sort */}
      <div>
        <label htmlFor="filter-sort" className="block text-xs font-semibold text-slate-700">
          Sort By
        </label>
        <select
          id="filter-sort"
          value={activeSort}
          onChange={(e) =>
            updateParams({ sort: e.target.value === 'newest' ? '' : e.target.value })
          }
          className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-slate-900"
        >
          <option value="newest">Newest Arrivals</option>
          <option value="price-asc">Price: Low to High</option>
          <option value="price-desc">Price: High to Low</option>
        </select>
      </div>

      {/* Category */}
      <div>
        <h3 className="text-xs font-semibold text-slate-700">Category</h3>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {CATEGORIES.map((category) => {
            const selected = activeCategory === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => updateParams({ category: selected ? '' : category })}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  selected
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>
      </div>

      {/* Size */}
      <div>
        <h3 className="text-xs font-semibold text-slate-700">Size</h3>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {SIZES.map((size) => {
            const selected = activeSize === size;
            return (
              <button
                key={size}
                type="button"
                onClick={() => updateParams({ size: selected ? '' : size })}
                className={`min-w-[2.25rem] rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                  selected
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                }`}
              >
                {size}
              </button>
            );
          })}
        </div>
      </div>

      {/* Color */}
      {availableColors.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-slate-700">Color</h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {availableColors.map((color) => {
              const selected = activeColor.toLowerCase() === color.toLowerCase();
              return (
                <button
                  key={color}
                  type="button"
                  onClick={() => updateParams({ color: selected ? '' : color })}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    selected
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                  }`}
                >
                  {color}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Price Range */}
      <div>
        <h3 className="text-xs font-semibold text-slate-700">Price Range</h3>
        <div className="mt-2 space-y-1.5">
          {PRICE_RANGES.map((range) => {
            const selected =
              activeMinPrice === range.min && activeMaxPrice === range.max;
            return (
              <button
                key={range.label}
                type="button"
                onClick={() =>
                  updateParams(
                    selected
                      ? { minPrice: '', maxPrice: '' }
                      : { minPrice: range.min, maxPrice: range.max }
                  )
                }
                className={`block w-full rounded-lg border px-3 py-1.5 text-left text-xs font-medium transition ${
                  selected
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                }`}
              >
                {range.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* In Stock Only */}
      <label className="flex cursor-pointer items-center gap-2.5 border-t border-slate-100 pt-4 text-xs font-medium text-slate-700">
        <input
          type="checkbox"
          checked={activeInStock}
          onChange={(e) => updateParams({ inStock: e.target.checked ? 'true' : '' })}
          className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
        />
        In stock only
      </label>
    </div>
  );

  return (
    <>
      {/* Mobile toggle */}
      <div className="mb-4 flex items-center justify-between lg:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-900"
        >
          <SlidersHorizontal className="h-4 w-4" />
          Filters
        </button>
        {hasFilters && (
          <button
            type="button"
            onClick={clearAll}
            className="text-xs font-medium text-slate-600 underline"
          >
            Reset
          </button>
        )}
      </div>

      {mobileOpen && (
        <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50 p-5 lg:hidden">
          <div className="mb-4 flex justify-end">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="text-slate-500 hover:text-slate-900"
              aria-label="Close filters"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {filterBody}
        </div>
      )}

      {/* Desktop sidebar */}
      <aside className="hidden rounded-2xl border border-slate-200 bg-white p-6 lg:block">
        {filterBody}
      </aside>
    </>
  );
}
