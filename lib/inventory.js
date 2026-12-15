import dbConnect from "@/lib/db";
import Product from "@/models/Product";
import InventoryLock from "@/models/InventoryLock";

export function escapeRegExp(str) {
    return String(str ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function cleanupExpiredLocks(now = new Date()) {
    try {
        await dbConnect();
        await InventoryLock.deleteMany({ expiresAt: { $lte: now } });
    } catch (err) {
        console.error("Failed to cleanup expired inventory locks:", err);
    }
}

export async function getActiveLocksMap(productIds, now = new Date()) {
    if (!productIds || productIds.length === 0) {
        return new Map();
    }
    await cleanupExpiredLocks(now);
    const locks = await InventoryLock.find({
        productId: { $in: productIds },
        expiresAt: { $gt: now },
    });

    const locksMap = new Map();
    for (const lock of locks) {
        const key = `${lock.productId}:${lock.sku}`;
        const current = locksMap.get(key) || 0;
        locksMap.set(key, current + lock.quantity);
    }
    return locksMap;
}

export function attachAvailableStock(product, locksMap) {
    const prodObj = product.toObject ? product.toObject() : { ...product };
    let totalAvailableStock = 0;

    prodObj.variants = (prodObj.variants || []).map((variant) => {
        const lockKey = `${prodObj._id}:${variant.sku}`;
        const lockedQty = locksMap.get(lockKey) || 0;
        const availableStock = Math.max(0, variant.stock - lockedQty);
        totalAvailableStock += availableStock;
        return {
            ...variant,
            availableStock,
        };
    });

    prodObj.totalAvailableStock = totalAvailableStock;
    prodObj.inStock = totalAvailableStock > 0;
    return prodObj;
}

export async function getProductsWithLiveStock(filters = {}) {
    await dbConnect();
    await cleanupExpiredLocks();

    const query = { isActive: true };

    if (filters.category) {
        query.category = filters.category;
    }

    if (filters.featured === true || filters.featured === "true") {
        query.featured = true;
    }

    if (filters.q) {
        const trimmedQ = String(filters.q).trim();
        if (trimmedQ) {
            const regex = new RegExp(escapeRegExp(trimmedQ), "i");
            query.$or = [{ name: regex }, { description: regex }, { category: regex }];
        }
    }

    let products = await Product.find(query).sort(filters.sort === "price-asc" ? { "variants.price": 1 } : filters.sort === "price-desc" ? { "variants.price": -1 } : { createdAt: -1 });

    const productIds = products.map((p) => p._id);
    const locksMap = await getActiveLocksMap(productIds);

    let processed = products.map((p) => attachAvailableStock(p, locksMap));

    if (filters.size) {
        processed = processed.filter((p) => p.variants.some((v) => v.size === filters.size && v.availableStock > 0));
    }

    if (filters.color) {
        processed = processed.filter((p) => p.variants.some((v) => v.color.toLowerCase() === filters.color.toLowerCase() && v.availableStock > 0));
    }

    if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
        const parsedMin = filters.minPrice !== undefined && filters.minPrice !== "" ? Number(filters.minPrice) : NaN;
        const parsedMax = filters.maxPrice !== undefined && filters.maxPrice !== "" ? Number(filters.maxPrice) : NaN;
        const min = Number.isFinite(parsedMin) ? parsedMin : 0;
        const max = Number.isFinite(parsedMax) ? parsedMax : Infinity;
        processed = processed.filter((p) => p.variants.some((v) => v.price >= min && v.price <= max));
    }

    if (filters.inStock === "true" || filters.inStock === true) {
        processed = processed.filter((p) => p.inStock);
    }

    return processed;
}

export async function getProductBySlugWithLiveStock(slug) {
    await dbConnect();
    await cleanupExpiredLocks();

    const product = await Product.findOne({ slug, isActive: true });
    if (!product) return null;

    const locksMap = await getActiveLocksMap([product._id]);
    return attachAvailableStock(product, locksMap);
}
