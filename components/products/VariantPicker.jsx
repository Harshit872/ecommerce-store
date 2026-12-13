'use client';

import { useMemo, useState } from 'react';
import { Check, Minus, Plus, ShoppingBag } from 'lucide-react';
import { formatINR } from '@/lib/utils';
import { useCart } from '@/components/providers/CartProvider';

export default function VariantPicker({ product }) {
  const { addItem } = useCart();
  const variants = useMemo(() => product.variants || [], [product.variants]);

  const initialVariant =
    variants.find((v) => v.availableStock > 0) || variants[0] || null;

  const [selectedColor, setSelectedColor] = useState(initialVariant?.color || '');
  const [selectedSize, setSelectedSize] = useState(initialVariant?.size || '');
  const [quantity, setQuantity] = useState(1);
  const [addedMessage, setAddedMessage] = useState('');

  const colors = useMemo(() => {
    const map = new Map();
    for (const v of variants) {
      if (!map.has(v.color)) {
        map.set(v.color, {
          color: v.color,
          colorHex: v.colorHex || '#0f172a',
          hasStock: variants.some(
            (item) => item.color === v.color && item.availableStock > 0
          ),
        });
      }
    }
    return Array.from(map.values());
  }, [variants]);

  const sizesForColor = useMemo(() => {
    const allSizes = Array.from(new Set(variants.map((v) => v.size)));
    return allSizes.map((size) => {
      const match = variants.find(
        (v) => v.color === selectedColor && v.size === size
      );
      return {
        size,
        variant: match || null,
        availableStock: match ? match.availableStock : 0,
      };
    });
  }, [variants, selectedColor]);

  const activeVariant = useMemo(() => {
    return (
      variants.find(
        (v) => v.color === selectedColor && v.size === selectedSize
      ) || null
    );
  }, [variants, selectedColor, selectedSize]);

  function handleColorSelect(color) {
    setSelectedColor(color);
    setAddedMessage('');
    const currentCombo = variants.find(
      (v) => v.color === color && v.size === selectedSize && v.availableStock > 0
    );
    if (!currentCombo) {
      const firstAvailable = variants.find(
        (v) => v.color === color && v.availableStock > 0
      );
      if (firstAvailable) {
        setSelectedSize(firstAvailable.size);
      }
    }
    setQuantity(1);
  }

  function handleSizeSelect(size) {
    setSelectedSize(size);
    setQuantity(1);
    setAddedMessage('');
  }

  async function handleAddToBag() {
    if (!activeVariant || activeVariant.availableStock <= 0) return;
    await addItem({
      productId: product._id,
      sku: activeVariant.sku,
      quantity,
      name: product.name,
      slug: product.slug,
      image: product.images?.[0] || '',
      size: activeVariant.size,
      color: activeVariant.color,
      colorHex: activeVariant.colorHex || '#0f172a',
      unitPrice: activeVariant.price,
      availableStock: activeVariant.availableStock,
    });
    setAddedMessage(
      `Added ${quantity} × ${product.name} (${activeVariant.color}, ${activeVariant.size}) to your bag.`
    );
  }

  const available = activeVariant?.availableStock ?? 0;
  const maxQty = Math.max(1, Math.min(10, available));
  const displayPrice = activeVariant?.price ?? product.basePrice;

  return (
    <div className="mt-6 space-y-6">
      {/* Price & GST */}
      <div>
        <div className="flex items-baseline gap-3">
          <span className="text-2xl font-semibold text-slate-900">
            {formatINR(displayPrice)}
          </span>
          {activeVariant && available === 0 && (
            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
              Out of Stock
            </span>
          )}
          {activeVariant && available > 0 && available <= 5 && (
            <span className="rounded bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
              Only {available} left
            </span>
          )}
          {activeVariant && available > 5 && (
            <span className="rounded bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
              In stock ({available} available)
            </span>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Inclusive of all taxes (12% GST) · Free shipping on orders ₹999+
        </p>
      </div>

      {/* Color Swatches */}
      <div>
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-700 uppercase tracking-wider">
            Color
          </span>
          <span className="font-medium text-slate-900">{selectedColor}</span>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-2.5">
          {colors.map(({ color, colorHex, hasStock }) => {
            const isSelected = selectedColor === color;
            return (
              <button
                key={color}
                type="button"
                onClick={() => handleColorSelect(color)}
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  isSelected
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : hasStock
                      ? 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                      : 'border-slate-200 bg-slate-50 text-slate-400'
                }`}
              >
                <span
                  className="h-3.5 w-3.5 rounded-full border border-slate-300"
                  style={{ backgroundColor: colorHex }}
                />
                {color}
              </button>
            );
          })}
        </div>
      </div>

      {/* Size Matrix */}
      <div>
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-700 uppercase tracking-wider">
            Size
          </span>
          {activeVariant && (
            <span className="text-slate-500">SKU: {activeVariant.sku}</span>
          )}
        </div>
        <div className="mt-2.5 grid grid-cols-4 gap-2 sm:grid-cols-6">
          {sizesForColor.map(({ size, variant, availableStock }) => {
            const isSelected = selectedSize === size;
            const disabled = !variant || availableStock <= 0;
            return (
              <button
                key={size}
                type="button"
                disabled={disabled}
                onClick={() => handleSizeSelect(size)}
                className={`rounded-lg border py-2.5 text-xs font-semibold transition ${
                  disabled
                    ? 'cursor-not-allowed border-slate-200 bg-slate-50 text-slate-300 line-through'
                    : isSelected
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-900 hover:border-slate-900'
                }`}
              >
                {size}
              </button>
            );
          })}
        </div>
      </div>

      {/* Quantity & Add to Bag */}
      <div className="flex flex-col gap-3 pt-2 sm:flex-row">
        <div className="inline-flex items-center justify-between rounded-lg border border-slate-300 px-3 py-2 sm:w-32">
          <button
            type="button"
            disabled={available <= 0 || quantity <= 1}
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            className="text-slate-600 hover:text-slate-900 disabled:opacity-30"
            aria-label="Decrease quantity"
          >
            <Minus className="h-4 w-4" />
          </button>
          <span className="text-sm font-semibold text-slate-900">
            {available > 0 ? quantity : 0}
          </span>
          <button
            type="button"
            disabled={available <= 0 || quantity >= maxQty}
            onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
            className="text-slate-600 hover:text-slate-900 disabled:opacity-30"
            aria-label="Increase quantity"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          disabled={!activeVariant || available <= 0}
          onClick={handleAddToBag}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-6 py-3 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          <ShoppingBag className="h-4 w-4" />
          {available > 0 ? 'Add to Bag' : 'Out of Stock'}
        </button>
      </div>

      {addedMessage && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
          <Check className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{addedMessage}</span>
        </div>
      )}
    </div>
  );
}
