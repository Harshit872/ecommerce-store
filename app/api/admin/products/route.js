import { NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db';
import Product from '@/models/Product';
import { requireAdminSession } from '@/lib/adminAuth';
import { adminProductSchema, findDuplicateSkus } from '@/lib/adminProducts';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function GET(request) {
  try {
    const { errorResponse } = await requireAdminSession();
    if (errorResponse) return errorResponse;

    await dbConnect();

    const { searchParams } = new URL(request.url);
    const status = (searchParams.get('status') || 'all').toLowerCase();
    const q = (searchParams.get('q') || '').trim();

    const filter = {};
    if (status === 'active') {
      filter.isActive = { $ne: false };
    } else if (status === 'archived') {
      filter.isActive = false;
    }

    if (q) {
      const regex = new RegExp(escapeRegex(q), 'i');
      filter.$or = [
        { name: regex },
        { slug: regex },
        { category: regex },
        { 'variants.sku': regex },
      ];
    }

    const products = await Product.find(filter).sort({ createdAt: -1 }).lean();
    return NextResponse.json({ products });
  } catch (error) {
    console.error('GET /api/admin/products error:', error);
    return NextResponse.json(
      { error: 'Failed to load admin product catalog' },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const { errorResponse } = await requireAdminSession();
    if (errorResponse) return errorResponse;

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const parsed = adminProductSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues?.[0]?.message || 'Invalid product payload',
          details: parsed.error.format(),
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const duplicateSkus = findDuplicateSkus(data.variants);
    if (duplicateSkus.length > 0) {
      return NextResponse.json(
        {
          error: `Duplicate variant SKUs in payload: ${duplicateSkus.join(', ')}`,
        },
        { status: 400 }
      );
    }

    await dbConnect();

    const slugConflict = await Product.exists({ slug: data.slug });
    if (slugConflict) {
      return NextResponse.json(
        { error: `Slug "${data.slug}" is already used by another product` },
        { status: 409 }
      );
    }

    const skuRegexes = data.variants.map(
      (v) => new RegExp(`^${escapeRegex(v.sku)}$`, 'i')
    );
    const skuConflict = await Product.findOne(
      { 'variants.sku': { $in: skuRegexes } },
      { name: 1, 'variants.sku': 1 }
    ).lean();

    if (skuConflict) {
      const submittedSet = new Set(
        data.variants.map((v) => v.sku.toUpperCase())
      );
      const collidingSkus = (skuConflict.variants || [])
        .filter((v) => submittedSet.has(String(v.sku || '').toUpperCase()))
        .map((v) => v.sku);

      return NextResponse.json(
        {
          error: `Variant SKU already exists on "${skuConflict.name}": ${collidingSkus.join(', ') || 'duplicate SKU'}`,
        },
        { status: 409 }
      );
    }

    const product = await Product.create(data);
    return NextResponse.json({ product }, { status: 201 });
  } catch (error) {
    if (error?.code === 11000) {
      return NextResponse.json(
        { error: 'A product with this slug already exists' },
        { status: 409 }
      );
    }
    console.error('POST /api/admin/products error:', error);
    return NextResponse.json(
      { error: 'Failed to create product' },
      { status: 500 }
    );
  }
}
