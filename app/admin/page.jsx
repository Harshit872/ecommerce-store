import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { dbConnect } from '@/lib/db';
import Product from '@/models/Product';
import Order from '@/models/Order';
import { assertAdminPageSession } from '@/lib/adminAuth';
import {
  LOW_STOCK_THRESHOLD,
  extractLowStockVariants,
} from '@/lib/adminProducts';
import { formatINR } from '@/lib/utils';
import LowStockAlertsTable from '@/components/admin/LowStockAlertsTable';

export const dynamic = 'force-dynamic';

function getFulfillmentBadgeClasses(status) {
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

function getPaymentBadgeClasses(status) {
  switch (status) {
    case 'paid':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case 'refunded':
    case 'failed':
      return 'border-rose-200 bg-rose-50 text-rose-700';
    default:
      return 'border-amber-200 bg-amber-50 text-amber-700';
  }
}

export default async function AdminPage() {
  const session = await assertAdminPageSession('/admin');
  await dbConnect();

  const [products, orders] = await Promise.all([
    Product.find({}).lean(),
    Order.find({}).sort({ createdAt: -1 }).lean(),
  ]);

  const isUnpaidRazorpay = (order) =>
    order.paymentMethod === 'razorpay' && order.paymentStatus !== 'paid';

  const totalRevenuePaise = orders.reduce((sum, order) => {
    if (
      order.fulfillmentStatus === 'Cancelled' ||
      order.paymentStatus === 'failed' ||
      order.paymentStatus === 'refunded' ||
      isUnpaidRazorpay(order)
    ) {
      return sum;
    }
    return sum + Number(order.pricing?.total || 0);
  }, 0);

  const pendingFulfillmentCount = orders.filter(
    (order) =>
      ['Placed', 'Packed'].includes(order.fulfillmentStatus) &&
      !isUnpaidRazorpay(order)
  ).length;

  const activeProducts = products.filter((p) => p.isActive !== false);
  const activeSkuCount = activeProducts.reduce(
    (sum, p) => sum + (Array.isArray(p.variants) ? p.variants.length : 0),
    0
  );

  const lowStockAlerts = extractLowStockVariants(
    products,
    LOW_STOCK_THRESHOLD
  ).map((alert) => ({ ...alert }));

  const recentOrders = orders.slice(0, 8);

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
            Admin Console
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">
            Operations Overview
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Signed in as {session.user.name || session.user.email}. Live INR
            revenue, inventory health, and fulfillment queue.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/products"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
          >
            Manage Catalog
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </header>

      {/* 4 KPI Cards */}
      <section aria-label="Key performance indicators">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
              Total Revenue
            </p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
              {formatINR(totalRevenuePaise)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Excludes cancelled &amp; failed orders
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
              Pending Fulfillment
            </p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
              {pendingFulfillmentCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Orders in Placed or Packed status
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
              Active Products &amp; SKUs
            </p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
              {activeProducts.length}{' '}
              <span className="text-sm font-medium text-slate-500">
                / {activeSkuCount} SKUs
              </span>
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Live variants in storefront catalog
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
              Low-Stock Alerts
            </p>
            <p
              className={`mt-2 text-2xl font-semibold tabular-nums ${
                lowStockAlerts.length > 0 ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {lowStockAlerts.length}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Active variants with &le; {LOW_STOCK_THRESHOLD} units
            </p>
          </div>
        </div>
      </section>

      {/* Low-Stock Alerts Table */}
      <LowStockAlertsTable alerts={lowStockAlerts} />

      {/* Recent Orders Summary */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Recent Orders
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Latest customer orders across Razorpay and COD checkout.
            </p>
          </div>
          <Link
            href="/admin/orders"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:text-slate-900"
          >
            Manage Orders
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {recentOrders.length === 0 ? (
          <p className="mt-4 rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 text-sm text-slate-600">
            No orders have been placed yet.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold tracking-widest text-slate-400 uppercase">
                  <th className="py-3 pr-4">Order</th>
                  <th className="py-3 pr-4">Customer</th>
                  <th className="py-3 pr-4">Items</th>
                  <th className="py-3 pr-4">Total</th>
                  <th className="py-3 pr-4">Payment</th>
                  <th className="py-3">Fulfillment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentOrders.map((order) => {
                  const itemCount = (order.items || []).reduce(
                    (sum, item) => sum + Number(item.quantity || 0),
                    0
                  );
                  return (
                    <tr key={String(order._id)}>
                      <td className="py-3.5 pr-4 font-mono text-xs font-semibold text-slate-900">
                        <Link
                          href={`/orders/${encodeURIComponent(order.orderNumber)}`}
                          className="hover:underline"
                        >
                          {order.orderNumber}
                        </Link>
                      </td>
                      <td className="py-3.5 pr-4 text-slate-700">
                        {order.email}
                      </td>
                      <td className="py-3.5 pr-4 tabular-nums text-slate-600">
                        {itemCount} {itemCount === 1 ? 'item' : 'items'}
                      </td>
                      <td className="py-3.5 pr-4 font-semibold tabular-nums text-slate-900">
                        {formatINR(order.pricing?.total || 0)}
                      </td>
                      <td className="py-3.5 pr-4">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase ${getPaymentBadgeClasses(
                            order.paymentStatus
                          )}`}
                        >
                          {order.paymentMethod} · {order.paymentStatus}
                        </span>
                      </td>
                      <td className="py-3.5">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${getFulfillmentBadgeClasses(
                            order.fulfillmentStatus
                          )}`}
                        >
                          {order.fulfillmentStatus}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
