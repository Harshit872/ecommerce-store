import Link from 'next/link';
import { CheckCircle2, Lock, Package, ArrowRight } from 'lucide-react';
import { auth } from '@/auth';
import dbConnect from '@/lib/db';
import Order from '@/models/Order';
import { verifyReceiptToken } from '@/lib/checkout';
import { formatINR } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Order Confirmed — ATELIER',
};

export default async function CheckoutSuccessPage({ searchParams }) {
  const params = await searchParams;
  const orderNumber = String(params?.orderNumber || '').trim();
  const token = String(params?.token || '').trim();

  if (!orderNumber) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-10 text-center">
          <Lock className="mx-auto h-10 w-10 text-slate-400" />
          <h1 className="mt-4 text-xl font-semibold text-slate-900">
            Unable to view this order receipt
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            No order reference was provided. Check your order history or continue shopping.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/orders"
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
            >
              Track Order
            </Link>
            <Link
              href="/products"
              className="rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Continue Shopping
            </Link>
          </div>
        </div>
      </main>
    );
  }

  await dbConnect();
  const order = await Order.findOne({ orderNumber }).lean();
  const session = await auth();

  const ownsOrder =
    Boolean(order) &&
    Boolean(session?.user?.id) &&
    Boolean(order.userId) &&
    order.userId.toString() === session.user.id;
  const validToken =
    Boolean(order) &&
    verifyReceiptToken({
      orderNumber: order.orderNumber,
      email: order.email,
      token,
    });

  if (!order || (!ownsOrder && !validToken)) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-10 text-center">
          <Lock className="mx-auto h-10 w-10 text-slate-400" />
          <h1 className="mt-4 text-xl font-semibold text-slate-900">
            Unable to view this order receipt
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            This receipt is protected. Sign in or use your order number and email on the order tracking page.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/orders"
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
            >
              Go to Order Tracking
            </Link>
            <Link
              href="/products"
              className="rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Continue Shopping
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const paymentLabel =
    order.paymentMethod === 'razorpay'
      ? order.paymentStatus === 'paid'
        ? 'Paid via Razorpay'
        : `Razorpay · ${order.paymentStatus}`
      : 'Cash on Delivery · Pending';

  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-xs">
        <div className="flex flex-col items-start justify-between gap-4 border-b border-slate-100 pb-6 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="h-6 w-6" />
            </span>
            <div>
              <span className="text-xs font-semibold tracking-widest text-emerald-700 uppercase">
                Order Confirmed
              </span>
              <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-slate-900">
                {order.orderNumber}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
              {paymentLabel}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
              <Package className="h-3.5 w-3.5" />
              {order.fulfillmentStatus}
            </span>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 border-b border-slate-100 pb-6 sm:grid-cols-2">
          <div>
            <h2 className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
              Contact
            </h2>
            <p className="mt-2 text-sm text-slate-800">{order.email}</p>
            <p className="mt-1 text-xs text-slate-500">
              Phone: +91 {order.shippingAddress?.phone}
            </p>
          </div>
          <div>
            <h2 className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
              Delivering To
            </h2>
            <p className="mt-2 text-sm font-medium text-slate-900">
              {order.shippingAddress?.name}
            </p>
            <p className="mt-0.5 text-sm text-slate-600">
              {order.shippingAddress?.line1}, {order.shippingAddress?.city},{' '}
              {order.shippingAddress?.state} — {order.shippingAddress?.pincode}
            </p>
          </div>
        </div>

        <div className="mt-6">
          <h2 className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
            Items Ordered
          </h2>
          <ul className="mt-3 divide-y divide-slate-100">
            {order.items.map((item) => (
              <li
                key={`${item.productId}:${item.sku}`}
                className="flex items-center justify-between py-3 text-sm"
              >
                <div>
                  <p className="font-medium text-slate-900">{item.name}</p>
                  <p className="text-xs text-slate-500">
                    {item.color} · Size {item.size} · Qty {item.quantity}
                  </p>
                </div>
                <p className="font-medium tabular-nums text-slate-900">
                  {formatINR(item.unitPrice * item.quantity)}
                </p>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-6 space-y-2 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span className="tabular-nums text-slate-900">
              {formatINR(order.pricing.subtotal)}
            </span>
          </div>
          {order.pricing.discount > 0 && (
            <div className="flex justify-between text-emerald-700">
              <span>
                Discount {order.couponCode ? `(${order.couponCode})` : ''}
              </span>
              <span className="tabular-nums">
                −{formatINR(order.pricing.discount)}
              </span>
            </div>
          )}
          <div className="flex justify-between">
            <span>Shipping</span>
            <span className="tabular-nums text-slate-900">
              {order.pricing.shipping === 0
                ? 'Free'
                : formatINR(order.pricing.shipping)}
            </span>
          </div>
          <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold text-slate-900">
            <span>Total Paid / Payable</span>
            <span className="tabular-nums">{formatINR(order.pricing.total)}</span>
          </div>
          <p className="text-xs text-slate-500">
            Inclusive of 12% GST ({formatINR(order.pricing.gst)})
          </p>
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/orders"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
          >
            Track Order
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/products"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Continue Shopping
          </Link>
        </div>
      </div>
    </main>
  );
}
