import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import dbConnect from '@/lib/db';
import Order from '@/models/Order';
import { verifyReceiptToken } from '@/lib/checkout';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const orderNumber = request.nextUrl.searchParams.get('orderNumber');
    const token = request.nextUrl.searchParams.get('token');

    if (!orderNumber) {
      return NextResponse.json(
        { error: 'orderNumber query parameter is required' },
        { status: 400 }
      );
    }

    await dbConnect();
    const order = await Order.findOne({ orderNumber: orderNumber.trim() }).lean();

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    const session = await auth();
    const ownsOrder =
      Boolean(session?.user?.id) &&
      Boolean(order.userId) &&
      order.userId.toString() === session.user.id;
    const validToken = verifyReceiptToken({
      orderNumber: order.orderNumber,
      email: order.email,
      token,
    });

    if (!ownsOrder && !validToken) {
      return NextResponse.json(
        { error: 'Unauthorized to view order receipt' },
        { status: 403 }
      );
    }

    return NextResponse.json(
      {
        order: {
          orderNumber: order.orderNumber,
          email: order.email,
          items: order.items,
          pricing: order.pricing,
          couponCode: order.couponCode,
          shippingAddress: order.shippingAddress,
          paymentMethod: order.paymentMethod,
          paymentStatus: order.paymentStatus,
          fulfillmentStatus: order.fulfillmentStatus,
          createdAt: order.createdAt,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('GET /api/orders/receipt error:', error);
    return NextResponse.json(
      { error: 'Failed to load order receipt' },
      { status: 500 }
    );
  }
}
