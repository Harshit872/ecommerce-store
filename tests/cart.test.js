import { describe, it, expect } from 'vitest';
import { mergeCartItems } from '@/lib/cart';

function buildLookup(entries) {
  const map = new Map();
  for (const item of entries) {
    map.set(`${item.productId}:${item.sku}`, item);
  }
  return map;
}

describe('mergeCartItems', () => {
  it('combines matching (productId, sku) items from DB and guest carts', () => {
    const lookup = buildLookup([
      {
        productId: 'p1',
        sku: 'RLCS-WHT-M',
        name: 'Relaxed Linen Camp Shirt',
        slug: 'relaxed-linen-camp-shirt',
        image: '',
        size: 'M',
        color: 'Ivory White',
        colorHex: '#f8fafc',
        unitPrice: 189900,
        availableStock: 10,
      },
    ]);

    const result = mergeCartItems(
      [{ productId: 'p1', sku: 'RLCS-WHT-M', quantity: 2 }],
      [{ productId: 'p1', sku: 'RLCS-WHT-M', quantity: 3 }],
      lookup
    );

    expect(result.mergedRawItems).toEqual([
      { productId: 'p1', sku: 'RLCS-WHT-M', quantity: 5 },
    ]);
    expect(result.hydratedItems[0].unitPrice).toBe(189900);
    expect(result.notices).toEqual([]);
  });

  it('caps merged quantity at live availableStock and emits an adjustment notice', () => {
    const lookup = buildLookup([
      {
        productId: 'p1',
        sku: 'RLCS-OLV-M',
        name: 'Relaxed Linen Camp Shirt',
        slug: 'relaxed-linen-camp-shirt',
        image: '',
        size: 'M',
        color: 'Sage Olive',
        colorHex: '#64748b',
        unitPrice: 189900,
        availableStock: 4,
      },
    ]);

    const result = mergeCartItems(
      [{ productId: 'p1', sku: 'RLCS-OLV-M', quantity: 3 }],
      [{ productId: 'p1', sku: 'RLCS-OLV-M', quantity: 3 }],
      lookup
    );

    expect(result.mergedRawItems).toEqual([
      { productId: 'p1', sku: 'RLCS-OLV-M', quantity: 4 },
    ]);
    expect(result.notices.length).toBe(1);
    expect(result.notices[0]).toContain('from 6 to 4');
  });

  it('removes out-of-stock or missing variants with a removal notice', () => {
    const lookup = buildLookup([
      {
        productId: 'p2',
        sku: 'PTCT-NVY-34',
        name: 'Pleated Tailored Chino Trousers',
        slug: 'pleated-tailored-chino-trousers',
        image: '',
        size: '34',
        color: 'Midnight Navy',
        colorHex: '#1e293b',
        unitPrice: 249900,
        availableStock: 0,
      },
    ]);

    const result = mergeCartItems(
      [],
      [
        { productId: 'p2', sku: 'PTCT-NVY-34', quantity: 1 },
        { productId: 'p3', sku: 'UNKNOWN-SKU', quantity: 2 },
      ],
      lookup
    );

    expect(result.mergedRawItems).toEqual([]);
    expect(result.notices.length).toBe(2);
  });

  it('enforces MAX_ITEM_QTY (10) even when stock exceeds 10', () => {
    const lookup = buildLookup([
      {
        productId: 'p4',
        sku: 'HSCT-BLK-M',
        name: 'Heavyweight Supima Crew Tee',
        slug: 'heavyweight-supima-crew-tee',
        image: '',
        size: 'M',
        color: 'Charcoal Black',
        colorHex: '#0f172a',
        unitPrice: 99900,
        availableStock: 25,
      },
    ]);

    const result = mergeCartItems(
      [{ productId: 'p4', sku: 'HSCT-BLK-M', quantity: 7 }],
      [{ productId: 'p4', sku: 'HSCT-BLK-M', quantity: 6 }],
      lookup
    );

    expect(result.mergedRawItems[0].quantity).toBe(10);
    expect(result.notices[0]).toContain('from 13 to 10');
  });
});
