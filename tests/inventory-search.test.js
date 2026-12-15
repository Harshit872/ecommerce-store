import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/db', () => ({
  default: vi.fn().mockResolvedValue({}),
}));

const mockSort = vi.fn();
vi.mock('@/models/Product', () => ({
  default: {
    find: vi.fn(() => ({
      sort: mockSort,
    })),
  },
}));

vi.mock('@/models/InventoryLock', () => ({
  default: {
    deleteMany: vi.fn().mockResolvedValue({}),
    find: vi.fn().mockResolvedValue([]),
  },
}));

import * as inventory from '@/lib/inventory';
import Product from '@/models/Product';
import { GET } from '@/app/api/products/route';

function makeProducts() {
  return [
    {
      _id: 'p_free',
      name: 'Sample Tee',
      slug: 'sample-tee',
      description: 'Zero price sample',
      category: 'T-Shirts',
      isActive: true,
      variants: [
        { sku: 'FREE-M', size: 'M', color: 'White', price: 0, stock: 5 },
      ],
    },
    {
      _id: 'p_low',
      name: 'Basic Crew Tee',
      slug: 'basic-crew-tee',
      description: 'Everyday tee',
      category: 'T-Shirts',
      isActive: true,
      variants: [
        { sku: 'LOW-M', size: 'M', color: 'Black', price: 50000, stock: 5 },
      ],
    },
    {
      _id: 'p_mid',
      name: 'Linen (Shirt) Special',
      slug: 'linen-shirt-special',
      description: 'Breathable shirt',
      category: 'Shirts',
      isActive: true,
      variants: [
        { sku: 'MID-M', size: 'M', color: 'Ivory', price: 150000, stock: 5 },
      ],
    },
    {
      _id: 'p_high',
      name: 'Wool Trench Coat',
      slug: 'wool-trench-coat',
      description: 'Outerwear',
      category: 'Outerwear',
      isActive: true,
      variants: [
        { sku: 'HIGH-L', size: 'L', color: 'Camel', price: 450000, stock: 5 },
      ],
    },
  ];
}

describe('inventory search regex & price normalization (INT-03)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSort.mockResolvedValue(makeProducts());
  });

  it('Test 1: escapeRegExp escapes all regex metacharacters and handles nullish/empty inputs', () => {
    expect(typeof inventory.escapeRegExp).toBe('function');
    const meta = '.*+?^${}()|[]\\';
    const escaped = inventory.escapeRegExp(meta);
    expect(() => new RegExp(escaped, 'i')).not.toThrow();
    expect(new RegExp(`^${escaped}$`).test(meta)).toBe(true);
    expect(inventory.escapeRegExp(null)).toBe('');
    expect(inventory.escapeRegExp(undefined)).toBe('');
    expect(inventory.escapeRegExp('')).toBe('');
  });

  it('Test 2: getProductsWithLiveStock escapes metacharacters in filters.q without SyntaxError', async () => {
    const res = await inventory.getProductsWithLiveStock({
      q: '  (linen) [M]*?  ',
    });

    expect(Array.isArray(res)).toBe(true);
    expect(Product.find).toHaveBeenCalledTimes(1);
    const [query] = Product.find.mock.calls[0];
    expect(query.$or).toHaveLength(3);
    expect(query.$or[0].name).toBeInstanceOf(RegExp);
    expect(query.$or[0].name.flags).toBe('i');
    expect(query.$or[0].name.test('(linen) [M]*?')).toBe(true);
    expect(query.$or[0].name.test('linen M')).toBe(false);
  });

  it('Test 3: getProductsWithLiveStock respects maxPrice: 0 and falls back safely on NaN', async () => {
    const zeroMax = await inventory.getProductsWithLiveStock({ maxPrice: 0 });
    expect(zeroMax.map((p) => p._id)).toEqual(['p_free']);

    const nanBounds = await inventory.getProductsWithLiveStock({
      minPrice: 'not-a-number',
      maxPrice: 'invalid',
    });
    expect(nanBounds).toHaveLength(4);
  });

  it('Test 4: GET /api/products converts rupee minPrice/maxPrice (* 100) to paise and ignores negative/NaN bounds', async () => {
    const req = new Request(
      'http://localhost/api/products?minPrice=1000&maxPrice=2500&q=(shirt)'
    );
    const response = await GET(req);
    expect(response.status).toBe(200);
    const data = await response.json();

    // Only p_mid (150000 paise = ₹1,500) falls within ₹1,000..₹2,500 (100000..250000 paise)
    expect(data.products.map((p) => p._id)).toEqual(['p_mid']);
    const [query] = Product.find.mock.calls[0];
    expect(query.$or[0].name).toBeInstanceOf(RegExp);
    expect(query.$or[0].name.test('(shirt)')).toBe(true);

    // Negative or non-numeric bounds should be ignored (undefined)
    vi.clearAllMocks();
    mockSort.mockResolvedValue(makeProducts());
    const badPriceReq = new Request(
      'http://localhost/api/products?minPrice=-50&maxPrice=abc'
    );
    const badPriceRes = await GET(badPriceReq);
    expect(badPriceRes.status).toBe(200);
    const badPriceData = await badPriceRes.json();
    expect(badPriceData.products).toHaveLength(4);
  });
});
