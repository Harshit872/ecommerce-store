import { describe, it, expect } from "vitest";
import { formatINR, evaluateCouponDiscount, computePricingBreakdown } from "@/lib/pricing";
import { attachAvailableStock } from "@/lib/inventory";

describe("Pricing Engine Tests", () => {
    it("formats Indian Rupees correctly", () => {
        expect(formatINR(99900)).toContain("999");
        expect(formatINR(189900)).toContain("1,899");
        expect(formatINR(7900)).toContain("79");
    });

    it("computes shipping fee correctly based on free shipping threshold (₹999)", () => {
        // Below ₹999 -> ₹79 shipping
        const breakdownBelow = computePricingBreakdown({
            lineItems: [{ unitPrice: 89900, quantity: 1 }],
        });
        expect(breakdownBelow.shipping).toBe(7900);
        expect(breakdownBelow.total).toBe(89900 + 7900);

        // At or above ₹999 -> ₹0 shipping
        const breakdownAbove = computePricingBreakdown({
            lineItems: [{ unitPrice: 99900, quantity: 1 }],
        });
        expect(breakdownAbove.shipping).toBe(0);
        expect(breakdownAbove.total).toBe(99900);
    });

    it("triggers shipping fee if discount drops subtotal below ₹999", () => {
        const coupon = {
            isActive: true,
            discountValue: 20,
            discountValue_type: "percentage",
            minOrderValue: 99900,
        };
        // Subtotal 110000 -> 20% discount = 22000 -> post-discount 88000 (< 99900) -> shipping applies
        const breakdown = computePricingBreakdown({
            lineItems: [{ unitPrice: 110000, quantity: 1 }],
            coupon,
        });
        expect(breakdown.discount).toBe(22000);
        expect(breakdown.postDiscountSubtotal).toBe(88000);
        expect(breakdown.shipping).toBe(7900);
    });

    it("calculates inclusive GST correctly", () => {
        const breakdown = computePricingBreakdown({
            lineItems: [{ unitPrice: 11200, quantity: 1 }],
        });
        // 12% inclusive GST on 11200 = Math.round(11200 * 12 / 112) = 1200
        expect(breakdown.gst).toBe(1200);
    });

    it("evaluates coupon correctly with limits and min order value", () => {
        const coupon = {
            isActive: true,
            discountValue: 20,
            discountValue_type: "percentage",
            maxDiscount: 50000,
            minOrderValue: 99900,
            expiresAt: new Date(Date.now() + 86400000),
            usedCount: 5,
            maxUses: 100,
        };

        // Valid order >= 99900
        const resValid = evaluateCouponDiscount(coupon, 200000);
        expect(resValid.valid).toBe(true);
        expect(resValid.discountPaise).toBe(40000); // 20% of 200000

        // Capped by maxDiscount (50000)
        const resCapped = evaluateCouponDiscount(coupon, 400000);
        expect(resCapped.valid).toBe(true);
        expect(resCapped.discountPaise).toBe(50000);

        // Below minOrderValue
        const resMin = evaluateCouponDiscount(coupon, 50000);
        expect(resMin.valid).toBe(false);
    });

    it("subtracts active inventory locks from variant stock and clamps at 0", () => {
        const product = {
            _id: "prod-1",
            name: "Relaxed Linen Camp Shirt",
            variants: [
                { sku: "RLCS-WHT-M", size: "M", color: "Ivory White", stock: 5, price: 189900 },
                { sku: "RLCS-OLV-M", size: "M", color: "Sage Olive", stock: 2, price: 189900 },
            ],
        };
        const locksMap = new Map([
            ["prod-1:RLCS-WHT-M", 3],
            ["prod-1:RLCS-OLV-M", 4],
        ]);

        const result = attachAvailableStock(product, locksMap);
        expect(result.variants[0].availableStock).toBe(2);
        expect(result.variants[1].availableStock).toBe(0);
        expect(result.totalAvailableStock).toBe(2);
        expect(result.inStock).toBe(true);
    });
});
