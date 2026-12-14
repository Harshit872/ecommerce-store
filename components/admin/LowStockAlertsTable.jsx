'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, AlertTriangle, ArrowUpRight } from 'lucide-react';

export default function LowStockAlertsTable({ alerts = [] }) {
  const router = useRouter();
  const [draftStocks, setDraftStocks] = useState({});
  const [savingKey, setSavingKey] = useState('');
  const [savedKey, setSavedKey] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  function getRowKey(alert) {
    return `${alert.productId}:${alert.sku}`;
  }

  function getStockValue(alert) {
    const key = getRowKey(alert);
    if (key in draftStocks) {
      return draftStocks[key];
    }
    return alert.stock === 0 ? 10 : alert.stock + 5;
  }

  async function handleRestock(alert) {
    const key = getRowKey(alert);
    const rawValue = String(getStockValue(alert)).trim();
    const numericValue = Number(rawValue);

    if (
      rawValue === '' ||
      !Number.isFinite(numericValue) ||
      !Number.isInteger(numericValue) ||
      numericValue < 0
    ) {
      setErrorMessage('Enter a valid non-negative whole number stock quantity.');
      return;
    }

    const parsedStock = numericValue;

    setErrorMessage('');
    setSavingKey(key);
    setSavedKey('');

    try {
      const response = await fetch(`/api/admin/products/${alert.productId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restock: {
            sku: alert.sku,
            stock: parsedStock,
          },
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setErrorMessage(payload?.error || 'Failed to restock variant.');
        return;
      }

      setSavedKey(key);
      router.refresh();
    } catch {
      setErrorMessage('Network error while restocking variant.');
    } finally {
      setSavingKey('');
    }
  }

  if (alerts.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Low-Stock Alerts
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Variants at or below 5 units across active products.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            <Check className="h-3.5 w-3.5" />
            Healthy Inventory
          </span>
        </div>
        <p className="mt-4 rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          All active variants are healthy (&gt; 5 units in stock).
        </p>
      </div>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <AlertTriangle className="h-5 w-5 text-amber-600" />
            Low-Stock Alerts
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Active variants with 5 or fewer units remaining. Restock inline or
            open the full product editor.
          </p>
        </div>
        <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold tabular-nums text-amber-700">
          {alerts.length} {alerts.length === 1 ? 'variant' : 'variants'} flagged
        </span>
      </div>

      {errorMessage && (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
        >
          {errorMessage}
        </p>
      )}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[680px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs font-semibold tracking-widest text-slate-400 uppercase">
              <th className="py-3 pr-4">Product &amp; Variant</th>
              <th className="py-3 pr-4">SKU</th>
              <th className="py-3 pr-4">Stock Status</th>
              <th className="py-3 pr-4">Quick Restock</th>
              <th className="py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {alerts.map((alert) => {
              const rowKey = getRowKey(alert);
              const isOut = alert.stock === 0;
              const isSaving = savingKey === rowKey;
              const isSaved = savedKey === rowKey;

              return (
                <tr key={rowKey} className="align-middle">
                  <td className="py-3.5 pr-4">
                    <p className="font-medium text-slate-900">
                      {alert.productName}
                    </p>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                      <span
                        className="inline-block h-3 w-3 rounded-full border border-slate-300"
                        style={{ backgroundColor: alert.colorHex || '#0f172a' }}
                        aria-hidden="true"
                      />
                      <span>
                        {alert.color} · Size {alert.size}
                      </span>
                    </div>
                  </td>
                  <td className="py-3.5 pr-4 font-mono text-xs text-slate-700">
                    {alert.sku}
                  </td>
                  <td className="py-3.5 pr-4">
                    {isOut ? (
                      <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold tabular-nums text-rose-700">
                        Out of Stock (0)
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold tabular-nums text-amber-700">
                        Low Stock ({alert.stock} left)
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 pr-4">
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        step={1}
                        aria-label={`New stock for ${alert.sku}`}
                        value={getStockValue(alert)}
                        onChange={(e) =>
                          setDraftStocks((prev) => ({
                            ...prev,
                            [rowKey]: e.target.value,
                          }))
                        }
                        className="min-h-[44px] w-20 rounded-lg border border-slate-200 bg-white px-2.5 text-sm font-medium tabular-nums text-slate-900 outline-none focus:border-slate-900"
                      />
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleRestock(alert)}
                        className="min-h-[44px] rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isSaving ? 'Saving...' : 'Restock'}
                      </button>
                      {isSaved && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <Check className="h-3.5 w-3.5" />
                          Saved
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 text-right">
                    <Link
                      href={`/admin/products?edit=${alert.productId}`}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:text-slate-900"
                    >
                      Edit Product
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
