import mongoose from 'mongoose';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdminSession } from '@/lib/adminAuth';
import { advanceOrderStatus, cancelAdminOrder } from '@/lib/adminOrders';

const orderMutationSchema = z
  .object({
    action: z.enum(['advance', 'cancel'], {
      error: 'Action must be advance or cancel',
    }),
    targetStatus: z
      .enum(['Packed', 'Shipped', 'Delivered'], {
        error: 'Target status must be Packed, Shipped, or Delivered',
      })
      .optional(),
    reason: z.string().trim().max(300).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.action === 'advance' && !data.targetStatus) {
      ctx.addIssue({
        code: 'custom',
        path: ['targetStatus'],
        message: 'targetStatus is required when advancing an order',
      });
    }
  });

export async function PATCH(request, context) {
  try {
    const { errorResponse } = await requireAdminSession();
    if (errorResponse) return errorResponse;

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid order ID' }, { status: 400 });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const parsed = orderMutationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues?.[0]?.message || 'Invalid order mutation payload',
          details: parsed.error.format(),
        },
        { status: 400 }
      );
    }

    const { action, targetStatus, reason } = parsed.data;
    const result =
      action === 'advance'
        ? await advanceOrderStatus({ orderId: id, targetStatus })
        : await cancelAdminOrder({ orderId: id, reason: reason || '' });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.statusCode }
      );
    }

    return NextResponse.json({
      order: result.order,
      ...(result.refundWarning ? { refundWarning: result.refundWarning } : {}),
    });
  } catch (error) {
    console.error('PATCH /api/admin/orders/[id] error:', error);
    return NextResponse.json(
      { error: 'Failed to update order' },
      { status: 500 }
    );
  }
}
