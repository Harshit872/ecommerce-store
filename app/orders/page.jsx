import Link from 'next/link';
import { ArrowRight, Package, Search } from 'lucide-react';
import { auth } from '@/auth';
import dbConnect from '@/lib/db';
import Order from '@/models/Order';
import { formatINR } from '@/lib/utils';
import OrderLookupForm from '@/components/orders/OrderLookupForm';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Orders — ATELIER',
};

function getFulfillmentBadgeClass(status) {
  switch (status) {
    case 'Delivered':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case 'Shipped':
      return 'border-sky-200 bg-sky-50 text-sky-700';
    case 'Cancelled':
      return 'border-rose-200 bg-rose-50 text-rose-700';
    default:
      return 'border-amber-200 bg-amber-50 text-amber-700';
  }
}

function getPaymentBadgeClass(status) {
  switch (status) {
    case 'paid':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case 'failed':
    case 'refunded':
      return 'border-rose-200 bg-rose-50 text-rose-700';
    default:
      return 'border-amber-200 bg-amber-50 text-amber-700';
  }
}

function formatPaymentLabel(order) {
  const method = order.paymentMethod === 'razorpay' ? 'Razorpay' : 'COD';
  const status = order.paymentStatus
    ? order.paymentStatus.charAt(0).toUpperCase() + order.paymentStatus.slice(1)
    : 'Pending';
  return `${method} · ${status}`;
}

export default async function OrdersPage() {
  const session = await auth();

  if (!session?.user?.id) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="mb-8 text-center">
          <p className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
            Order Tracking
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
            Track Your Order
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Enter your order number and the email address used at checkout to
            view live fulfillment status.
          </p>
        </div>

        <OrderLookupForm />

        <p className="mt-6 text-center text-sm text-slate-600">
          Have an account?{' '}
          <Link
            href="/login?callbackUrl=/orders"
            className="font-medium text-slate-900 underline underline-offset-4 hover:text-slate-700"
          >
            Sign in to see all orders
          </Link>
        </p>
      </main>
    );
  }

  await dbConnect();
  const orders = await Order.find({ userId: session.user.id })
    .sort({ createdAt: -1 })
    .lean();

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-12">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
            Account History
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">
            Your Orders
          </h1>
        </div>
        <p className="text-sm tabular-nums text-slate-500">
          {orders.length} {orders.length === 1 ? 'order' : 'orders'}
        </p>
      </div>

      {orders.length === 0 ? (
        <section className="mt-8 rounded-2xl border border-slate-200 bg-slate-50 px-6 py-16 text-center">
          <Package className="mx-auto h-10 w-10 text-slate-400" />
          <h2 className="mt-4 text-xl font-semibold text-slate-900">
            No orders yet
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600">
            When you place an order, it will appear here with live tracking
            updates.
          </p>
          <Link
            href="/products"
            className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800"
          >
            Explore Collection
            <ArrowRight className="h-4 w-4" />
          </Link>
        </section>
      ) : (
        <ul className="mt-8 space-y-4">
          {orders.map((order) => {
            const totalQty = (order.items || []).reduce(
              (sum, item) => sum + Number(item.quantity || 1),
              0
            );
            const placedDate = order.createdAt
              ? new Date(order.createdAt).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })
              : '';

            return (
              <li
                key={String(order._id)}
                className="rounded-2xl border border-slate-200 bg-white p-6 transition hover:border-slate-300"
              >
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-base font-semibold text-slate-900">
                        {order.orderNumber}
                      </h2>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${getFulfillmentBadgeClass(
                          order.fulfillmentStatus
                        )}`}
                      >
                        {order.fulfillmentStatus}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${getPaymentBadgeClass(
                          order.paymentStatus
                        )}`}
                      >
                        {formatPaymentLabel(order)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm text-slate-500">
                      Placed {placedDate} · {totalQty}{' '}
                      {totalQty === 1 ? 'item' : 'items'}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <div className="text-left sm:text-right">
                      <p className="text-xs font-medium text-slate-400 uppercase">
                        Total
                      </p>
                      <p className="text-lg font-semibold tabular-nums text-slate-900">
                        {formatINR(order.pricing?.total || 0)}
                      </p>
                    </div>
                    <Link
                      href={`/orders/${encodeURIComponent(order.orderNumber)}`}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-900 transition hover:bg-slate-50"
                    >
                      View Details
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <details className="mt-10 rounded-2xl border border-slate-200 bg-slate-50 p-6">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-slate-900">
          <span className="inline-flex items-center gap-2">
            <Search className="h-4 w-4 text-slate-500" />
            Track another order by Order Number &amp; Email
          </span>
          <span className="text-xs font-medium text-slate-500">
            Guest or pre-login orders
          </span>
        </summary>
        <div className="mt-4">
          <OrderLookupForm compact />
        </div>
      </details>
    </main>
  );
}
