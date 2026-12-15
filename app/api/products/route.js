import { NextResponse } from "next/server";
import { getProductsWithLiveStock } from "@/lib/inventory";

function parseRupeesToPaise(raw) {
    if (raw === null || raw === "") return undefined;
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 0) return undefined;
    return Math.round(num * 100);
}

export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url);
        const filters = {
            q: searchParams.get("q") || "",
            category: searchParams.get("category") || "",
            size: searchParams.get("size") || "",
            color: searchParams.get("color") || "",
            minPrice: parseRupeesToPaise(searchParams.get("minPrice")),
            maxPrice: parseRupeesToPaise(searchParams.get("maxPrice")),
            inStock: searchParams.get("inStock") || "",
            sort: searchParams.get("sort") || "",
            featured: searchParams.get("featured") || "",
        };

        const products = await getProductsWithLiveStock(filters);
        return NextResponse.json({ products }, { status: 200 });
    } catch (error) {
        console.error("GET /api/products error:", error);
        return NextResponse.json({ error: "Failed to fetch products" }, { status: 500 });
    }
}
