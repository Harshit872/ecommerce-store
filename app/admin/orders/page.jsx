import { dbConnect } from '@/lib/db';
import Order from '@/models/Order';
import { assertAdminPageSession } from '@/lib/adminAuth';
import AdminOrdersClient from '@/components/admin/AdminOrdersClient';

export const dynamic = 'force-dynamic';

function serializeOrder(order) {
  return {
    _id: String(order._id),
    orderNumber: order.orderNumber || '',
    userId: order.userId ? String(order.userId) : null,
    email: order.email || '',
    items: (Array.isArray(order.items) ? order.items : []).map((item) => ({
      productId: item.productId ? String(item.productId) : '',
      sku: item.sku || '',
      name: item.name || '',
      size: item.size || '',
      color: item.color || '',
      quantity: Number(item.quantity || 0),
      unitPrice: Number(item.unitPrice || 0),
    })),
    pricing: {
      subtotal: Number(order.pricing?.subtotal || 0),
      discount: Number(order.pricing?.discount || 0),
      gst: Number(order.pricing?.gst || 0),
      shipping: Number(order.pricing?.shipping || 0),
      total: Number(order.pricing?.total || 0),
    },
    couponCode: order.couponCode || null,
    shippingAddress: {
      name: order.shippingAddress?.name || '',
      phone: order.shippingAddress?.phone || '',
      line1: order.shippingAddress?.line1 || '',
      city: order.shippingAddress?.city || '',
      state: order.shippingAddress?.state || '',
      pincode: order.shippingAddress?.pincode || '',
    },
    paymentMethod: order.paymentMethod || 'cod',
    paymentStatus: order.paymentStatus || 'pending',
    fulfillmentStatus: order.fulfillmentStatus || 'Placed',
    stockCommitted: Boolean(order.stockCommitted),
    createdAt: order.createdAt
      ? new Date(order.createdAt).toISOString()
      : null,
    updatedAt: order.updatedAt
      ? new Date(order.updatedAt).toISOString()
      : null,
  };
}

export default async function AdminOrdersPage() {
  await assertAdminPageSession('/admin/orders');
  await dbConnect();

  const orders = await Order.find({}).sort({ createdAt: -1 }).lean();
  const serialized = orders.map(serializeOrder);

  return <AdminOrdersClient initialOrders={serialized} />;
}
