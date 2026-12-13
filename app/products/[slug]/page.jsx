import Link from 'next/link';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { ChevronRight, RotateCcw, ShieldCheck, Truck } from 'lucide-react';
import { getProductBySlugWithLiveStock } from '@/lib/inventory';
import VariantPicker from '@/components/products/VariantPicker';

export const dynamic = 'force-dynamic';

export default async function ProductDetailPage({ params }) {
  const { slug } = await params;

  let product = null;
  try {
    product = await getProductBySlugWithLiveStock(slug);
  } catch (err) {
    console.error('ProductDetailPage load error:', err);
  }

  if (!product) {
    notFound();
  }

  const serializedProduct = {
    ...product,
    _id: product._id.toString(),
    createdAt: product.createdAt?.toISOString?.() || null,
    updatedAt: product.updatedAt?.toISOString?.() || null,
  };

  const heroImage =
    serializedProduct.images?.[0] ||
    'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=900&q=80';

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Breadcrumb */}
      <nav className="mb-8 flex items-center gap-1.5 text-xs text-slate-500">
        <Link href="/" className="hover:text-slate-900">
          Home
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <Link
          href={`/products?category=${encodeURIComponent(serializedProduct.category)}`}
          className="hover:text-slate-900"
        >
          {serializedProduct.category}
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="truncate font-medium text-slate-900">
          {serializedProduct.name}
        </span>
      </nav>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-14">
        {/* Product Photography */}
        <div className="lg:col-span-6">
          <div className="relative aspect-[3/4] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
            <Image
              src={heroImage}
              alt={serializedProduct.name}
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-cover object-center"
            />
          </div>
        </div>

        {/* Product Details & Variant Picker */}
        <div className="lg:col-span-6">
          <span className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
            {serializedProduct.category}
          </span>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
            {serializedProduct.name}
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-600">
            {serializedProduct.description}
          </p>

          <VariantPicker product={serializedProduct} />

          {/* Delivery & Returns Trust Cards */}
          <div className="mt-8 space-y-3 border-t border-slate-200 pt-6">
            <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <Truck className="mt-0.5 h-5 w-5 shrink-0 text-slate-900" />
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  Estimated Delivery: 3–5 Business Days
                </p>
                <p className="text-xs text-slate-500">
                  Dispatched within 24 hours · Free shipping on orders ₹999+ (₹79 flat below).
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <RotateCcw className="mt-0.5 h-5 w-5 shrink-0 text-slate-900" />
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  7-Day Easy Returns & Size Exchanges
                </p>
                <p className="text-xs text-slate-500">
                  Complimentary doorstep pickup for unworn items with original tags.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-slate-900" />
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  Live Stock & Secure Checkout
                </p>
                <p className="text-xs text-slate-500">
                  10-minute checkout reservation prevents overselling · Razorpay & COD supported.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
