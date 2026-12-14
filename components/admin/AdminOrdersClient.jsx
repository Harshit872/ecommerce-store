'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Search,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ArrowRight,
  X,
} from 'lucide-react';
import { formatINR } from '@/lib/utils';

const STATUS_FILTERS = [
  'All',
  'Placed',
  'Packed',
  'Shipped',
  'Delivered',
  'Cancelled',
];

const ALLOWED_NEXT_STATUS = {
  Placed: 'Packed',
  Packed: 'Shipped',
  Shipped: 'Delivered',
};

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

function formatShortDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function AdminOrdersClient({ initialOrders = [] }) {
  const router = useRouter();
  const [orders, setOrders] = useState(initialOrders);
  const [statusFilter, setStatusFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [mutatingId, setMutatingId] = useState('');
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [feedback, setFeedback] = useState(null);

  const statusCounts = useMemo(() => {
    const counts = {
      All: orders.length,
      Placed: 0,
      Packed: 0,
      Shipped: 0,
      Delivered: 0,
      Cancelled: 0,
    };
    for (const order of orders) {
      if (counts[order.fulfillmentStatus] !== undefined) {
        counts[order.fulfillmentStatus] += 1;
      }
    }
    return counts;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((order) => {
      if (
        statusFilter !== 'All' &&
        order.fulfillmentStatus !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        String(order.orderNumber || '')
          .toLowerCase()
          .includes(q) ||
        String(order.email || '')
          .toLowerCase()
          .includes(q)
      );
    });
  }, [orders, statusFilter, searchQuery]);

  function applyUpdatedOrder(updatedOrder) {
    setOrders((prev) =>
      prev.map((o) =>
        o._id === String(updatedOrder._id)
          ? {
              ...o,
              ...updatedOrder,
              _id: String(updatedOrder._id),
              userId: updatedOrder.userId ? String(updatedOrder.userId) : null,
            }
          : o
      )
    );
  }

  async function handleAdvance(order, nextStatus) {
    setFeedback(null);
    setMutatingId(order._id);
    try {
      const res = await fetch(`/api/admin/orders/${order._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'advance',
          targetStatus: nextStatus,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({
          type: 'error',
          message: data.error || 'Failed to advance order status',
        });
        return;
      }

      applyUpdatedOrder(data.order);
      setFeedback({
        type: 'success',
        message: `Order ${order.orderNumber} marked as ${data.order.fulfillmentStatus}${
          data.order.paymentMethod === 'cod' &&
          data.order.paymentStatus === 'paid' &&
          data.order.fulfillmentStatus === 'Delivered'
            ? ' (COD payment synced to Paid).'
            : '.'
        }`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: 'error',
        message: 'Network error while updating order status.',
      });
    } finally {
      setMutatingId('');
    }
  }

  async function handleConfirmCancel() {
    if (!cancelTarget) return;
    const order = cancelTarget;
    setFeedback(null);
    setMutatingId(order._id);

    try {
      const res = await fetch(`/api/admin/orders/${order._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'cancel',
          reason: cancelReason.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({
          type: 'error',
          message: data.error || 'Failed to cancel order',
        });
        setCancelTarget(null);
        setCancelReason('');
        return;
      }

      applyUpdatedOrder(data.order);
      setCancelTarget(null);
      setCancelReason('');

      if (data.refundWarning) {
        setFeedback({
          type: 'warning',
          message: `Order ${order.orderNumber} cancelled & stock restored, but refund warning: ${data.refundWarning}`,
        });
      } else {
        setFeedback({
          type: 'success',
          message: `Order ${order.orderNumber} cancelled${
            data.order.stockCommitted ? ', variant stock restored' : ''
          }${
            data.order.paymentStatus === 'refunded'
              ? ', and Razorpay refund initiated'
              : ''
          }.`,
        });
      }
      router.refresh();
    } catch {
      setFeedback({
        type: 'error',
        message: 'Network error while cancelling order.',
      });
    } finally {
      setMutatingId('');
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
            Fulfillment Pipeline
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">
            Orders
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Advance orders step-by-step from Placed &rarr; Packed &rarr; Shipped
            &rarr; Delivered, or cancel unshipped orders.
          </p>
        </div>
      </header>

      {/* Inline Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : feedback.type === 'warning'
                ? 'border-amber-200 bg-amber-50 text-amber-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {feedback.type === 'error' ? (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
            ) : feedback.type === 'warning' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded p-1 hover:bg-black/5"
            aria-label="Dismiss notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filter Pills + Search */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="Filter orders by fulfillment status"
            className="flex flex-wrap items-center gap-2"
          >
            {STATUS_FILTERS.map((status) => {
              const active = statusFilter === status;
              return (
                <button
                  key={status}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(status)}
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{status}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] tabular-nums ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {statusCounts[status] ?? 0}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-80">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search order # or email..."
              aria-label="Search orders by order number or customer email"
              className="min-h-[44px] w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
            />
          </div>
        </div>

        {/* Orders Table */}
        {filteredOrders.length === 0 ? (
          <div className="mt-6 rounded-xl border border-slate-100 bg-slate-50 px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">
              No orders match the current filter.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Try switching status tabs or clearing your search query.
            </p>
          </div>
        ) : (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[840px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold tracking-widest text-slate-400 uppercase">
                  <th className="py-3 pr-4">Order</th>
                  <th className="py-3 pr-4">Customer</th>
                  <th className="py-3 pr-4">Items</th>
                  <th className="py-3 pr-4">Total</th>
                  <th className="py-3 pr-4">Payment</th>
                  <th className="py-3 pr-4">Fulfillment</th>
                  <th className="py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOrders.map((order) => {
                  const nextStatus =
                    ALLOWED_NEXT_STATUS[order.fulfillmentStatus] || null;
                  const isUnpaidRazorpay =
                    order.paymentMethod === 'razorpay' &&
                    order.paymentStatus !== 'paid';
                  const canCancel =
                    order.fulfillmentStatus === 'Placed' ||
                    order.fulfillmentStatus === 'Packed';
                  const isBusy = mutatingId === order._id;

                  const totalQty = (order.items || []).reduce(
                    (sum, item) => sum + Number(item.quantity || 0),
                    0
                  );
                  const firstItem = order.items?.[0];
                  const extraCount = Math.max(0, (order.items?.length || 0) - 1);

                  return (
                    <tr key={order._id} className="align-middle">
                      <td className="py-4 pr-4">
                        <Link
                          href={`/orders/${encodeURIComponent(order.orderNumber)}`}
                          className="font-mono text-xs font-semibold text-slate-900 hover:underline"
                        >
                          {order.orderNumber}
                        </Link>
                        {order.createdAt && (
                          <p className="mt-0.5 text-xs text-slate-400">
                            {formatShortDate(order.createdAt)}
                          </p>
                        )}
                      </td>
                      <td className="py-4 pr-4">
                        <p className="font-medium text-slate-900">
                          {order.email}
                        </p>
                        {order.shippingAddress?.name && (
                          <p className="mt-0.5 text-xs text-slate-500">
                            {order.shippingAddress.name}
                            {order.shippingAddress.city
                              ? ` · ${order.shippingAddress.city}`
                              : ''}
                          </p>
                        )}
                      </td>
                      <td className="py-4 pr-4">
                        <p className="font-medium tabular-nums text-slate-800">
                          {totalQty} {totalQty === 1 ? 'item' : 'items'}
                        </p>
                        {firstItem && (
                          <p className="mt-0.5 max-w-[220px] truncate text-xs text-slate-500">
                            {firstItem.name} &times; {firstItem.quantity}
                            {extraCount > 0 ? ` +${extraCount} more` : ''}
                          </p>
                        )}
                      </td>
                      <td className="py-4 pr-4 font-semibold tabular-nums text-slate-900">
                        {formatINR(order.pricing?.total || 0)}
                      </td>
                      <td className="py-4 pr-4">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase ${getPaymentBadgeClasses(
                            order.paymentStatus
                          )}`}
                        >
                          {order.paymentMethod} &middot; {order.paymentStatus}
                        </span>
                      </td>
                      <td className="py-4 pr-4">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${getFulfillmentBadgeClasses(
                            order.fulfillmentStatus
                          )}`}
                        >
                          {order.fulfillmentStatus}
                        </span>
                      </td>
                      <td className="py-4 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-2">
                          {nextStatus && (
                            <button
                              type="button"
                              disabled={isBusy || isUnpaidRazorpay}
                              title={
                                isUnpaidRazorpay
                                  ? `Cannot advance Razorpay order while payment is ${order.paymentStatus}`
                                  : undefined
                              }
                              onClick={() => handleAdvance(order, nextStatus)}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {isBusy
                                ? 'Updating...'
                                : isUnpaidRazorpay
                                  ? 'Awaiting Payment'
                                  : `Mark as ${nextStatus}`}
                              {!isUnpaidRazorpay && (
                                <ArrowRight className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}

                          {canCancel && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setCancelTarget(order);
                                setCancelReason('');
                              }}
                              className="inline-flex min-h-[44px] items-center rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          )}

                          {!nextStatus && !canCancel && (
                            <span className="text-xs text-slate-400">
                              No actions
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Cancel Order Confirmation Modal */}
      {cancelTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-order-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-rose-700">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <h2
                  id="cancel-order-title"
                  className="text-lg font-semibold text-slate-900"
                >
                  Cancel Order {cancelTarget.orderNumber}?
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close cancel confirmation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Cancelling restores variant stock to inventory and initiates a
              Razorpay refund if already paid. This cannot be undone.
            </p>

            <div className="mt-4">
              <label
                htmlFor="cancel-reason-input"
                className="block text-xs font-medium text-slate-700"
              >
                Cancellation Reason (optional)
              </label>
              <input
                id="cancel-reason-input"
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g., Customer requested cancellation"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={mutatingId === cancelTarget._id}
                onClick={() => setCancelTarget(null)}
                className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Keep Order
              </button>
              <button
                type="button"
                disabled={mutatingId === cancelTarget._id}
                onClick={handleConfirmCancel}
                className="inline-flex min-h-[44px] items-center rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {mutatingId === cancelTarget._id
                  ? 'Cancelling...'
                  : 'Confirm Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
