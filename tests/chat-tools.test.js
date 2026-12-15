import { describe, it, expect, vi } from 'vitest';
import {
  ALLOWED_CHAT_TOOLS,
  CHAT_TOOL_DEFINITIONS,
  escapeRegExp,
  normalizeCategory,
  searchProducts,
  getProductDetails,
  prepareAddToCart,
  getStorePolicies,
  executeChatTool,
} from '@/lib/chatTools';
import {
  FREE_SHIPPING_THRESHOLD_PAISE,
  SHIPPING_FEE_PAISE,
  GST_RATE_PERCENT,
} from '@/lib/pricing';

function makeCatalogFixtures() {
  return [
    {
      _id: '65f1a0000000000000000001',
      name: 'Relaxed Linen Camp Shirt',
      slug: 'relaxed-linen-camp-shirt',
      description: 'Breathable European flax linen camp-collar shirt.',
      category: 'Shirts',
      basePrice: 149900,
      images: ['https://images.unsplash.com/photo-1596755094514-f87e34085b2c'],
      featured: true,
      isActive: true,
      variants: [
        {
          sku: 'LIN-M-IVORY',
          size: 'M',
          color: 'Ivory White',
          colorHex: '#f8fafc',
          stock: 6,
          price: 149900,
        },
        {
          sku: 'LIN-M-SAGE',
          size: 'M',
          color: 'Sage Olive',
          colorHex: '#6b7f5e',
          stock: 4,
          price: 149900,
        },
        {
          sku: 'LIN-M-NAVY',
          size: 'M',
          color: 'Midnight Navy',
          colorHex: '#0f172a',
          stock: 2,
          price: 159900,
        },
        {
          sku: 'LIN-L-NAVY',
          size: 'L',
          color: 'Midnight Navy',
          colorHex: '#0f172a',
          stock: 5,
          price: 159900,
        },
      ],
    },
    {
      _id: '65f1a0000000000000000002',
      name: 'Heavyweight Supima Tee',
      slug: 'heavyweight-supima-tee',
      description: '240gsm combed Supima cotton crew neck t-shirt.',
      category: 'T-Shirts',
      basePrice: 99900,
      images: ['https://images.unsplash.com/photo-1521572163474-6864f9cf17ab'],
      featured: false,
      isActive: true,
      variants: [
        {
          sku: 'SUP-M-BLACK',
          size: 'M',
          color: 'Charcoal Black',
          colorHex: '#1e293b',
          stock: 8,
          price: 99900,
        },
        {
          sku: 'SUP-L-NAVY',
          size: 'L',
          color: 'Midnight Navy',
          colorHex: '#0f172a',
          stock: 5,
          price: 99900,
        },
      ],
    },
    {
      _id: '65f1a0000000000000000003',
      name: 'Oxford Button-Down Shirt',
      slug: 'oxford-button-down-shirt',
      description: 'Crisp cotton oxford weave button-down.',
      category: 'Shirts',
      basePrice: 179900,
      images: ['https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf'],
      featured: false,
      isActive: true,
      variants: [
        {
          sku: 'OXF-M-BLUE',
          size: 'M',
          color: 'Slate Blue',
          colorHex: '#475569',
          stock: 3,
          price: 179900,
        },
      ],
    },
    {
      _id: '65f1a0000000000000000004',
      name: 'Pleated Chino Trousers',
      slug: 'pleated-chino-trousers',
      description: 'Tailored cotton twill chinos with relaxed taper.',
      category: 'Trousers',
      basePrice: 219900,
      images: ['https://images.unsplash.com/photo-1473966968600-fa801b869a1a'],
      featured: false,
      isActive: true,
      variants: [
        {
          sku: 'CHN-32-NAVY',
          size: '32',
          color: 'Midnight Navy',
          colorHex: '#0f172a',
          stock: 7,
          price: 219900,
        },
      ],
    },
    {
      _id: '65f1a0000000000000000005',
      name: 'Poplin Resort Shirt',
      slug: 'poplin-resort-shirt',
      description: 'Lightweight cotton poplin shirt.',
      category: 'Shirts',
      basePrice: 129900,
      images: ['https://images.unsplash.com/photo-1598033129183-c4f50c736f10'],
      featured: false,
      isActive: true,
      variants: [
        {
          sku: 'POP-S-WHITE',
          size: 'S',
          color: 'Ivory White',
          colorHex: '#f8fafc',
          stock: 4,
          price: 129900,
        },
      ],
    },
    {
      _id: '65f1a0000000000000000006',
      name: 'Brushed Twill Overshirt',
      slug: 'brushed-twill-overshirt',
      description: 'Structured mid-weight layering overshirt.',
      category: 'Outerwear',
      basePrice: 279900,
      images: ['https://images.unsplash.com/photo-1591047139829-d91aecb6caea'],
      featured: false,
      isActive: true,
      variants: [
        {
          sku: 'OVR-M-OLIVE',
          size: 'M',
          color: 'Sage Olive',
          colorHex: '#6b7f5e',
          stock: 5,
          price: 279900,
        },
      ],
    },
  ];
}

function makeInventoryDeps(catalog, locksEntries = []) {
  const locksMap = new Map(locksEntries);
  const find = vi.fn().mockImplementation(async (query = {}) => {
    return catalog.filter((p) => {
      if (query.isActive !== undefined && p.isActive !== query.isActive) {
        return false;
      }
      if (query.category && p.category !== query.category) {
        return false;
      }
      if (Array.isArray(query.$or) && query.$or.length > 0) {
        return query.$or.some((cond) => {
          const [field, regex] = Object.entries(cond)[0];
          return regex instanceof RegExp && regex.test(String(p[field] || ''));
        });
      }
      return true;
    });
  });

  const findOne = vi.fn().mockImplementation(async (query = {}) => {
    return (
      catalog.find((p) => {
        if (query.isActive !== undefined && p.isActive !== query.isActive) {
          return false;
        }
        if (query._id && String(p._id) !== String(query._id)) {
          return false;
        }
        if (query.slug && p.slug !== query.slug) {
          return false;
        }
        if (query.name) {
          if (query.name instanceof RegExp && !query.name.test(p.name)) {
            return false;
          }
          if (typeof query.name === 'string' && p.name !== query.name) {
            return false;
          }
        }
        return true;
      }) || null
    );
  });

  return {
    connectFn: vi.fn().mockResolvedValue({}),
    cleanupLocksFn: vi.fn().mockResolvedValue(undefined),
    getLocksMapFn: vi.fn().mockResolvedValue(locksMap),
    ProductModel: { find, findOne },
  };
}

describe('lib/chatTools.js — 4-tool allowlist, live stock & policies', () => {
  it('exposes strictly 4 read/cart-intent tools with zero mutation tools', () => {
    expect(ALLOWED_CHAT_TOOLS).toEqual([
      'searchProducts',
      'getProductDetails',
      'prepareAddToCart',
      'getStorePolicies',
    ]);
    expect(ALLOWED_CHAT_TOOLS).toHaveLength(4);
    expect(CHAT_TOOL_DEFINITIONS).toHaveLength(4);
    const names = CHAT_TOOL_DEFINITIONS.map((d) => d.function?.name);
    expect(names).toEqual(ALLOWED_CHAT_TOOLS);
  });

  it('normalizes category aliases and escapes ReDoS regex metacharacters', () => {
    expect(normalizeCategory('shirt')).toBe('Shirts');
    expect(normalizeCategory('tee')).toBe('T-Shirts');
    expect(normalizeCategory('tshirt')).toBe('T-Shirts');
    expect(normalizeCategory('pants')).toBe('Trousers');
    expect(normalizeCategory('jacket')).toBe('Outerwear');
    expect(normalizeCategory('dress')).toBe('Dresses');

    expect(escapeRegExp('linen.*[test]+(1)?')).toBe(
      'linen\\.\\*\\[test\\]\\+\\(1\\)\\?'
    );
  });

  it('Test 1 (searchProducts): applies alias, substring color, case-insensitive size, rupee-to-paise, same-variant lock subtraction, ReDoS escaping, and 4-card cap', async () => {
    const catalog = makeCatalogFixtures();
    // Lock all 2 units of LIN-M-NAVY so only LIN-L-NAVY remains available in Midnight Navy
    const deps = makeInventoryDeps(catalog, [
      ['65f1a0000000000000000001:LIN-M-NAVY', 2],
    ]);
    const collector = { products: [], disambiguation: null, actions: [] };

    // Shirts under ₹1,500 -> converts 1500 INR to 150000 paise
    const under1500 = await searchProducts(
      { category: 'shirt', maxPriceInr: 1500 },
      collector,
      deps
    );
    expect(under1500.ok).toBe(true);
    expect(collector.products.map((p) => p.slug)).toEqual([
      'relaxed-linen-camp-shirt',
      'poplin-resort-shirt',
    ]);
    expect(collector.products[0]).toEqual({
      productId: '65f1a0000000000000000001',
      name: 'Relaxed Linen Camp Shirt',
      slug: 'relaxed-linen-camp-shirt',
      image: 'https://images.unsplash.com/photo-1596755094514-f87e34085b2c',
      minPrice: 149900,
      inStockVariants: [
        {
          sku: 'LIN-M-IVORY',
          size: 'M',
          color: 'Ivory White',
          colorHex: '#f8fafc',
          price: 149900,
          availableStock: 6,
        },
        {
          sku: 'LIN-M-SAGE',
          size: 'M',
          color: 'Sage Olive',
          colorHex: '#6b7f5e',
          price: 149900,
          availableStock: 4,
        },
        {
          sku: 'LIN-L-NAVY',
          size: 'L',
          color: 'Midnight Navy',
          colorHex: '#0f172a',
          price: 159900,
          availableStock: 5,
        },
      ],
    });

    // Same-variant check: tee has M Charcoal Black & L Midnight Navy; asking for M + navy must NOT match
    const collectorTee = { products: [], disambiguation: null, actions: [] };
    const teeMismatch = await searchProducts(
      { category: 'tee', size: 'm', color: 'navy' },
      collectorTee,
      deps
    );
    expect(teeMismatch.ok).toBe(true);
    expect(collectorTee.products).toHaveLength(0);

    // Asking for L + navy matches both Linen Camp Shirt (LIN-L-NAVY) and Supima Tee (SUP-L-NAVY)
    const collectorNavyL = { products: [], disambiguation: null, actions: [] };
    await searchProducts({ size: 'l', color: 'navy' }, collectorNavyL, deps);
    expect(collectorNavyL.products.map((p) => p.slug)).toEqual([
      'relaxed-linen-camp-shirt',
      'heavyweight-supima-tee',
    ]);

    // ReDoS metacharacters in q must be escaped and not match arbitrary strings
    const collectorRedos = { products: [], disambiguation: null, actions: [] };
    const redosRes = await searchProducts({ q: '.*[(invalid' }, collectorRedos, deps);
    expect(redosRes.ok).toBe(true);
    expect(collectorRedos.products).toHaveLength(0);

    // Broad search caps collector.products at 4 cards even when 6 products match
    const collectorCap = { products: [], disambiguation: null, actions: [] };
    await searchProducts({}, collectorCap, deps);
    expect(collectorCap.products).toHaveLength(4);
  });

  it('Test 2 (getProductDetails): resolves active product by slug or ObjectId with live availableStock and adds card metadata', async () => {
    const catalog = makeCatalogFixtures();
    const deps = makeInventoryDeps(catalog, [
      ['65f1a0000000000000000001:LIN-M-IVORY', 4],
    ]);

    const collectorBySlug = { products: [], disambiguation: null, actions: [] };
    const bySlug = await getProductDetails(
      { productIdOrSlug: 'relaxed-linen-camp-shirt' },
      collectorBySlug,
      deps
    );
    expect(bySlug.ok).toBe(true);
    expect(collectorBySlug.products).toHaveLength(1);
    const ivory = collectorBySlug.products[0].inStockVariants.find(
      (v) => v.sku === 'LIN-M-IVORY'
    );
    expect(ivory.availableStock).toBe(2);

    const collectorById = { products: [], disambiguation: null, actions: [] };
    const byId = await getProductDetails(
      { productIdOrSlug: '65f1a0000000000000000004' },
      collectorById,
      deps
    );
    expect(byId.ok).toBe(true);
    expect(collectorById.products[0].slug).toBe('pleated-chino-trousers');

    const missing = await getProductDetails(
      { productIdOrSlug: 'does-not-exist' },
      collectorById,
      deps
    );
    expect(missing.ok).toBe(false);
  });

  it('Test 3 (prepareAddToCart): ignores caller price, returns exact disambiguation shape for ambiguous size/color, and emits authoritative ADD_TO_CART when resolved', async () => {
    const catalog = makeCatalogFixtures();
    // Lock all 2 units of LIN-M-NAVY so only Ivory White & Sage Olive are available in Size M
    const deps = makeInventoryDeps(catalog, [
      ['65f1a0000000000000000001:LIN-M-NAVY', 2],
    ]);

    // Case A: Ambiguous Size M (Ivory White & Sage Olive both available)
    const collectorAmbig = { products: [], disambiguation: null, actions: [] };
    const ambigRes = await prepareAddToCart(
      {
        productIdOrSlug: 'relaxed-linen-camp-shirt',
        size: 'M',
        quantity: 2,
        price: 100, // tampered price must be ignored
        unitPrice: 100,
      },
      collectorAmbig,
      deps
    );

    expect(ambigRes.ok).toBe(false);
    expect(ambigRes.status).toBe('needs_disambiguation');
    expect(collectorAmbig.actions).toHaveLength(0);
    expect(collectorAmbig.disambiguation).toEqual({
      productId: '65f1a0000000000000000001',
      name: 'Relaxed Linen Camp Shirt',
      slug: 'relaxed-linen-camp-shirt',
      image: 'https://images.unsplash.com/photo-1596755094514-f87e34085b2c',
      quantity: 2,
      missingFields: ['color'],
      options: [
        {
          sku: 'LIN-M-IVORY',
          size: 'M',
          color: 'Ivory White',
          colorHex: '#f8fafc',
          unitPrice: 149900,
          availableStock: 6,
        },
        {
          sku: 'LIN-M-SAGE',
          size: 'M',
          color: 'Sage Olive',
          colorHex: '#6b7f5e',
          unitPrice: 149900,
          availableStock: 4,
        },
      ],
    });
    expect(
      collectorAmbig.disambiguation.options.every((opt) => opt.availableStock > 0)
    ).toBe(true);

    // Case B: Unique variant resolved (Size M + Sage Olive) with tampered price ignored
    const collectorResolved = { products: [], disambiguation: null, actions: [] };
    const resolvedRes = await prepareAddToCart(
      {
        productIdOrSlug: 'relaxed-linen-camp-shirt',
        size: 'm',
        color: 'sage',
        quantity: 2,
        unitPrice: 1,
      },
      collectorResolved,
      deps
    );

    expect(resolvedRes.ok).toBe(true);
    expect(collectorResolved.actions).toEqual([
      {
        type: 'ADD_TO_CART',
        payload: {
          productId: '65f1a0000000000000000001',
          sku: 'LIN-M-SAGE',
          name: 'Relaxed Linen Camp Shirt',
          slug: 'relaxed-linen-camp-shirt',
          image: 'https://images.unsplash.com/photo-1596755094514-f87e34085b2c',
          size: 'M',
          color: 'Sage Olive',
          colorHex: '#6b7f5e',
          unitPrice: 149900,
          availableStock: 4,
          quantity: 2,
        },
      },
    ]);
  });

  it('Test 4 (getStorePolicies): returns deterministic ATELIER shipping, GST, ETA, returns, and S-XXL / 28-36 size guidance', async () => {
    const collector = { products: [], disambiguation: null, actions: [] };
    const res = await getStorePolicies({ topic: 'all' }, collector);

    expect(res.ok).toBe(true);
    expect(res.policies.shipping.freeThresholdPaise).toBe(
      FREE_SHIPPING_THRESHOLD_PAISE
    );
    expect(res.policies.shipping.feePaise).toBe(SHIPPING_FEE_PAISE);
    expect(res.policies.shipping.eta).toMatch(/3.?5 business days/i);
    expect(res.policies.tax.gstRatePercent).toBe(GST_RATE_PERCENT);
    expect(res.policies.tax.inclusive).toBe(true);
    expect(res.policies.returns.windowDays).toBe(7);
    expect(res.policies.sizeGuide.tops).toMatch(/S.*XXL/i);
    expect(res.policies.sizeGuide.trousers).toMatch(/28.*36/);
  });

  it('Test 5 (executeChatTool allowlist): rejects unknown and mutation tools cleanly', async () => {
    const collector = { products: [], disambiguation: null, actions: [] };
    for (const forbidden of [
      'createOrder',
      'overridePrice',
      'applyCoupon',
      'updateOrderStatus',
      'lockInventory',
    ]) {
      const res = await executeChatTool(forbidden, {}, collector);
      expect(res.ok).toBe(false);
      expect(res.error).toMatch(/not allowed|unknown/i);
    }
    expect(collector.actions).toHaveLength(0);
  });
});
