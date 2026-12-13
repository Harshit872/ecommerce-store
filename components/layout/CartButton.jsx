'use client';

import { ShoppingBag } from 'lucide-react';
import { useCart } from '@/components/providers/CartProvider';

export default function CartButton() {
  const { itemCount, openDrawer } = useCart();

  return (
    <button
      type="button"
      onClick={openDrawer}
      className="relative flex items-center justify-center rounded-full border border-slate-200 p-2 text-slate-700 transition-colors hover:bg-slate-50"
      aria-label="Shopping Bag"
    >
      <ShoppingBag className="h-5 w-5" />
      <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-slate-900 px-1 text-[10px] font-bold text-white">
        {itemCount}
      </span>
    </button>
  );
}
