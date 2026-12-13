import { NextResponse } from "next/server";
import { getProductsWithLiveStock } from "@/lib/inventory";

export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url);
        const filters = {
            q: searchParams.get("q") || "",
            category: searchParams.get("category") || "",
            size: searchParams.get("size") || "",
            color: searchParams.get("color") || "",
            minPrice: searchParams.get("minPrice") ? Number(searchParams.get("minPrice")) : undefined,
            maxPrice: searchParams.get("maxPrice") ? Number(searchParams.get("maxPrice")) : undefined,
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
