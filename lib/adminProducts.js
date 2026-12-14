import { z } from 'zod';

export const LOW_STOCK_THRESHOLD = 5;

export const PRODUCT_CATEGORIES = [
  'Shirts',
  'T-Shirts',
  'Trousers',
  'Outerwear',
  'Dresses',
];

const COLOR_PRESETS = {
  black: { hex: '#0f172a', code: 'BLK' },
  white: { hex: '#ffffff', code: 'WHT' },
  navy: { hex: '#1e293b', code: 'NVY' },
  beige: { hex: '#d6c7b2', code: 'BGE' },
  olive: { hex: '#556b2f', code: 'OLV' },
  charcoal: { hex: '#334155', code: 'CHR' },
  ivory: { hex: '#faf8f5', code: 'IVR' },
  sage: { hex: '#84a98c', code: 'SGE' },
  terracotta: { hex: '#c26d53', code: 'TER' },
  burgundy: { hex: '#6b1d2f', code: 'BRG' },
  slate: { hex: '#64748b', code: 'SLT' },
};

/**
 * Convert an INR rupee amount (number or string) to integer paise.
 */
export function rupeesToPaise(rupees) {
  const num = Number(rupees || 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

/**
 * Convert integer paise to INR rupees (max 2 decimal places).
 */
export function paiseToRupees(paise) {
  const num = Number(paise || 0);
  if (!Number.isFinite(num)) return 0;
  return Number((num / 100).toFixed(2));
}

/**
 * Convert a product name into a clean lowercase URL slug.
 */
export function slugifyProductName(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Return duplicate SKU strings found in a variant array (case-insensitive, trimmed).
 */
export function findDuplicateSkus(variants = []) {
  const seen = new Set();
  const duplicates = new Set();

  for (const variant of variants) {
    const raw = String(variant?.sku || '').trim();
    if (!raw) continue;
    const normalized = raw.toUpperCase();
    if (seen.has(normalized)) {
      duplicates.add(normalized);
    } else {
      seen.add(normalized);
    }
  }

  return Array.from(duplicates);
}

/**
 * Extract active product variants at or below the low-stock threshold, sorted ascending by stock.
 */
export function extractLowStockVariants(
  products = [],
  threshold = LOW_STOCK_THRESHOLD
) {
  const alerts = [];

  for (const product of products) {
    if (product?.isActive === false) continue;
    const variants = Array.isArray(product?.variants) ? product.variants : [];

    for (const variant of variants) {
      const stock = Number(variant?.stock ?? 0);
      if (stock <= threshold) {
        alerts.push({
          productId: String(product._id),
          productName: product.name,
          slug: product.slug,
          sku: variant.sku,
          size: variant.size,
          color: variant.color,
          colorHex: variant.colorHex || '#0f172a',
          stock,
          status: stock === 0 ? 'out_of_stock' : 'low_stock',
        });
      }
    }
  }

  return alerts.sort((a, b) => a.stock - b.stock);
}

function buildTokenCode(value, fallback) {
  const cleaned = String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  return (cleaned.slice(0, 3) || fallback).toUpperCase();
}

/**
 * Generate a cartesian Size x Color variant matrix with unique suggested SKUs.
 */
export function generateVariantMatrix({
  sizesInput,
  colorsInput,
  skuPrefix = 'ATL',
  defaultStock = 10,
  defaultPriceRupees = 999,
}) {
  const sizes = String(sizesInput || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const colors = String(colorsInput || '')
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);

  const prefix =
    String(skuPrefix || 'ATL')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'ATL';

  const parsedStock = Math.max(0, Math.round(Number(defaultStock) || 0));
  const parsedPrice = Math.max(0, Number(defaultPriceRupees) || 0);

  const usedSkus = new Set();
  const rows = [];

  for (const size of sizes) {
    const sizeCode = buildTokenCode(size, 'SZ');

    for (const color of colors) {
      const preset = COLOR_PRESETS[color.toLowerCase()];
      const colorHex = preset?.hex || '#0f172a';
      const colorCode = preset?.code || buildTokenCode(color, 'CLR');

      const baseSku = `${prefix}-${sizeCode}-${colorCode}`;
      let candidateSku = baseSku;
      let suffix = 2;
      while (usedSkus.has(candidateSku)) {
        candidateSku = `${baseSku}-${suffix}`;
        suffix += 1;
      }
      usedSkus.add(candidateSku);

      rows.push({
        size,
        color,
        colorHex,
        sku: candidateSku,
        stock: parsedStock,
        priceRupees: parsedPrice,
      });
    }
  }

  return rows;
}

export const variantSchema = z.object({
  sku: z
    .string({ error: 'SKU is required' })
    .trim()
    .min(1, { error: 'SKU is required' }),
  size: z
    .string({ error: 'Size is required' })
    .trim()
    .min(1, { error: 'Size is required' }),
  color: z
    .string({ error: 'Color is required' })
    .trim()
    .min(1, { error: 'Color is required' }),
  colorHex: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, {
      error: 'Color hex must be a 6-digit hex code',
    })
    .default('#0f172a'),
  stock: z
    .number({ error: 'Stock must be a number' })
    .int({ error: 'Stock must be a whole number' })
    .min(0, { error: 'Stock cannot be negative' }),
  price: z
    .number({ error: 'Variant price must be a number' })
    .int({ error: 'Variant price must be integer paise' })
    .min(0, { error: 'Variant price cannot be negative' }),
});

export const adminProductSchema = z.object({
  name: z
    .string({ error: 'Product name is required' })
    .trim()
    .min(2, { error: 'Product name must be at least 2 characters' }),
  slug: z
    .string({ error: 'Slug is required' })
    .trim()
    .min(2, { error: 'Slug must be at least 2 characters' })
    .transform((val) => slugifyProductName(val))
    .refine((val) => /^[a-z0-9-]+$/.test(val) && val.length >= 2, {
      error: 'Slug must contain lowercase letters, numbers, and hyphens',
    }),
  category: z.enum(PRODUCT_CATEGORIES, {
    error: 'Select a valid product category',
  }),
  description: z
    .string({ error: 'Description is required' })
    .trim()
    .min(5, { error: 'Description must be at least 5 characters' }),
  basePrice: z
    .number({ error: 'Base price must be a number' })
    .int({ error: 'Base price must be integer paise' })
    .min(0, { error: 'Base price cannot be negative' }),
  images: z
    .array(
      z
        .string()
        .trim()
        .min(1, { error: 'Image URL cannot be empty' })
        .refine(
          (u) =>
            u.startsWith('http://') ||
            u.startsWith('https://') ||
            u.startsWith('/'),
          { error: 'Image URL must start with http://, https://, or /' }
        )
    )
    .default([]),
  featured: z.boolean().default(false),
  isActive: z.boolean().default(true),
  variants: z
    .array(variantSchema)
    .min(1, { error: 'At least one variant is required' }),
});

export const restockVariantSchema = z.object({
  restock: z.object({
    sku: z
      .string({ error: 'SKU is required' })
      .trim()
      .min(1, { error: 'SKU is required' }),
    stock: z
      .number({ error: 'Stock must be a number' })
      .int({ error: 'Stock must be a whole number' })
      .min(0, { error: 'Stock cannot be negative' }),
  }),
});
