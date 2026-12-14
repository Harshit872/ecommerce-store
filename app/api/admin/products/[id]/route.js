import mongoose from 'mongoose';
import { NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db';
import Product from '@/models/Product';
import Order from '@/models/Order';
import { requireAdminSession } from '@/lib/adminAuth';
import {
  adminProductSchema,
  restockVariantSchema,
  findDuplicateSkus,
} from '@/lib/adminProducts';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function PATCH(request, context) {
  try {
    const { errorResponse } = await requireAdminSession();
    if (errorResponse) return errorResponse;

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid product ID' }, { status: 400 });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    await dbConnect();

    if (body && typeof body === 'object' && 'restock' in body) {
      const restockParsed = restockVariantSchema.safeParse(body);
      if (!restockParsed.success) {
        return NextResponse.json(
          {
            error:
              restockParsed.error.issues?.[0]?.message ||
              'Invalid restock payload',
          },
          { status: 400 }
        );
      }

      const { sku, stock } = restockParsed.data.restock;
      const updated = await Product.findOneAndUpdate(
        { _id: id, 'variants.sku': sku },
        { $set: { 'variants.$[elem].stock': stock } },
        {
          arrayFilters: [{ 'elem.sku': sku }],
          new: true,
        }
      ).lean();

      if (!updated) {
        return NextResponse.json(
          { error: 'Product or variant SKU not found' },
          { status: 404 }
        );
      }

      return NextResponse.json({ product: updated });
    }

    if (
      body &&
      typeof body === 'object' &&
      !Array.isArray(body) &&
      Object.keys(body).length === 1 &&
      typeof body.isActive === 'boolean'
    ) {
      const updated = await Product.findByIdAndUpdate(
        id,
        { $set: { isActive: body.isActive } },
        { new: true }
      ).lean();

      if (!updated) {
        return NextResponse.json(
          { error: 'Product not found' },
          { status: 404 }
        );
      }

      return NextResponse.json({ product: updated });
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

    const slugConflict = await Product.exists({
      _id: { $ne: id },
      slug: data.slug,
    });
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
      { _id: { $ne: id }, 'variants.sku': { $in: skuRegexes } },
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

    const updated = await Product.findByIdAndUpdate(
      id,
      { $set: data },
      { new: true }
    ).lean();

    if (!updated) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    return NextResponse.json({ product: updated });
  } catch (error) {
    if (error?.code === 11000) {
      return NextResponse.json(
        { error: 'A product with this slug already exists' },
        { status: 409 }
      );
    }
    console.error('PATCH /api/admin/products/[id] error:', error);
    return NextResponse.json(
      { error: 'Failed to update product' },
      { status: 500 }
    );
  }
}

export async function DELETE(request, context) {
  try {
    const { errorResponse } = await requireAdminSession();
    if (errorResponse) return errorResponse;

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid product ID' }, { status: 400 });
    }

    await dbConnect();

    const existing = await Product.findById(id).lean();
    if (!existing) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    const hasOrders = await Order.exists({ 'items.productId': id });
    if (hasOrders) {
      const archived = await Product.findByIdAndUpdate(
        id,
        { $set: { isActive: false } },
        { new: true }
      ).lean();

      return NextResponse.json({
        ok: true,
        mode: 'archived',
        product: archived,
      });
    }

    await Product.findByIdAndDelete(id);
    return NextResponse.json({ ok: true, mode: 'deleted' });
  } catch (error) {
    console.error('DELETE /api/admin/products/[id] error:', error);
    return NextResponse.json(
      { error: 'Failed to delete product' },
      { status: 500 }
    );
  }
}
