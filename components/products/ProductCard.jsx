import Link from "next/link";
import Image from "next/image";
import { formatINR } from "@/lib/utils";

export default function ProductCard({ product }) {
  const displayName = product.name || product.title;
  const minPrice = product.variants?.length
    ? Math.min(...product.variants.map((v) => v.price))
    : product.basePrice || 0;

  const colorMap = new Map();
  for (const variant of product.variants || []) {
    if (variant.color && !colorMap.has(variant.color)) {
      colorMap.set(variant.color, variant.colorHex || variant.color.toLowerCase());
    }
  }
  const colors = Array.from(colorMap.entries());

  return (
    <Link href={`/products/${product.slug}`} className="group block">
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
        <Image
          src={
            product.images?.[0] ||
            "https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=800&q=80"
          }
          alt={displayName}
          fill
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 33vw, 25vw"
          className="object-cover object-center transition-transform duration-300 group-hover:scale-105"
        />

        {!product.inStock ? (
          <div className="absolute top-3 left-3 rounded bg-slate-900/80 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur">
            Sold Out
          </div>
        ) : product.totalAvailableStock <= 5 ? (
          <div className="absolute top-3 left-3 rounded bg-amber-500/90 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur">
            Low Stock ({product.totalAvailableStock})
          </div>
        ) : null}
      </div>

      <div className="mt-4 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            {product.category}
          </span>
          <h3 className="truncate text-sm font-medium text-slate-900 group-hover:underline">
            {displayName}
          </h3>
        </div>
        <p className="shrink-0 text-sm font-bold text-slate-900">{formatINR(minPrice)}</p>
      </div>

      {colors.length > 0 && (
        <div className="mt-2 flex items-center gap-1.5">
          {colors.slice(0, 4).map(([color, hex]) => (
            <span
              key={color}
              className="h-3 w-3 rounded-full border border-slate-300 shadow-2xs"
              style={{ backgroundColor: hex }}
              title={color}
            />
          ))}
          {colors.length > 4 && (
            <span className="text-[10px] text-slate-400">+{colors.length - 4}</span>
          )}
        </div>
      )}
    </Link>
  );
}
