import mongoose from 'mongoose';
import { z } from 'zod';
import dbConnect from '@/lib/db';
import Product from '@/models/Product';
import {
  cleanupExpiredLocks,
  getActiveLocksMap,
  attachAvailableStock,
} from '@/lib/inventory';
import {
  FREE_SHIPPING_THRESHOLD_PAISE,
  SHIPPING_FEE_PAISE,
  GST_RATE_PERCENT,
} from '@/lib/pricing';
import { formatINR } from '@/lib/utils';

export const ALLOWED_CHAT_TOOLS = [
  'searchProducts',
  'getProductDetails',
  'prepareAddToCart',
  'getStorePolicies',
];

const MAX_CARDS_PER_TURN = 4;

const CATEGORY_ALIASES = {
  shirt: 'Shirts',
  shirts: 'Shirts',
  tee: 'T-Shirts',
  tees: 'T-Shirts',
  tshirt: 'T-Shirts',
  tshirts: 'T-Shirts',
  't-shirt': 'T-Shirts',
  't-shirts': 'T-Shirts',
  pant: 'Trousers',
  pants: 'Trousers',
  trouser: 'Trousers',
  trousers: 'Trousers',
  chino: 'Trousers',
  chinos: 'Trousers',
  jacket: 'Outerwear',
  jackets: 'Outerwear',
  overshirt: 'Outerwear',
  overshirts: 'Outerwear',
  outerwear: 'Outerwear',
  dress: 'Dresses',
  dresses: 'Dresses',
};

export function escapeRegExp(str) {
  return String(str ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeCategory(input) {
  if (!input || typeof input !== 'string') return undefined;
  const trimmed = input.trim();
  if (!trimmed) return undefined;
  const alias = CATEGORY_ALIASES[trimmed.toLowerCase()];
  return alias || trimmed;
}

export const CHAT_TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'searchProducts',
      description:
        'Search live active ATELIER apparel inventory by keyword, category, size, color, and INR budget (in rupees).',
      parameters: {
        type: 'object',
        properties: {
          q: {
            type: 'string',
            description: 'Optional keyword search (e.g., linen, oxford, supima).',
          },
          category: {
            type: 'string',
            description:
              'Optional category (Shirts, T-Shirts, Trousers, Outerwear, Dresses).',
          },
          size: {
            type: 'string',
            description: 'Optional size filter (e.g., S, M, L, XL, XXL, 28-36).',
          },
          color: {
            type: 'string',
            description: 'Optional color keyword (e.g., navy, ivory, olive, black).',
          },
          minPriceInr: {
            type: 'number',
            description: 'Minimum price in Indian Rupees (INR), e.g., 1000.',
          },
          maxPriceInr: {
            type: 'number',
            description: 'Maximum price in Indian Rupees (INR), e.g., 1500 for ₹1,500.',
          },
          inStockOnly: {
            type: 'boolean',
            description: 'Defaults to true. Set false only if asked about sold-out items.',
          },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getProductDetails',
      description:
        'Fetch full live stock, variant sizes, colors, and INR prices for a single product by slug or product ID.',
      parameters: {
        type: 'object',
        properties: {
          productIdOrSlug: {
            type: 'string',
            description: 'Product slug or MongoDB ObjectId.',
          },
        },
        required: ['productIdOrSlug'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'prepareAddToCart',
      description:
        'Validate live stock for a specific product variant and either emit an ADD_TO_CART action or return in-stock options for size/color disambiguation.',
      parameters: {
        type: 'object',
        properties: {
          productIdOrSlug: {
            type: 'string',
            description: 'Product slug, ID, or exact name.',
          },
          sku: {
            type: 'string',
            description: 'Optional exact variant SKU.',
          },
          size: {
            type: 'string',
            description: 'Desired size (e.g., S, M, L, 32).',
          },
          color: {
            type: 'string',
            description: 'Desired color name or keyword (e.g., Ivory White, navy).',
          },
          quantity: {
            type: 'integer',
            description: 'Quantity to add (1 to 10, default 1).',
          },
        },
        required: ['productIdOrSlug'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getStorePolicies',
      description:
        'Get canonical ATELIER storefront policies for shipping fees, 12% GST-inclusive INR pricing, delivery ETA, 7-day returns, payments, and size guide.',
      parameters: {
        type: 'object',
        properties: {
          topic: {
            type: 'string',
            description: 'Optional topic: all, shipping, returns, sizing, pricing, or payments.',
          },
        },
        additionalProperties: false,
      },
    },
  },
];

const searchProductsSchema = z.object({
  q: z.string().trim().max(120).nullish(),
  category: z.string().trim().max(60).nullish(),
  size: z.string().trim().max(20).nullish(),
  color: z.string().trim().max(40).nullish(),
  minPriceInr: z.coerce.number().nonnegative().nullish(),
  maxPriceInr: z.coerce.number().nonnegative().nullish(),
  inStockOnly: z.boolean().nullish(),
});

const getProductDetailsSchema = z.object({
  productIdOrSlug: z.string().trim().min(1).max(120),
});

const prepareAddToCartSchema = z.object({
  productIdOrSlug: z.string().trim().min(1).max(120),
  sku: z.string().trim().max(60).nullish(),
  size: z.string().trim().max(20).nullish(),
  color: z.string().trim().max(40).nullish(),
  quantity: z.coerce.number().int().min(1).max(10).nullish(),
});

const getStorePoliciesSchema = z.object({
  topic: z.string().trim().max(40).nullish(),
});

async function resolveProductsQuery(queryBuilder) {
  let current = queryBuilder;
  if (current && typeof current.sort === 'function') {
    current = current.sort({ featured: -1, createdAt: -1 });
  }
  if (current && typeof current.lean === 'function') {
    current = current.lean();
  }
  return (await current) || [];
}

async function resolveSingleQuery(queryBuilder) {
  let current = queryBuilder;
  if (current && typeof current.lean === 'function') {
    current = current.lean();
  }
  return (await current) || null;
}

function toProductCard(product) {
  const inStockVariants = (product.variants || [])
    .filter((v) => v.availableStock > 0)
    .map((v) => ({
      sku: v.sku,
      size: v.size,
      color: v.color,
      colorHex: v.colorHex || '#0f172a',
      price: v.price,
      availableStock: v.availableStock,
    }));

  const minPrice =
    inStockVariants.length > 0
      ? Math.min(...inStockVariants.map((v) => v.price))
      : product.basePrice || 0;

  return {
    productId: String(product._id),
    name: product.name,
    slug: product.slug,
    image: product.images?.[0] || '',
    minPrice,
    inStockVariants,
  };
}

function pushProductCard(collector, product) {
  if (!collector || !Array.isArray(collector.products)) return;
  const card = toProductCard(product);
  const exists = collector.products.some((p) => p.productId === card.productId);
  if (!exists && collector.products.length < MAX_CARDS_PER_TURN) {
    collector.products.push(card);
  }
}

function toLlmProductSummary(product) {
  const rawInStock = (product.variants || []).filter(
    (v) => v.availableStock > 0
  );
  const minPrice =
    rawInStock.length > 0
      ? Math.min(...rawInStock.map((v) => v.price ?? product.basePrice ?? 0))
      : product.basePrice || 0;

  const inStockVariants = rawInStock.map((v) => ({
    sku: v.sku,
    size: v.size,
    color: v.color,
    priceFormatted: formatINR(v.price),
    availableStock: v.availableStock,
  }));

  return {
    name: product.name,
    slug: product.slug,
    category: product.category,
    description: String(product.description || '').slice(0, 120),
    startingPrice: formatINR(minPrice),
    inStockVariants: inStockVariants.slice(0, 12),
  };
}

async function resolveActiveProduct(productIdOrSlug, ProductModel) {
  const identifier = productIdOrSlug.trim();
  const isObjectId =
    /^[a-f\d]{24}$/i.test(identifier) &&
    mongoose.Types.ObjectId.isValid(identifier);

  let product = null;
  if (isObjectId) {
    product = await resolveSingleQuery(
      ProductModel.findOne({ _id: identifier, isActive: true })
    );
  }
  if (!product) {
    product = await resolveSingleQuery(
      ProductModel.findOne({ slug: identifier.toLowerCase(), isActive: true })
    );
  }
  if (!product) {
    const safeNameRegex = new RegExp(`^${escapeRegExp(identifier)}$`, 'i');
    product = await resolveSingleQuery(
      ProductModel.findOne({ name: safeNameRegex, isActive: true })
    );
  }
  return product;
}

export async function searchProducts(rawArgs = {}, collector = null, deps = {}) {
  const parsed = searchProductsSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues?.[0]?.message || 'Invalid search parameters',
    };
  }

  const {
    q,
    category,
    size,
    color,
    minPriceInr,
    maxPriceInr,
    inStockOnly,
  } = parsed.data;

  const {
    connectFn = dbConnect,
    cleanupLocksFn = cleanupExpiredLocks,
    getLocksMapFn = getActiveLocksMap,
    attachStockFn = attachAvailableStock,
    ProductModel = Product,
  } = deps;

  await connectFn();
  await cleanupLocksFn();

  const query = { isActive: true };
  const normalizedCategory = normalizeCategory(category);
  if (normalizedCategory) {
    query.category = normalizedCategory;
  }

  if (q) {
    const safeRegex = new RegExp(escapeRegExp(q), 'i');
    query.$or = [
      { name: safeRegex },
      { description: safeRegex },
      { category: safeRegex },
    ];
  }

  const products = await resolveProductsQuery(ProductModel.find(query));
  const productIds = products.map((p) => p._id);
  const locksMap = await getLocksMapFn(productIds);
  const enriched = products.map((p) => attachStockFn(p, locksMap));

  const requireInStock = inStockOnly !== false;
  const minPaise =
    typeof minPriceInr === 'number' && Number.isFinite(minPriceInr)
      ? Math.round(minPriceInr * 100)
      : 0;
  const maxPaise =
    typeof maxPriceInr === 'number' && Number.isFinite(maxPriceInr)
      ? Math.round(maxPriceInr * 100)
      : Infinity;
  const normalizedSize = size ? size.toLowerCase() : null;
  const normalizedColor = color ? color.toLowerCase() : null;

  const matched = enriched.filter((product) =>
    (product.variants || []).some((variant) => {
      if (requireInStock && variant.availableStock <= 0) return false;
      if (normalizedSize && String(variant.size || '').toLowerCase() !== normalizedSize) {
        return false;
      }
      if (
        normalizedColor &&
        !String(variant.color || '').toLowerCase().includes(normalizedColor)
      ) {
        return false;
      }
      if (variant.price < minPaise || variant.price > maxPaise) return false;
      return true;
    })
  );

  const topMatches = matched.slice(0, MAX_CARDS_PER_TURN);
  for (const product of topMatches) {
    pushProductCard(collector, product);
  }

  return {
    ok: true,
    count: matched.length,
    products: topMatches.map((product) => ({
      ...toLlmProductSummary(product),
      startingPrice: formatINR(toProductCard(product).minPrice),
    })),
  };
}

export async function getProductDetails(rawArgs = {}, collector = null, deps = {}) {
  const parsed = getProductDetailsSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues?.[0]?.message || 'Product identifier is required',
    };
  }

  const {
    connectFn = dbConnect,
    cleanupLocksFn = cleanupExpiredLocks,
    getLocksMapFn = getActiveLocksMap,
    attachStockFn = attachAvailableStock,
    ProductModel = Product,
  } = deps;

  await connectFn();
  await cleanupLocksFn();

  const productDoc = await resolveActiveProduct(
    parsed.data.productIdOrSlug,
    ProductModel
  );
  if (!productDoc) {
    return { ok: false, error: 'Product not found or currently unavailable.' };
  }

  const locksMap = await getLocksMapFn([productDoc._id]);
  const product = attachStockFn(productDoc, locksMap);

  pushProductCard(collector, product);

  return {
    ok: true,
    product: {
      ...toLlmProductSummary(product),
      startingPrice: formatINR(toProductCard(product).minPrice),
      inStock: product.inStock,
    },
  };
}

export async function prepareAddToCart(rawArgs = {}, collector = null, deps = {}) {
  const parsed = prepareAddToCartSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues?.[0]?.message || 'Invalid cart parameters',
    };
  }

  const { productIdOrSlug, sku, size, color, quantity } = parsed.data;
  const requestedQty = Math.max(1, Math.min(10, Number(quantity || 1)));

  const {
    connectFn = dbConnect,
    cleanupLocksFn = cleanupExpiredLocks,
    getLocksMapFn = getActiveLocksMap,
    attachStockFn = attachAvailableStock,
    ProductModel = Product,
  } = deps;

  await connectFn();
  await cleanupLocksFn();

  const productDoc = await resolveActiveProduct(productIdOrSlug, ProductModel);
  if (!productDoc) {
    return { ok: false, error: 'Product not found or currently unavailable.' };
  }

  const locksMap = await getLocksMapFn([productDoc._id]);
  const product = attachStockFn(productDoc, locksMap);
  const inStockVariants = (product.variants || []).filter(
    (v) => v.availableStock > 0
  );

  if (inStockVariants.length === 0) {
    return {
      ok: false,
      status: 'out_of_stock',
      message: `${product.name} is currently out of stock.`,
    };
  }

  let candidates = [];
  if (sku) {
    const skuLower = sku.toLowerCase();
    candidates = inStockVariants.filter(
      (v) => String(v.sku || '').toLowerCase() === skuLower
    );
  } else {
    candidates = inStockVariants.filter((v) => {
      if (size && String(v.size || '').toLowerCase() !== size.toLowerCase()) {
        return false;
      }
      if (
        color &&
        !String(v.color || '').toLowerCase().includes(color.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }

  const needsSelectionFallback = candidates.length === 0;
  if (needsSelectionFallback) {
    candidates = inStockVariants;
  }

  if (candidates.length === 1 && !needsSelectionFallback) {
    const variant = candidates[0];
    const finalQuantity = Math.min(requestedQty, variant.availableStock, 10);
    const action = {
      type: 'ADD_TO_CART',
      payload: {
        productId: String(product._id),
        sku: variant.sku,
        name: product.name,
        slug: product.slug,
        image: product.images?.[0] || '',
        size: variant.size,
        color: variant.color,
        colorHex: variant.colorHex || '#0f172a',
        unitPrice: variant.price,
        availableStock: variant.availableStock,
        quantity: finalQuantity,
      },
    };

    if (collector && Array.isArray(collector.actions)) {
      collector.actions.push(action);
    }

    return {
      ok: true,
      status: 'added_to_cart',
      item: {
        name: product.name,
        sku: variant.sku,
        size: variant.size,
        color: variant.color,
        unitPriceFormatted: formatINR(variant.price),
        availableStock: variant.availableStock,
        quantity: finalQuantity,
      },
    };
  }

  const distinctSizes = new Set(candidates.map((v) => v.size));
  const distinctColors = new Set(candidates.map((v) => v.color));
  const missingFields = [];
  if (!size || distinctSizes.size > 1 || needsSelectionFallback) {
    if (distinctSizes.size > 1 || !size) missingFields.push('size');
  }
  if (!color || distinctColors.size > 1 || needsSelectionFallback) {
    if (distinctColors.size > 1 || !color) missingFields.push('color');
  }
  if (missingFields.length === 0) {
    missingFields.push('size', 'color');
  }

  const options = candidates.map((v) => ({
    sku: v.sku,
    size: v.size,
    color: v.color,
    colorHex: v.colorHex || '#0f172a',
    unitPrice: v.price,
    availableStock: v.availableStock,
  }));

  if (collector) {
    collector.disambiguation = {
      productId: String(product._id),
      name: product.name,
      slug: product.slug,
      image: product.images?.[0] || '',
      quantity: requestedQty,
      missingFields,
      options,
    };
  }

  return {
    ok: false,
    status: 'needs_disambiguation',
    productName: product.name,
    missingFields,
    availableOptions: options.map((o) => ({
      sku: o.sku,
      size: o.size,
      color: o.color,
      unitPriceFormatted: formatINR(o.unitPrice),
      availableStock: o.availableStock,
    })),
  };
}

export async function getStorePolicies(rawArgs = {}) {
  const parsed = getStorePoliciesSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return {
      ok: false,
      error: 'Invalid policy topic',
    };
  }

  const policies = {
    brand: 'ATELIER',
    shipping: {
      freeThresholdPaise: FREE_SHIPPING_THRESHOLD_PAISE,
      freeThresholdFormatted: formatINR(FREE_SHIPPING_THRESHOLD_PAISE),
      feePaise: SHIPPING_FEE_PAISE,
      feeFormatted: formatINR(SHIPPING_FEE_PAISE),
      rule: `Free domestic India shipping on post-discount subtotals of ${formatINR(FREE_SHIPPING_THRESHOLD_PAISE)} or more; flat ${formatINR(SHIPPING_FEE_PAISE)} shipping below ${formatINR(FREE_SHIPPING_THRESHOLD_PAISE)}.`,
      dispatch: 'Dispatched within 24 hours',
      eta: '3–5 business days domestic India delivery',
    },
    tax: {
      gstRatePercent: GST_RATE_PERCENT,
      inclusive: true,
      currency: 'INR',
      rule: `All displayed prices are in INR (₹) and inclusive of ${GST_RATE_PERCENT}% GST.`,
    },
    returns: {
      windowDays: 7,
      pickup: 'Complimentary doorstep pickup for unworn items with original tags',
      rule: '7-day easy returns & size exchanges with complimentary doorstep pickup for unworn items with original tags.',
    },
    payments: {
      methods: ['Razorpay (UPI, Cards, Netbanking)', 'Cash on Delivery (COD)'],
      inventoryReservationMinutes: 10,
      rule: '10-minute checkout inventory reservation prevents overselling once checkout begins.',
    },
    sizeGuide: {
      tops: 'Tops, Shirts, T-Shirts, Outerwear & Dresses (S–XXL): S (38" chest), M (40" chest), L (42" chest), XL (44" chest), XXL (46" chest).',
      trousers:
        'Trousers & Chinos (28–36 waist): Waist in inches (28, 30, 32, 34, 36) with relaxed tapered fit.',
      note: 'Individual styles stock specific size runs — check live in-stock variants on each item.',
    },
  };

  return {
    ok: true,
    topic: parsed.data.topic || 'all',
    policies,
  };
}

export async function executeChatTool(
  toolName,
  rawArgs = {},
  collector = { products: [], disambiguation: null, actions: [] },
  deps = {}
) {
  if (!ALLOWED_CHAT_TOOLS.includes(toolName)) {
    return {
      ok: false,
      error: `Tool '${String(toolName || '')}' is not allowed.`,
    };
  }

  if (rawArgs && rawArgs.__parseError) {
    return {
      ok: false,
      error: 'Invalid JSON tool arguments.',
    };
  }

  switch (toolName) {
    case 'searchProducts':
      return searchProducts(rawArgs, collector, deps);
    case 'getProductDetails':
      return getProductDetails(rawArgs, collector, deps);
    case 'prepareAddToCart':
      return prepareAddToCart(rawArgs, collector, deps);
    case 'getStorePolicies':
      return getStorePolicies(rawArgs, collector, deps);
    default:
      return {
        ok: false,
        error: `Tool '${String(toolName || '')}' is not allowed.`,
      };
  }
}
