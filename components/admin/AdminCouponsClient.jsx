'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Plus,
  Pencil,
  Trash2,
  Power,
  CheckCircle2,
  XCircle,
  X,
} from 'lucide-react';
import { rupeesToPaise, paiseToRupees } from '@/lib/adminProducts';
import { formatINR } from '@/lib/utils';

function getDefaultExpiryDateInput() {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return d.toISOString().slice(0, 10);
}

function buildEmptyForm() {
  return {
    code: '',
    discountType: 'percentage',
    discountValueInput: '20',
    minOrderValueRupees: '999',
    maxDiscountRupees: '500',
    expiresAtDate: getDefaultExpiryDateInput(),
    maxUses: '100',
    isActive: true,
  };
}

function couponToForm(coupon) {
  return {
    code: coupon.code || '',
    discountType: coupon.discountType || 'percentage',
    discountValueInput:
      coupon.discountType === 'flat'
        ? String(paiseToRupees(coupon.discountValue || 0))
        : String(coupon.discountValue || 0),
    minOrderValueRupees: String(paiseToRupees(coupon.minOrderValue || 0)),
    maxDiscountRupees:
      coupon.maxDiscount !== null && coupon.maxDiscount !== undefined
        ? String(paiseToRupees(coupon.maxDiscount))
        : '',
    expiresAtDate: coupon.expiresAt
      ? new Date(coupon.expiresAt).toISOString().slice(0, 10)
      : getDefaultExpiryDateInput(),
    maxUses: String(coupon.maxUses || 1),
    isActive: coupon.isActive !== false,
  };
}

function serializeClientCoupon(coupon) {
  return {
    ...coupon,
    _id: String(coupon._id),
    discountValue: Number(coupon.discountValue || 0),
    minOrderValue: Number(coupon.minOrderValue || 0),
    maxDiscount:
      coupon.maxDiscount !== null && coupon.maxDiscount !== undefined
        ? Number(coupon.maxDiscount)
        : null,
    expiresAt: coupon.expiresAt
      ? new Date(coupon.expiresAt).toISOString()
      : null,
    maxUses: Number(coupon.maxUses || 1),
    usedCount: Number(coupon.usedCount || 0),
    isActive: coupon.isActive !== false,
  };
}

function formatExpiryDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function formatRuleSummary(coupon) {
  const discountLabel =
    coupon.discountType === 'percentage'
      ? `${coupon.discountValue}% off`
      : `${formatINR(coupon.discountValue)} off`;

  const parts = [discountLabel];
  if (coupon.discountType === 'percentage' && coupon.maxDiscount) {
    parts.push(`Max ${formatINR(coupon.maxDiscount)}`);
  }
  if (coupon.minOrderValue > 0) {
    parts.push(`Min ${formatINR(coupon.minOrderValue)}`);
  } else {
    parts.push('No minimum');
  }

  return parts.join(' · ');
}

export default function AdminCouponsClient({ initialCoupons = [] }) {
  const router = useRouter();
  const [coupons, setCoupons] = useState(initialCoupons);
  const [editingId, setEditingId] = useState('');
  const [form, setForm] = useState(buildEmptyForm);
  const [saving, setSaving] = useState(false);
  const [mutatingId, setMutatingId] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [feedback, setFeedback] = useState(null);

  function startCreate() {
    setEditingId('');
    setForm(buildEmptyForm());
    setFeedback(null);
  }

  function startEdit(coupon) {
    setEditingId(coupon._id);
    setForm(couponToForm(coupon));
    setConfirmDeleteId('');
    setFeedback(null);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFeedback(null);

    const code = form.code.trim().toUpperCase();
    if (code.length < 2) {
      setFeedback({
        type: 'error',
        message: 'Coupon code must be at least 2 characters.',
      });
      return;
    }

    const discountValue =
      form.discountType === 'percentage'
        ? Math.round(Number(form.discountValueInput || 0))
        : rupeesToPaise(form.discountValueInput);

    if (
      form.discountType === 'percentage' &&
      (discountValue < 1 || discountValue > 100)
    ) {
      setFeedback({
        type: 'error',
        message: 'Percentage discount must be between 1% and 100%.',
      });
      return;
    }

    if (form.discountType === 'flat' && discountValue < 100) {
      setFeedback({
        type: 'error',
        message: 'Flat discount must be at least ₹1.',
      });
      return;
    }

    const minOrderValue = rupeesToPaise(form.minOrderValueRupees || 0);
    const maxDiscount =
      form.discountType === 'percentage' &&
      String(form.maxDiscountRupees).trim() !== ''
        ? rupeesToPaise(form.maxDiscountRupees)
        : null;

    if (maxDiscount !== null && maxDiscount < 100) {
      setFeedback({
        type: 'error',
        message: 'Max discount cap must be at least ₹1 or left blank.',
      });
      return;
    }

    const maxUses = Math.round(Number(form.maxUses || 0));
    if (maxUses < 1) {
      setFeedback({
        type: 'error',
        message: 'Max uses must be at least 1.',
      });
      return;
    }

    if (!form.expiresAtDate) {
      setFeedback({
        type: 'error',
        message: 'Please select an expiry date.',
      });
      return;
    }

    const payload = {
      code,
      discountType: form.discountType,
      discountValue,
      minOrderValue,
      maxDiscount,
      expiresAt: `${form.expiresAtDate}T23:59:59.999Z`,
      maxUses,
      isActive: Boolean(form.isActive),
    };

    setSaving(true);
    try {
      const url = editingId
        ? `/api/admin/coupons/${editingId}`
        : '/api/admin/coupons';
      const method = editingId ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setFeedback({
          type: 'error',
          message: data.error || 'Failed to save coupon',
        });
        return;
      }

      const saved = serializeClientCoupon(data.coupon);
      if (editingId) {
        setCoupons((prev) =>
          prev.map((c) => (c._id === saved._id ? saved : c))
        );
        setFeedback({
          type: 'success',
          message: `Coupon ${saved.code} updated.`,
        });
      } else {
        setCoupons((prev) => [saved, ...prev]);
        setFeedback({
          type: 'success',
          message: `Coupon ${saved.code} created.`,
        });
      }

      setEditingId('');
      setForm(buildEmptyForm());
      router.refresh();
    } catch {
      setFeedback({
        type: 'error',
        message: 'Network error while saving coupon.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(coupon) {
    setFeedback(null);
    setMutatingId(coupon._id);
    try {
      const res = await fetch(`/api/admin/coupons/${coupon._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !coupon.isActive }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({
          type: 'error',
          message: data.error || 'Failed to toggle coupon status',
        });
        return;
      }

      const updated = serializeClientCoupon(data.coupon);
      setCoupons((prev) =>
        prev.map((c) => (c._id === updated._id ? updated : c))
      );
      setFeedback({
        type: 'success',
        message: `Coupon ${updated.code} ${
          updated.isActive ? 'activated' : 'deactivated'
        }.`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: 'error',
        message: 'Network error while toggling coupon.',
      });
    } finally {
      setMutatingId('');
    }
  }

  async function handleDelete(coupon) {
    setFeedback(null);
    setMutatingId(coupon._id);
    try {
      const res = await fetch(`/api/admin/coupons/${coupon._id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({
          type: 'error',
          message: data.error || 'Failed to delete coupon',
        });
        return;
      }

      setCoupons((prev) => prev.filter((c) => c._id !== coupon._id));
      setConfirmDeleteId('');
      if (editingId === coupon._id) {
        setEditingId('');
        setForm(buildEmptyForm());
      }
      setFeedback({
        type: 'success',
        message: `Coupon ${coupon.code} deleted.`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: 'error',
        message: 'Network error while deleting coupon.',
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
            Promotions
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">
            Coupons
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Create percentage or flat INR promo codes, manage redemption caps,
            and toggle availability.
          </p>
        </div>

        {editingId && (
          <button
            type="button"
            onClick={startCreate}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-4 w-4" />
            New Coupon
          </button>
        )}
      </header>

      {/* Inline Feedback */}
      {feedback && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {feedback.type === 'error' ? (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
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

      {/* Create / Edit Form */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <h2 className="text-lg font-semibold text-slate-900">
            {editingId ? `Edit Coupon: ${form.code}` : 'Create Promo Coupon'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={startCreate}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="coupon-code"
                className="block text-xs font-medium text-slate-700"
              >
                Promo Code
              </label>
              <input
                id="coupon-code"
                type="text"
                required
                value={form.code}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    code: e.target.value.toUpperCase(),
                  }))
                }
                placeholder="FIRST20"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm uppercase text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="coupon-type"
                className="block text-xs font-medium text-slate-700"
              >
                Discount Type
              </label>
              <select
                id="coupon-type"
                value={form.discountType}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    discountType: e.target.value,
                    maxDiscountRupees:
                      e.target.value === 'flat' ? '' : f.maxDiscountRupees,
                  }))
                }
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                <option value="percentage">Percentage (%)</option>
                <option value="flat">Flat Amount (₹)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="coupon-value"
                className="block text-xs font-medium text-slate-700"
              >
                {form.discountType === 'percentage'
                  ? 'Discount (%)'
                  : 'Discount Amount (₹)'}
              </label>
              <input
                id="coupon-value"
                type="number"
                required
                min={1}
                max={form.discountType === 'percentage' ? 100 : undefined}
                step={form.discountType === 'percentage' ? 1 : '0.01'}
                value={form.discountValueInput}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    discountValueInput: e.target.value,
                  }))
                }
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="coupon-min-order"
                className="block text-xs font-medium text-slate-700"
              >
                Min Order Value (₹)
              </label>
              <input
                id="coupon-min-order"
                type="number"
                min={0}
                step="0.01"
                value={form.minOrderValueRupees}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    minOrderValueRupees: e.target.value,
                  }))
                }
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="coupon-max-discount"
                className="block text-xs font-medium text-slate-700"
              >
                Max Discount Cap (₹, optional)
              </label>
              <input
                id="coupon-max-discount"
                type="number"
                min={1}
                step="0.01"
                disabled={form.discountType === 'flat'}
                value={
                  form.discountType === 'flat' ? '' : form.maxDiscountRupees
                }
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    maxDiscountRupees: e.target.value,
                  }))
                }
                placeholder={
                  form.discountType === 'flat' ? 'N/A for flat' : 'No cap'
                }
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
              />
            </div>

            <div>
              <label
                htmlFor="coupon-expiry"
                className="block text-xs font-medium text-slate-700"
              >
                Expires On
              </label>
              <input
                id="coupon-expiry"
                type="date"
                required
                value={form.expiresAtDate}
                onChange={(e) =>
                  setForm((f) => ({ ...f, expiresAtDate: e.target.value }))
                }
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="coupon-max-uses"
                className="block text-xs font-medium text-slate-700"
              >
                Max Redemptions
              </label>
              <input
                id="coupon-max-uses"
                type="number"
                required
                min={1}
                step={1}
                value={form.maxUses}
                onChange={(e) =>
                  setForm((f) => ({ ...f, maxUses: e.target.value }))
                }
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div className="flex items-end pb-2">
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, isActive: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                />
                <span>Active on storefront</span>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Coupon'}
            </button>
          </div>
        </form>
      </section>

      {/* Coupons List */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">
            All Coupons ({coupons.length})
          </h2>
          <p className="text-xs text-slate-500">
            Flat discounts, minimum order thresholds, and max caps are stored in
            integer paise.
          </p>
        </div>

        {coupons.length === 0 ? (
          <div className="mt-5 rounded-xl border border-slate-100 bg-slate-50 px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">
              No promo coupons configured yet.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Use the form above to create your first promotional discount code.
            </p>
          </div>
        ) : (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold tracking-widest text-slate-400 uppercase">
                  <th className="py-3 pr-4">Code</th>
                  <th className="py-3 pr-4">Discount Rule</th>
                  <th className="py-3 pr-4">Usage</th>
                  <th className="py-3 pr-4">Expires</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {coupons.map((coupon) => {
                  const isExpired =
                    coupon.expiresAt && new Date(coupon.expiresAt) <= new Date();
                  const statusLabel = isExpired
                    ? 'Expired'
                    : coupon.isActive
                      ? 'Active'
                      : 'Inactive';
                  const statusClasses = isExpired
                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                    : coupon.isActive
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-slate-100 text-slate-700';

                  const usagePct = Math.min(
                    100,
                    Math.round(
                      (coupon.usedCount / Math.max(1, coupon.maxUses)) * 100
                    )
                  );
                  const isBusy = mutatingId === coupon._id;

                  return (
                    <tr key={coupon._id} className="align-middle">
                      <td className="py-4 pr-4 font-mono text-xs font-semibold text-slate-900">
                        {coupon.code}
                      </td>
                      <td className="py-4 pr-4 text-slate-700">
                        {formatRuleSummary(coupon)}
                      </td>
                      <td className="py-4 pr-4">
                        <div className="w-36">
                          <div className="flex items-center justify-between text-xs tabular-nums text-slate-600">
                            <span>
                              {coupon.usedCount} / {coupon.maxUses}
                            </span>
                            <span>{usagePct}%</span>
                          </div>
                          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-slate-900 transition-all"
                              style={{ width: `${usagePct}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-4 pr-4 text-xs text-slate-600">
                        {formatExpiryDate(coupon.expiresAt)}
                      </td>
                      <td className="py-4 pr-4">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusClasses}`}
                        >
                          {statusLabel}
                        </span>
                      </td>
                      <td className="py-4 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleActive(coupon)}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            <Power className="h-3.5 w-3.5" />
                            {coupon.isActive ? 'Deactivate' : 'Activate'}
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => startEdit(coupon)}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </button>

                          {confirmDeleteId === coupon._id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDelete(coupon)}
                                className="inline-flex min-h-[44px] items-center rounded-lg bg-rose-700 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                              >
                                {isBusy ? 'Deleting...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteId('')}
                                className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(coupon._id)}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </button>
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
    </div>
  );
}
