import { describe, it, expect } from 'vitest';
import {
  LOW_STOCK_THRESHOLD,
  PRODUCT_CATEGORIES,
  rupeesToPaise,
  paiseToRupees,
  slugifyProductName,
  findDuplicateSkus,
  extractLowStockVariants,
  generateVariantMatrix,
  adminProductSchema,
} from '@/lib/adminProducts';

describe('INR rupee/paise conversion and slug helpers', () => {
  it('converts INR rupees to integer paise and back accurately', () => {
    expect(rupeesToPaise('1499.5')).toBe(149950);
    expect(rupeesToPaise(999)).toBe(99900);
    expect(rupeesToPaise('')).toBe(0);
    expect(paiseToRupees(149950)).toBe(1499.5);
    expect(paiseToRupees(99900)).toBe(999);
  });

  it('slugifies product names into clean lowercase URL slugs', () => {
    expect(slugifyProductName('  Atelier Oxford Linen Shirt!  ')).toBe(
      'atelier-oxford-linen-shirt'
    );
    expect(slugifyProductName('Heavyweight Tee — 240 GSM')).toBe(
      'heavyweight-tee-240-gsm'
    );
  });

  it('exposes canonical threshold and category list', () => {
    expect(LOW_STOCK_THRESHOLD).toBe(5);
    expect(PRODUCT_CATEGORIES).toEqual([
      'Shirts',
      'T-Shirts',
      'Trousers',
      'Outerwear',
      'Dresses',
    ]);
  });
});

describe('findDuplicateSkus', () => {
  it('flags duplicate SKUs case-insensitively and ignores whitespace', () => {
    const duplicates = findDuplicateSkus([
      { sku: 'AT-SH-M-NVY' },
      { sku: ' at-sh-m-nvy ' },
      { sku: 'AT-SH-L-NVY' },
    ]);
    expect(duplicates).toEqual(['AT-SH-M-NVY']);
  });

  it('returns empty array when all SKUs are distinct', () => {
    expect(
      findDuplicateSkus([
        { sku: 'AT-SH-S-NVY' },
        { sku: 'AT-SH-M-NVY' },
        { sku: 'AT-SH-L-NVY' },
      ])
    ).toEqual([]);
  });
});

describe('extractLowStockVariants', () => {
  const sampleProducts = [
    {
      _id: 'prod_1',
      name: 'Oxford Shirt',
      slug: 'oxford-shirt',
      isActive: true,
      variants: [
        { sku: 'OX-M-NVY', size: 'M', color: 'Navy', colorHex: '#1e293b', stock: 3 },
        { sku: 'OX-S-NVY', size: 'S', color: 'Navy', colorHex: '#1e293b', stock: 0 },
        { sku: 'OX-L-NVY', size: 'L', color: 'Navy', colorHex: '#1e293b', stock: 12 },
        { sku: 'OX-XL-NVY', size: 'XL', color: 'Navy', colorHex: '#1e293b', stock: 5 },
      ],
    },
    {
      _id: 'prod_archived',
      name: 'Archived Jacket',
      slug: 'archived-jacket',
      isActive: false,
      variants: [{ sku: 'AJ-M-BLK', size: 'M', color: 'Black', stock: 0 }],
    },
  ];

  it('extracts <= threshold variants from active products, classifies 0 vs 1-5, excludes > 5, and sorts ascending', () => {
    const alerts = extractLowStockVariants(sampleProducts, 5);
    expect(alerts).toHaveLength(3);
    expect(alerts.map((a) => ({ sku: a.sku, stock: a.stock, status: a.status }))).toEqual([
      { sku: 'OX-S-NVY', stock: 0, status: 'out_of_stock' },
      { sku: 'OX-M-NVY', stock: 3, status: 'low_stock' },
      { sku: 'OX-XL-NVY', stock: 5, status: 'low_stock' },
    ]);
  });
});

describe('generateVariantMatrix & adminProductSchema', () => {
  it('generates cartesian Size x Color rows with unique SKUs, defaultStock, and defaultPriceRupees', () => {
    const rows = generateVariantMatrix({
      sizesInput: 'S, M',
      colorsInput: 'Black, Ivory',
      skuPrefix: 'AT-OX',
      defaultStock: 8,
      defaultPriceRupees: 1999,
    });

    expect(rows).toHaveLength(4);
    expect(rows[0]).toEqual({
      size: 'S',
      color: 'Black',
      colorHex: '#0f172a',
      sku: 'AT-OX-S-BLK',
      stock: 8,
      priceRupees: 1999,
    });
    expect(new Set(rows.map((r) => r.sku)).size).toBe(4);
  });

  it('validates product payload with integer paise prices and rejects invalid values', () => {
    const valid = adminProductSchema.safeParse({
      name: 'Oxford Shirt',
      slug: 'oxford-shirt',
      category: 'Shirts',
      description: 'Crisp cotton oxford weave.',
      basePrice: 199900,
      images: ['https://images.unsplash.com/photo-1596755094514-f87e34085b2c'],
      featured: false,
      isActive: true,
      variants: [
        {
          sku: 'OX-M-NVY',
          size: 'M',
          color: 'Navy',
          colorHex: '#1e293b',
          stock: 10,
          price: 199900,
        },
      ],
    });
    expect(valid.success).toBe(true);

    const invalid = adminProductSchema.safeParse({
      name: '',
      slug: 'bad',
      category: 'Shirts',
      description: '',
      basePrice: -10,
      images: [],
      variants: [],
    });
    expect(invalid.success).toBe(false);
  });
});
