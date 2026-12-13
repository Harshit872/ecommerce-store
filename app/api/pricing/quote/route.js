import { NextResponse } from "next/server";
import { z } from "zod";
import { calculateOrderQuote } from "@/lib/pricing";

const quoteSchema = z.object({
    items: z
        .array(
            z.object({
                productId: z.string().min(1),
                sku: z.string().min(1),
                quantity: z.number().int().min(1).max(20),
            })
        )
        .min(1),
    couponCode: z.string().trim().optional(),
});

export async function POST(request) {
    try {
        const body = await request.json();
        const parsed = quoteSchema.safeParse(body);

        if (!parsed.success) {
            return NextResponse.json({ error: "Invalid quote payload", details: parsed.error.format() }, { status: 400 });
        }

        const { items, couponCode } = parsed.data;
        const quote = await calculateOrderQuote({ items, couponCode });

        return NextResponse.json(quote, { status: 200 });
    } catch (error) {
        console.error("POST /api/pricing/quote error:", error);
        return NextResponse.json({ error: error.message || "Failed to compute quote" }, { status: 400 });
    }
}
