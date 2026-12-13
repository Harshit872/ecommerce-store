import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, Sparkles } from 'lucide-react';
import { getProductsWithLiveStock } from '@/lib/inventory';
import ProductCard from '@/components/products/ProductCard';

export const dynamic = 'force-dynamic';

const CATEGORIES = [
  {
    name: 'Shirts',
    subtitle: 'Linen & Oxford',
    image:
      'https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=700&q=80',
  },
  {
    name: 'T-Shirts',
    subtitle: 'Supima Essentials',
    image:
      'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=700&q=80',
  },
  {
    name: 'Trousers',
    subtitle: 'Tailored Twill',
    image:
      'https://images.unsplash.com/photo-1624378439575-d8705ad7ae80?auto=format&fit=crop&w=700&q=80',
  },
  {
    name: 'Outerwear',
    subtitle: 'Structured Layers',
    image:
      'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=700&q=80',
  },
  {
    name: 'Dresses',
    subtitle: 'Organic Poplin',
    image:
      'https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=700&q=80',
  },
];

export default async function HomePage() {
  let featuredProducts = [];
  try {
    featuredProducts = await getProductsWithLiveStock({ featured: true });
  } catch (err) {
    console.error('HomePage featured products load error:', err);
  }

  return (
    <main className="bg-white">
      {/* Editorial Split Hero */}
      <section className="border-b border-slate-100 bg-slate-50/70">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-20">
          <div className="lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 shadow-2xs">
              <Sparkles className="h-3.5 w-3.5 text-slate-900" />
              <span>Free shipping ₹999+ · Code FIRST20 for 20% off</span>
            </div>

            <h1 className="mt-6 text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl lg:text-[3.25rem] lg:leading-[1.08]">
              Contemporary apparel, tailored for everyday rhythm.
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
              Breathable European linen, 240 GSM Supima cotton, and clean silhouettes built for modern wardrobes—with transparent INR pricing and live variant stock.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/products"
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-6 py-3 text-sm font-medium text-white transition hover:bg-slate-800"
              >
                Shop Collection
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/products?category=Shirts"
                className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-6 py-3 text-sm font-medium text-slate-900 transition hover:bg-slate-50"
              >
                Explore Linen Shirts
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm lg:aspect-[5/4]">
              <Image
                src="https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=1200&q=80"
                alt="ATELIER Contemporary Collection"
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover object-center"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 5-Category Entry Grid */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between">
          <div>
            <span className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
              Browse by Category
            </span>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
              Wardrobe Essentials
            </h2>
          </div>
          <Link
            href="/products"
            className="text-sm font-medium text-slate-700 underline underline-offset-4 hover:text-slate-900"
          >
            View all
          </Link>
        </div>

        <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {CATEGORIES.map((category) => (
            <Link
              key={category.name}
              href={`/products?category=${encodeURIComponent(category.name)}`}
              className="group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
            >
              <div className="relative aspect-[3/4] w-full">
                <Image
                  src={category.image}
                  alt={category.name}
                  fill
                  sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
                  className="object-cover object-center transition-transform duration-300 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-slate-950/10 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                  <p className="text-sm font-semibold">{category.name}</p>
                  <p className="text-[11px] text-slate-200">{category.subtitle}</p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured Apparel 4-Column Grid */}
      <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between border-t border-slate-100 pt-12">
          <div>
            <span className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
              Curated Selection
            </span>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
              Featured Apparel
            </h2>
          </div>
          <Link
            href="/products"
            className="text-sm font-medium text-slate-700 underline underline-offset-4 hover:text-slate-900"
          >
            Shop all pieces
          </Link>
        </div>

        {featuredProducts.length > 0 ? (
          <div className="mt-8 grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {featuredProducts.slice(0, 8).map((product) => (
              <ProductCard key={product._id.toString()} product={product} />
            ))}
          </div>
        ) : (
          <div className="mt-8 rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-6 py-12 text-center">
            <p className="text-sm text-slate-600">
              Featured products will appear here once the catalog is seeded (`npm run seed`).
            </p>
            <Link
              href="/products"
              className="mt-4 inline-flex items-center rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              Browse Catalog
            </Link>
          </div>
        )}
      </section>
    </main>
  );
}
