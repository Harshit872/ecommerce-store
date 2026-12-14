import Link from 'next/link';
import {
  ArrowLeft,
  Check,
  Lock,
  MapPin,
  Package,
  XCircle,
} from 'lucide-react';
import { auth } from '@/auth';
import dbConnect from '@/lib/db';
import Order from '@/models/Order';
import { verifyReceiptToken } from '@/lib/checkout';
import {
  FULFILLMENT_STEPS,
  canAccessOrder,
  maskGuestPhone,
  maskStreetLine1,
} from '@/lib/orderTracking';
import { cn, formatINR } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Order Tracking — ATELIER',
};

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

export default async function OrderDetailPage({ params, searchParams }) {
  const { orderNumber } = await params;
  const sp = await searchParams;
  const token = String(sp?.token || '').trim();
  let decodedOrderNumber = '';
  try {
    decodedOrderNumber = decodeURIComponent(orderNumber || '').trim().toUpperCase();
  } catch {
    decodedOrderNumber = String(orderNumber || '').trim().toUpperCase();
  }

  await dbConnect();
  const order = decodedOrderNumber
    ? await Order.findOne({ orderNumber: decodedOrderNumber }).lean()
    : null;
  const session = await auth();

  const access = canAccessOrder({
    order,
    session,
    token,
    verifyTokenFn: verifyReceiptToken,
  });

  if (!access.allowed) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-10 text-center">
          <Lock className="mx-auto h-10 w-10 text-slate-400" />
          <h1 className="mt-4 text-xl font-semibold text-slate-900">
            Unable to view this order
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600">
            Sign in with the account that placed this order or use Track Order
            with your order number and email.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/orders"
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
            >
              Track Order
            </Link>
            <Link
              href="/login?callbackUrl=/orders"
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Sign In
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const isGuestToken = access.accessMode === 'guest_token';
  const displayPhone = isGuestToken
    ? maskGuestPhone(order.shippingAddress?.phone)
    : order.shippingAddress?.phone;
  const displayLine1 = isGuestToken
    ? maskStreetLine1(order.shippingAddress?.line1)
    : order.shippingAddress?.line1;

  const placedDate = order.createdAt
    ? new Date(order.createdAt).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '';

  const isCancelled = order.fulfillmentStatus === 'Cancelled';
  const currentStepIndex = Math.max(
    0,
    FULFILLMENT_STEPS.indexOf(order.fulfillmentStatus)
  );

  const paymentLabel = `${
    order.paymentMethod === 'razorpay' ? 'Razorpay' : 'Cash on Delivery'
  } · ${
    order.paymentStatus
      ? order.paymentStatus.charAt(0).toUpperCase() +
        order.paymentStatus.slice(1)
      : 'Pending'
  }`;

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-12">
      <Link
        href="/orders"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition hover:text-slate-900"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Orders
      </Link>

      <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
              Order Summary
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
              {order.orderNumber}
            </h1>
            {placedDate && (
              <p className="mt-1 text-sm text-slate-500">
                Placed on {placedDate}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <span
              className={`rounded-full border px-3 py-1 text-xs font-medium ${getPaymentBadgeClass(
                order.paymentStatus
              )}`}
            >
              {paymentLabel}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium ${getFulfillmentBadgeClass(
                order.fulfillmentStatus
              )}`}
            >
              <Package className="h-3.5 w-3.5" />
              {order.fulfillmentStatus}
            </span>
          </div>
        </div>

        {/* Fulfillment Progress */}
        <section className="mt-6 border-b border-slate-100 pb-6">
          <h2 className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
            Fulfillment Status
          </h2>

          {isCancelled ? (
            <div className="mt-4 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-700">
              <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="text-sm font-semibold">Order Cancelled</p>
                <p className="mt-0.5 text-xs text-rose-600">
                  {order.paymentStatus === 'refunded'
                    ? 'This order was cancelled and your Razorpay payment has been refunded.'
                    : 'This order has been cancelled and reserved stock has been released.'}
                </p>
              </div>
            </div>
          ) : (
            <ol className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-4">
              {FULFILLMENT_STEPS.map((step, index) => {
                const isCompleted = index <= currentStepIndex;
                const isCurrent = index === currentStepIndex;

                return (
                  <li
                    key={step}
                    className="flex items-center gap-3 sm:flex-col sm:items-start sm:gap-2"
                  >
                    <div className="flex items-center gap-2 sm:w-full">
                      <span
                        className={cn(
                          'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition',
                          isCompleted
                            ? 'bg-slate-900 text-white'
                            : 'border border-slate-200 bg-slate-50 text-slate-400'
                        )}
                      >
                        {isCompleted ? (
                          <Check className="h-4 w-4" />
                        ) : (
                          index + 1
                        )}
                      </span>
                      {index < FULFILLMENT_STEPS.length - 1 && (
                        <span
                          className={cn(
                            'hidden h-0.5 flex-1 sm:block',
                            index < currentStepIndex
                              ? 'bg-slate-900'
                              : 'bg-slate-200'
                          )}
                        />
                      )}
                    </div>
                    <div>
                      <p
                        className={cn(
                          'text-sm font-medium',
                          isCompleted ? 'text-slate-900' : 'text-slate-400'
                        )}
                      >
                        {step}
                      </p>
                      {isCurrent && (
                        <p className="text-xs text-slate-500">Current stage</p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {/* Delivery Details */}
        <section className="mt-6 grid grid-cols-1 gap-6 border-b border-slate-100 pb-6 sm:grid-cols-2">
          <div>
            <h2 className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
              Contact
            </h2>
            <p className="mt-2 text-sm text-slate-900">{order.email}</p>
            <p className="mt-1 text-sm tabular-nums text-slate-600">
              Phone: +91 {displayPhone}
            </p>
            {isGuestToken && (
              <p className="mt-1 text-xs text-slate-400">
                Contact &amp; street details partially masked for guest privacy.
              </p>
            )}
          </div>
          <div>
            <h2 className="flex items-center gap-1.5 text-xs font-semibold tracking-widest text-slate-400 uppercase">
              <MapPin className="h-3.5 w-3.5" />
              Delivery Address
            </h2>
            <p className="mt-2 text-sm font-medium text-slate-900">
              {order.shippingAddress?.name}
            </p>
            <p className="mt-0.5 text-sm leading-relaxed text-slate-600">
              {displayLine1}, {order.shippingAddress?.city},{' '}
              {order.shippingAddress?.state} — {order.shippingAddress?.pincode}
            </p>
          </div>
        </section>

        {/* Items Ordered */}
        <section className="mt-6">
          <h2 className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
            Items Ordered
          </h2>
          <ul className="mt-3 divide-y divide-slate-100">
            {(order.items || []).map((item) => (
              <li
                key={`${item.productId}:${item.sku}`}
                className="flex items-center justify-between gap-4 py-3.5 text-sm"
              >
                <div>
                  <p className="font-medium text-slate-900">{item.name}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {item.color} · Size {item.size} · SKU {item.sku} · Qty{' '}
                    {item.quantity}
                  </p>
                </div>
                <p className="font-medium tabular-nums text-slate-900">
                  {formatINR(item.unitPrice * item.quantity)}
                </p>
              </li>
            ))}
          </ul>
        </section>

        {/* INR Pricing Summary */}
        <section className="mt-6 space-y-2 rounded-xl bg-slate-50 p-5 text-sm text-slate-600">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span className="tabular-nums text-slate-900">
              {formatINR(order.pricing?.subtotal || 0)}
            </span>
          </div>
          {(order.pricing?.discount || 0) > 0 && (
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
              {order.pricing?.shipping === 0
                ? 'Free'
                : formatINR(order.pricing?.shipping || 0)}
            </span>
          </div>
          <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-semibold text-slate-900">
            <span>Total</span>
            <span className="tabular-nums">
              {formatINR(order.pricing?.total || 0)}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Inclusive of 12% GST ({formatINR(order.pricing?.gst || 0)})
          </p>
        </section>
      </div>
    </main>
  );
}
