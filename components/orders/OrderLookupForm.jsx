'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Search } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function OrderLookupForm({ compact = false }) {
  const router = useRouter();
  const [orderNumber, setOrderNumber] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [retryAfter, setRetryAfter] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (retryAfter <= 0) return undefined;

    const timer = setInterval(() => {
      setRetryAfter((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [retryAfter]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (loading || retryAfter > 0) return;

    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/orders/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber: orderNumber.trim(),
          email: email.trim(),
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.status === 429) {
        const seconds = Number(data.retryAfterSeconds) || 60;
        setRetryAfter(seconds);
        setError(
          data.error ||
            'Too many lookup attempts. Please wait a few minutes before trying again.'
        );
        setLoading(false);
        return;
      }

      if (!res.ok) {
        setError(
          data.error ||
            'No matching order found for that order number and email.'
        );
        setLoading(false);
        return;
      }

      if (data.redirectUrl) {
        router.push(data.redirectUrl);
        return;
      }

      setError('Unable to open order details. Please try again.');
      setLoading(false);
    } catch {
      setError('Network error while looking up your order. Please try again.');
      setLoading(false);
    }
  }

  const minutes = Math.floor(retryAfter / 60);
  const seconds = String(retryAfter % 60).padStart(2, '0');

  return (
    <form
      onSubmit={handleSubmit}
      className={cn(
        'rounded-2xl border border-slate-200 bg-white',
        compact ? 'p-5' : 'p-6 sm:p-8 shadow-xs'
      )}
    >
      {(error || retryAfter > 0) && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">
              {retryAfter > 0
                ? 'Too many lookup attempts. Please wait a few minutes before trying again.'
                : error}
            </p>
            {retryAfter > 0 && (
              <p className="mt-1 text-xs tabular-nums text-rose-600">
                Try again in {minutes}:{seconds} ({retryAfter}s)
              </p>
            )}
          </div>
        </div>
      )}

      <div className={cn('grid gap-4', compact ? 'sm:grid-cols-2' : 'grid-cols-1')}>
        <div>
          <label
            htmlFor={compact ? 'lookup-order-compact' : 'lookup-order'}
            className="block text-xs font-medium text-slate-700"
          >
            Order Number
          </label>
          <input
            id={compact ? 'lookup-order-compact' : 'lookup-order'}
            type="text"
            required
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value)}
            placeholder="ATL-20261214-A1B2C3"
            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm uppercase text-slate-900 placeholder:normal-case placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor={compact ? 'lookup-email-compact' : 'lookup-email'}
            className="block text-xs font-medium text-slate-700"
          >
            Checkout Email
          </label>
          <input
            id={compact ? 'lookup-email-compact' : 'lookup-email'}
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={loading || retryAfter > 0}
        className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Search className="h-4 w-4" />
        <span>{loading ? 'Searching...' : 'Track Order'}</span>
      </button>
    </form>
  );
}
