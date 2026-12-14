import mongoose from 'mongoose';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { dbConnect } from '@/lib/db';
import Coupon from '@/models/Coupon';
import { requireAdminSession } from '@/lib/adminAuth';

const toggleSchema = z.object({
  isActive: z.boolean({ error: 'isActive must be a boolean' }),
});

const couponPayloadSchema = z
  .object({
    code: z
      .string({ error: 'Coupon code is required' })
      .trim()
      .transform((v) => v.toUpperCase())
      .refine((v) => v.length >= 2 && /^[A-Z0-9_-]+$/.test(v), {
        error:
          'Coupon code must be at least 2 characters (letters, numbers, hyphens, underscores)',
      }),
    discountType: z.enum(['percentage', 'flat'], {
      error: 'Discount type must be percentage or flat',
    }),
    discountValue: z
      .number({ error: 'Discount value must be a number' })
      .int({ error: 'Discount value must be an integer' })
      .min(1, { error: 'Discount value must be at least 1' }),
    minOrderValue: z
      .number({ error: 'Minimum order value must be a number' })
      .int({ error: 'Minimum order value must be integer paise' })
      .min(0, { error: 'Minimum order value cannot be negative' })
      .default(0),
    maxDiscount: z
      .number({ error: 'Max discount must be a number' })
      .int({ error: 'Max discount must be integer paise' })
      .min(1, { error: 'Max discount must be at least 1 paisa' })
      .nullable()
      .optional()
      .default(null),
    expiresAt: z
      .string({ error: 'Expiry date is required' })
      .trim()
      .min(1, { error: 'Expiry date is required' }),
    maxUses: z
      .number({ error: 'Max uses must be a number' })
      .int({ error: 'Max uses must be a whole number' })
      .min(1, { error: 'Max uses must be at least 1' }),
    isActive: z.boolean().default(true),
  })
  .superRefine((data, ctx) => {
    if (
      data.discountType === 'percentage' &&
      (data.discountValue < 1 || data.discountValue > 100)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['discountValue'],
        message: 'Percentage discount must be between 1 and 100',
      });
    }
    if (data.discountType === 'flat' && data.discountValue < 100) {
      ctx.addIssue({
        code: 'custom',
        path: ['discountValue'],
        message: 'Flat discount must be at least ₹1 (100 paise)',
      });
    }
    const parsedDate = new Date(data.expiresAt);
    if (Number.isNaN(parsedDate.getTime())) {
      ctx.addIssue({
        code: 'custom',
        path: ['expiresAt'],
        message: 'Expiry date must be a valid date',
      });
    }
  });

export async function PATCH(request, context) {
  try {
    const { errorResponse } = await requireAdminSession();
    if (errorResponse) return errorResponse;

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid coupon ID' }, { status: 400 });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    await dbConnect();

    if (
      body &&
      typeof body === 'object' &&
      !Array.isArray(body) &&
      Object.keys(body).length === 1 &&
      'isActive' in body
    ) {
      const toggleParsed = toggleSchema.safeParse(body);
      if (!toggleParsed.success) {
        return NextResponse.json(
          {
            error:
              toggleParsed.error.issues?.[0]?.message ||
              'Invalid toggle payload',
          },
          { status: 400 }
        );
      }

      const updated = await Coupon.findByIdAndUpdate(
        id,
        { $set: { isActive: toggleParsed.data.isActive } },
        { new: true }
      ).lean();

      if (!updated) {
        return NextResponse.json({ error: 'Coupon not found' }, { status: 404 });
      }

      return NextResponse.json({ coupon: updated });
    }

    const parsed = couponPayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues?.[0]?.message || 'Invalid coupon payload',
          details: parsed.error.format(),
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const conflict = await Coupon.exists({
      _id: { $ne: id },
      code: data.code,
    });
    if (conflict) {
      return NextResponse.json(
        { error: `Coupon code "${data.code}" is already in use` },
        { status: 409 }
      );
    }

    const updated = await Coupon.findByIdAndUpdate(
      id,
      {
        $set: {
          code: data.code,
          discountType: data.discountType,
          discountValue: data.discountValue,
          minOrderValue: data.minOrderValue,
          maxDiscount:
            data.discountType === 'percentage'
              ? (data.maxDiscount ?? null)
              : null,
          expiresAt: new Date(data.expiresAt),
          maxUses: data.maxUses,
          isActive: data.isActive,
        },
      },
      { new: true }
    ).lean();

    if (!updated) {
      return NextResponse.json({ error: 'Coupon not found' }, { status: 404 });
    }

    return NextResponse.json({ coupon: updated });
  } catch (error) {
    if (error?.code === 11000) {
      return NextResponse.json(
        { error: 'A coupon with this code already exists' },
        { status: 409 }
      );
    }
    console.error('PATCH /api/admin/coupons/[id] error:', error);
    return NextResponse.json(
      { error: 'Failed to update coupon' },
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
      return NextResponse.json({ error: 'Invalid coupon ID' }, { status: 400 });
    }

    await dbConnect();
    const deleted = await Coupon.findByIdAndDelete(id).lean();
    if (!deleted) {
      return NextResponse.json({ error: 'Coupon not found' }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/admin/coupons/[id] error:', error);
    return NextResponse.json(
      { error: 'Failed to delete coupon' },
      { status: 500 }
    );
  }
}
