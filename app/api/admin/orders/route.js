import { NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db';
import Order from '@/models/Order';
import { requireAdminSession } from '@/lib/adminAuth';

const VALID_STATUSES = ['Placed', 'Packed', 'Shipped', 'Delivered', 'Cancelled'];

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function GET(request) {
  try {
    const { errorResponse } = await requireAdminSession();
    if (errorResponse) return errorResponse;

    const { searchParams } = new URL(request.url);
    const status = String(searchParams.get('status') || '').trim();
    const q = String(searchParams.get('q') || '').trim();

    const query = {};
    if (status && status !== 'All' && VALID_STATUSES.includes(status)) {
      query.fulfillmentStatus = status;
    }

    if (q) {
      const regex = new RegExp(escapeRegex(q), 'i');
      query.$or = [{ orderNumber: regex }, { email: regex }];
    }

    await dbConnect();
    const orders = await Order.find(query).sort({ createdAt: -1 }).lean();

    return NextResponse.json({ orders });
  } catch (error) {
    console.error('GET /api/admin/orders error:', error);
    return NextResponse.json(
      { error: 'Failed to load orders' },
      { status: 500 }
    );
  }
}
