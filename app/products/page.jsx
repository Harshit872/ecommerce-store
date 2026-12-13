import Link from 'next/link';
import { Suspense } from 'react';
import { getProductsWithLiveStock } from '@/lib/inventory';
import ProductCard from '@/components/products/ProductCard';
import ProductFilters from '@/components/products/ProductFilters';

export const dynamic = 'force-dynamic';

export default async function ProductsPage({ searchParams }) {
  const params = await searchParams;

  const filters = {
    q: params?.q || '',
    category: params?.category || '',
    size: params?.size || '',
    color: params?.color || '',
    minPrice: params?.minPrice ? Number(params.minPrice) * 100 : undefined,
    maxPrice: params?.maxPrice ? Number(params.maxPrice) * 100 : undefined,
    inStock: params?.inStock || '',
    sort: params?.sort || '',
  };

  let products = [];
  let allProducts = [];
  try {
    [products, allProducts] = await Promise.all([
      getProductsWithLiveStock(filters),
      getProductsWithLiveStock({}),
    ]);
  } catch (err) {
    console.error('ProductsPage load error:', err);
  }

  const availableColors = Array.from(
    new Set(
      allProducts.flatMap((p) => (p.variants || []).map((v) => v.color).filter(Boolean))
    )
  ).sort();

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="border-b border-slate-100 pb-6">
        <span className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
          Catalog
        </span>
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-4">
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900">
            {filters.category ? filters.category : 'All Apparel'}
          </h1>
          <p className="text-sm text-slate-500">
            {products.length} {products.length === 1 ? 'piece' : 'pieces'}
            {filters.q ? ` matching "${filters.q}"` : ''}
          </p>
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-slate-100" />}>
            <ProductFilters availableColors={availableColors} />
          </Suspense>
        </div>

        <div className="lg:col-span-9">
          {products.length > 0 ? (
            <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {products.map((product) => (
                <ProductCard key={product._id.toString()} product={product} />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-6 py-16 text-center">
              <h2 className="text-base font-semibold text-slate-900">
                No matching apparel found
              </h2>
              <p className="mt-2 text-sm text-slate-500">
                Try clearing one of your active size, color, or price filters.
              </p>
              <Link
                href="/products"
                className="mt-6 inline-flex items-center rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                Reset All Filters
              </Link>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
