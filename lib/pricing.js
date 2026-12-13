import dbConnect from "@/lib/db";
import Product from "@/models/Product";
import Coupon from "@/models/Coupon";
import { formatINR } from "@/lib/utils";

export { formatINR };

export const FREE_SHIPPING_THRESHOLD_PAISE = 99900;
export const SHIPPING_FEE_PAISE = 7900;
export const GST_RATE_PERCENT = 12;

export function evaluateCouponDiscount(coupon, subtotalPaise, now = new Date()) {
    if (!coupon || !coupon.isActive) {
        return { valid: false, reason: "Coupon is invalid or inactive", discountPaise: 0 };
    }
    if (coupon.expiresAt && new Date(coupon.expiresAt) <= now) {
        return { valid: false, reason: "Coupon has expired", discountPaise: 0 };
    }
    if (coupon.maxUses && coupon.usedCount >= coupon.maxUses) {
        return { valid: false, reason: "Coupon usage limit reached", discountPaise: 0 };
    }
    if (coupon.minOrderValue && subtotalPaise < coupon.minOrderValue) {
        return {
            valid: false,
            reason: `Minimum order value of ${formatINR(coupon.minOrderValue)} required`,
            discountPaise: 0,
        };
    }

    let discount = 0;
    if (coupon.discountValue_type === "percentage" || coupon.discountType === "percentage") {
        const rate = coupon.discountValue || 0;
        discount = Math.round((subtotalPaise * rate) / 100);
        if (coupon.maxDiscount && discount > coupon.maxDiscount) {
            discount = coupon.maxDiscount;
        }
    } else {
        // flat amount in paise
        discount = coupon.discountValue || 0;
    }

    discount = Math.min(discount, subtotalPaise);
    return { valid: true, discountPaise: discount };
}

export function computePricingBreakdown({ lineItems, coupon = null, now = new Date() }) {
    const subtotal = lineItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    const couponResult = coupon ? evaluateCouponDiscount(coupon, subtotal, now) : { valid: false, discountPaise: 0 };
    const discount = couponResult.discountPaise;
    const postDiscountSubtotal = Math.max(0, subtotal - discount);

    // Inclusive GST breakdown: GST = postDiscountSubtotal * 12 / 112
    const gst = Math.round((postDiscountSubtotal * GST_RATE_PERCENT) / (100 + GST_RATE_PERCENT));

    const shipping = postDiscountSubtotal === 0 ? 0 : postDiscountSubtotal >= FREE_SHIPPING_THRESHOLD_PAISE ? 0 : SHIPPING_FEE_PAISE;
    const total = postDiscountSubtotal + shipping;
    const freeShippingRemaining = Math.max(0, FREE_SHIPPING_THRESHOLD_PAISE - postDiscountSubtotal);

    return {
        subtotal,
        discount,
        postDiscountSubtotal,
        gst,
        shipping,
        total,
        freeShippingRemaining,
        couponValid: couponResult.valid,
        couponReason: couponResult.reason,
    };
}

export async function calculateOrderQuote({ items, couponCode }) {
    await dbConnect();

    const resolvedItems = [];
    for (const item of items) {
        const product = await Product.findById(item.productId);
        if (!product || !product.isActive) {
            throw new Error(`Product not found or inactive: ${item.productId}`);
        }
        const variant = product.variants.find((v) => v.sku === item.sku);
        if (!variant) {
            throw new Error(`Variant SKU not found: ${item.sku}`);
        }
        resolvedItems.push({
            productId: product._id.toString(),
            name: product.name,
            slug: product.slug,
            image: product.images?.[0] || "",
            sku: variant.sku,
            size: variant.size,
            color: variant.color,
            unitPrice: variant.price, // Authoritative price from DB
            quantity: item.quantity,
        });
    }

    let couponDoc = null;
    if (couponCode) {
        couponDoc = await Coupon.findOne({ code: couponCode.toUpperCase().trim() });
    }

    const pricing = computePricingBreakdown({ lineItems: resolvedItems, coupon: couponDoc });

    return {
        items: resolvedItems,
        pricing,
        coupon: couponDoc ? { code: couponDoc.code, discountValue: couponDoc.discountValue, type: couponDoc.discountType || couponDoc.discountValue_type } : null,
    };
}
