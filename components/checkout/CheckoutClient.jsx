'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Clock,
  CreditCard,
  Loader2,
  Lock,
  RefreshCw,
  ShoppingBag,
  Tag,
  Truck,
  X,
} from 'lucide-react';
import { useCart } from '@/components/providers/CartProvider';
import { formatINR } from '@/lib/utils';
import {
  INDIAN_STATES,
  checkoutAddressSchema,
} from '@/lib/checkoutValidation';

const CHECKOUT_SESSION_KEY = 'atelier_checkout_session_v1';

function getOrCreateCheckoutSessionId() {
  if (typeof window === 'undefined') return '';
  try {
    const existing = window.sessionStorage.getItem(CHECKOUT_SESSION_KEY);
    if (existing) return existing;
    const created = window.crypto?.randomUUID
      ? window.crypto.randomUUID()
      : `chk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(CHECKOUT_SESSION_KEY, created);
    return created;
  } catch {
    return `chk_${Date.now()}`;
  }
}

function clearCheckoutSessionId() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(CHECKOUT_SESSION_KEY);
  } catch {
    // Ignore storage access errors
  }
}

function formatCountdown(seconds) {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = String(Math.floor(safe / 60)).padStart(2, '0');
  const secs = String(safe % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

function loadRazorpayScript() {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function CheckoutClient() {
  const router = useRouter();
  const { data: session, status: authStatus } = useSession();
  const { items, pricing: cartPricing, loading: cartLoading, clearCart } = useCart();

  const sessionIdRef = useRef('');
  const [sessionId, setSessionId] = useState('');
  const [lockStatus, setLockStatus] = useState('idle'); // idle | locking | active | conflict | expired | failed
  const [expiresAt, setExpiresAt] = useState(null);
  const [remainingSec, setRemainingSec] = useState(600);
  const [conflicts, setConflicts] = useState([]);
  const [lockMessage, setLockMessage] = useState('');

  const [email, setEmail] = useState('');
  const [address, setAddress] = useState({
    name: '',
    phone: '',
    line1: '',
    city: '',
    state: '',
    pincode: '',
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const prefilledRef = useRef(false);

  const [paymentMethod, setPaymentMethod] = useState('razorpay');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [quotedPricing, setQuotedPricing] = useState(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [verifyingPayment, setVerifyingPayment] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [paymentNotice, setPaymentNotice] = useState('');

  const minimalItems = useMemo(
    () =>
      items.map((item) => ({
        productId: item.productId,
        sku: item.sku,
        quantity: item.quantity,
      })),
    [items]
  );

  // Pre-fill contact details once from NextAuth session without overwriting user edits
  useEffect(() => {
    if (authStatus === 'authenticated' && session?.user && !prefilledRef.current) {
      prefilledRef.current = true;
      setEmail((prev) => prev || session.user.email || '');
      setAddress((prev) => ({
        ...prev,
        name: prev.name || session.user.name || '',
      }));
    }
  }, [authStatus, session]);

  const acquireLock = useCallback(
    async (activeSessionId, itemsToLock, { showSpinner = false } = {}) => {
      if (!activeSessionId || !itemsToLock?.length) return;
      if (showSpinner) {
        setLockStatus('locking');
        setConflicts([]);
        setLockMessage('');
        setSubmitError('');
      }

      try {
        const res = await fetch('/api/checkout/lock', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId: activeSessionId,
            items: itemsToLock,
          }),
        });
        const data = await res.json();

        setSessionId(activeSessionId);

        if (res.status === 409) {
          setLockStatus('conflict');
          setConflicts(data.conflicts || []);
          setExpiresAt(null);
          return;
        }

        if (!res.ok) {
          setLockStatus('failed');
          setLockMessage(data.error || 'Could not reserve inventory.');
          return;
        }

        const expiryMs = new Date(data.expiresAt).getTime();
        setExpiresAt(expiryMs);
        setRemainingSec(Math.max(0, Math.ceil((expiryMs - Date.now()) / 1000)));
        setConflicts([]);
        setLockMessage('');
        setLockStatus('active');
      } catch (err) {
        console.error('Lock acquisition failed:', err);
        setLockStatus('failed');
        setLockMessage('Unable to connect to reservation service.');
      }
    },
    []
  );

  // Initialize sessionId & lock cart variants immediately upon /checkout mount (D-01, D-02)
  useEffect(() => {
    if (cartLoading || minimalItems.length === 0) return;

    const id = sessionIdRef.current || getOrCreateCheckoutSessionId();
    sessionIdRef.current = id;
    void acquireLock(id, minimalItems);
  }, [cartLoading, minimalItems, acquireLock]);

  // 1-second countdown interval + automatic expiry release (D-04)
  useEffect(() => {
    if (lockStatus !== 'active' || !expiresAt) return;

    const tick = () => {
      const diffSec = Math.ceil((expiresAt - Date.now()) / 1000);
      if (diffSec <= 0) {
        setRemainingSec(0);
        setLockStatus('expired');
        const activeId = sessionIdRef.current || sessionId;
        if (activeId) {
          fetch('/api/checkout/release', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId: activeId }),
          }).catch(() => {});
        }
      } else {
        setRemainingSec(diffSec);
      }
    };

    const initialTimer = window.setTimeout(tick, 0);
    const interval = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [lockStatus, expiresAt, sessionId]);

  // Re-evaluate coupon quote if items change while a coupon is applied
  const applyCouponCode = useCallback(
    async (rawCode) => {
      const code = String(rawCode || '').trim().toUpperCase();
      if (!code || minimalItems.length === 0) return;

      setCouponLoading(true);
      setCouponError('');
      try {
        const res = await fetch('/api/pricing/quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: minimalItems, couponCode: code }),
        });
        const data = await res.json();
        if (!res.ok) {
          setCouponError(data.error || 'Failed to validate coupon.');
          return;
        }
        if (!data.pricing?.couponValid) {
          setAppliedCoupon(null);
          setQuotedPricing(null);
          setCouponError(data.pricing?.couponReason || 'Coupon is not valid.');
          return;
        }
        setAppliedCoupon(data.coupon?.code || code);
        setCouponInput(data.coupon?.code || code);
        setQuotedPricing(data.pricing);
      } catch {
        setCouponError('Unable to validate coupon right now.');
      } finally {
        setCouponLoading(false);
      }
    },
    [minimalItems]
  );

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setQuotedPricing(null);
    setCouponInput('');
    setCouponError('');
  };

  const handleBackToBag = async () => {
    const activeId = sessionIdRef.current || sessionId;
    if (activeId) {
      await fetch('/api/checkout/release', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: activeId }),
      }).catch(() => {});
    }
    sessionIdRef.current = '';
    clearCheckoutSessionId();
    router.push('/cart');
  };

  const handleReReserve = () => {
    const id = sessionIdRef.current || sessionId || getOrCreateCheckoutSessionId();
    sessionIdRef.current = id;
    setSessionId(id);
    setPaymentNotice('');
    acquireLock(id, minimalItems, { showSpinner: true });
  };

  const validateForm = () => {
    const parsed = checkoutAddressSchema.safeParse({
      email,
      shippingAddress: address,
    });

    if (!parsed.success) {
      const nextErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.');
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return null;
    }

    setFieldErrors({});
    return parsed.data;
  };

  const handleSubmitOrder = async (e) => {
    e.preventDefault();
    setSubmitError('');
    setPaymentNotice('');

    if (lockStatus !== 'active') {
      setSubmitError('Please reserve your items before placing the order.');
      return;
    }

    const validated = validateForm();
    if (!validated) {
      setSubmitError('Please fix the highlighted shipping fields.');
      return;
    }

    const activeSessionId = sessionIdRef.current || sessionId;
    setSubmitting(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: activeSessionId,
          items: minimalItems,
          couponCode: appliedCoupon,
          paymentMethod,
          email: validated.email,
          shippingAddress: validated.shippingAddress,
        }),
      });

      const data = await res.json();

      if (res.status === 409 && data.code === 'LOCK_EXPIRED') {
        setLockStatus('expired');
        setSubmitting(false);
        return;
      }

      if (!res.ok) {
        setSubmitError(data.error || 'Could not place your order.');
        setSubmitting(false);
        return;
      }

      if (paymentMethod === 'cod') {
        clearCheckoutSessionId();
        await clearCart();
        router.push(
          `/checkout/success?orderNumber=${encodeURIComponent(
            data.orderNumber
          )}&token=${encodeURIComponent(data.receiptToken)}`
        );
        return;
      }

      const sdkLoaded = await loadRazorpayScript();
      if (!sdkLoaded || !window.Razorpay) {
        setSubmitError(
          'Unable to load Razorpay Checkout. Please check your connection or choose Cash on Delivery.'
        );
        setSubmitting(false);
        return;
      }

      let paymentFailed = false;
      const rzp = new window.Razorpay({
        key: data.keyId,
        amount: data.amount,
        currency: data.currency || 'INR',
        name: 'ATELIER',
        description: `Order ${data.orderNumber}`,
        order_id: data.razorpayOrderId,
        prefill: {
          name: validated.shippingAddress.name,
          email: validated.email,
          contact: validated.shippingAddress.phone,
        },
        theme: { color: '#0f172a' },
        handler: async (response) => {
          setVerifyingPayment(true);
          try {
            const verifyRes = await fetch('/api/orders/verify-razorpay', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });
            const verifyData = await verifyRes.json();

            if (!verifyRes.ok) {
              setVerifyingPayment(false);
              setSubmitting(false);
              await fetch('/api/checkout/release', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sessionId: activeSessionId }),
              }).catch(() => {});
              setLockStatus('failed');
              setLockMessage(
                verifyData.error ||
                  'Payment verification failed and your temporary hold was released.'
              );
              return;
            }

            clearCheckoutSessionId();
            await clearCart();
            router.push(
              `/checkout/success?orderNumber=${encodeURIComponent(
                verifyData.orderNumber || data.orderNumber
              )}&token=${encodeURIComponent(
                verifyData.receiptToken || data.receiptToken
              )}`
            );
          } catch {
            setVerifyingPayment(false);
            setSubmitting(false);
            setSubmitError(
              'Network error while confirming payment. Check your orders or try again.'
            );
          }
        },
        modal: {
          ondismiss: () => {
            if (paymentFailed) return;
            setSubmitting(false);
            const left = expiresAt
              ? Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000))
              : remainingSec;
            if (left > 0) {
              setPaymentNotice(
                `Payment window closed. Your stock is still held for ${formatCountdown(
                  left
                )} — retry payment or choose Cash on Delivery.`
              );
            }
          },
        },
      });

      rzp.on('payment.failed', async () => {
        paymentFailed = true;
        setSubmitting(false);
        await fetch('/api/checkout/release', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: activeSessionId }),
        }).catch(() => {});
        setLockStatus('failed');
        setLockMessage(
          'Payment could not be completed and your temporary hold was released. Re-reserve stock to try again.'
        );
      });

      rzp.open();
    } catch (err) {
      console.error('Order submission error:', err);
      setSubmitError('Network error while submitting your order.');
      setSubmitting(false);
    }
  };

  const activePricing = quotedPricing || cartPricing;
  const isUrgent = lockStatus === 'active' && remainingSec < 120;
  const canSubmit = lockStatus === 'active' && !submitting && !verifyingPayment;

  if (cartLoading) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="h-12 w-full animate-pulse rounded-xl bg-slate-100" />
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="h-44 animate-pulse rounded-2xl bg-slate-100" />
            <div className="h-64 animate-pulse rounded-2xl bg-slate-100" />
          </div>
          <div className="h-80 animate-pulse rounded-2xl bg-slate-100 lg:col-span-5" />
        </div>
      </main>
    );
  }

  if (items.length === 0) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-6 py-20 text-center">
          <ShoppingBag className="mx-auto h-12 w-12 text-slate-300" />
          <h1 className="mt-4 text-2xl font-semibold text-slate-900">
            Your bag is empty
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Add apparel items to your bag before proceeding to checkout.
          </p>
          <Link
            href="/products"
            className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-slate-900 px-6 py-3 text-sm font-medium text-white hover:bg-slate-800"
          >
            Explore Collection
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </main>
    );
  }

  return (
    <div className="bg-white">
      {verifyingPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-lg">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-slate-900" />
            <h2 className="mt-4 text-lg font-semibold text-slate-900">
              Confirming payment...
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
              Verifying your Razorpay payment and finalizing your order. Please
              do not close this tab.
            </p>
          </div>
        </div>
      )}

      {/* Sticky 10-minute reservation countdown banner */}
      <div
        className={`sticky top-16 z-30 border-b px-4 py-2.5 transition-colors ${
          lockStatus === 'expired' || lockStatus === 'failed'
            ? 'border-rose-200 bg-rose-50 text-rose-800'
            : isUrgent || lockStatus === 'conflict'
            ? 'border-amber-200 bg-amber-50 text-amber-900'
            : 'border-emerald-200 bg-emerald-50 text-emerald-900'
        }`}
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 sm:px-2 lg:px-4">
          <div className="flex items-center gap-2 text-xs font-medium sm:text-sm">
            {lockStatus === 'idle' || lockStatus === 'locking' ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Reserving your variant stock for 10 minutes...</span>
              </>
            ) : lockStatus === 'active' ? (
              <>
                <Clock className="h-4 w-4 shrink-0" />
                <span>
                  Stock reserved for{' '}
                  <strong className="font-semibold tabular-nums">
                    {formatCountdown(remainingSec)}
                  </strong>{' '}
                  — complete checkout before your hold expires.
                </span>
              </>
            ) : lockStatus === 'conflict' ? (
              <>
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>
                  Some items in your bag are no longer available in the requested
                  quantity.
                </span>
              </>
            ) : (
              <>
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>
                  {lockMessage ||
                    'Your 10-minute stock hold expired. Re-reserve available items to continue.'}
                </span>
              </>
            )}
          </div>
          {lockStatus === 'active' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-semibold tabular-nums">
              <Lock className="h-3 w-3" />
              Hold active
            </span>
          )}
        </div>
      </div>

      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        {/* Header row */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-100 pb-6">
          <div>
            <span className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
              Checkout
            </span>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">
              Complete Your Order
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {authStatus === 'unauthenticated' && (
              <Link
                href="/login?callbackUrl=/checkout"
                className="text-xs font-medium text-slate-600 underline-offset-4 hover:text-slate-900 hover:underline sm:text-sm"
              >
                Already have an account? Sign in
              </Link>
            )}
            <button
              type="button"
              onClick={handleBackToBag}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:border-slate-300 hover:text-slate-900 sm:text-sm"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Bag
            </button>
          </div>
        </div>

        {/* Insufficient stock conflict banner (D-03) */}
        {lockStatus === 'conflict' && (
          <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-6">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <div className="flex-1">
                <h2 className="text-base font-semibold text-amber-900">
                  Stock changed before checkout lock
                </h2>
                <p className="mt-1 text-sm text-amber-800">
                  Some items in your bag are no longer available in the requested
                  quantity. Return to your bag to adjust quantities.
                </p>
                {conflicts.length > 0 && (
                  <ul className="mt-3 space-y-1.5 text-sm text-amber-900">
                    {conflicts.map((c) => (
                      <li key={`${c.productId}:${c.sku}`} className="font-medium">
                        • {c.name} ({c.color}, {c.size}): requested {c.requestedQty},{' '}
                        {c.availableStock === 0
                          ? 'Out of stock'
                          : `only ${c.availableStock} left`}
                      </li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  onClick={handleBackToBag}
                  className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
                >
                  Return to Bag
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Expired / Failed hold recovery panel (D-04) */}
        {(lockStatus === 'expired' || lockStatus === 'failed') && (
          <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
                <div>
                  <h2 className="text-base font-semibold text-rose-900">
                    Reservation expired or released
                  </h2>
                  <p className="mt-1 text-sm text-rose-800">
                    {lockMessage ||
                      'Your 10-minute stock hold expired. Re-reserve available items to continue.'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleReReserve}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
                >
                  <RefreshCw className="h-4 w-4" />
                  Re-reserve for 10 min
                </button>
                <button
                  type="button"
                  onClick={handleBackToBag}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Return to Bag
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Two-column checkout layout (D-05) */}
        <form
          onSubmit={handleSubmitOrder}
          noValidate
          className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10"
        >
          {/* Left Column: Contact, Shipping Address & Payment Method */}
          <div className="space-y-6 lg:col-span-7">
            {/* Contact */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="text-lg font-semibold text-slate-900">
                1. Contact Details
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                We&apos;ll send your order confirmation and tracking updates here.
              </p>

              <div className="mt-4">
                <label
                  htmlFor="checkout-email"
                  className="block text-xs font-medium text-slate-700"
                >
                  Email Address
                </label>
                <input
                  id="checkout-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className={`mt-1.5 w-full rounded-lg border px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/10 ${
                    fieldErrors.email
                      ? 'border-rose-500 focus:border-rose-500'
                      : 'border-slate-200 focus:border-slate-900'
                  }`}
                />
                {fieldErrors.email && (
                  <p className="mt-1 text-xs text-rose-600">{fieldErrors.email}</p>
                )}
              </div>
            </section>

            {/* Shipping Address */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="text-lg font-semibold text-slate-900">
                2. Shipping Address
              </h2>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="checkout-name"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Full Name
                  </label>
                  <input
                    id="checkout-name"
                    type="text"
                    value={address.name}
                    onChange={(e) =>
                      setAddress((prev) => ({ ...prev, name: e.target.value }))
                    }
                    placeholder="Aarav Sharma"
                    className={`mt-1.5 w-full rounded-lg border px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/10 ${
                      fieldErrors['shippingAddress.name']
                        ? 'border-rose-500'
                        : 'border-slate-200 focus:border-slate-900'
                    }`}
                  />
                  {fieldErrors['shippingAddress.name'] && (
                    <p className="mt-1 text-xs text-rose-600">
                      {fieldErrors['shippingAddress.name']}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="checkout-phone"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Mobile Number (India)
                  </label>
                  <input
                    id="checkout-phone"
                    type="tel"
                    value={address.phone}
                    onChange={(e) =>
                      setAddress((prev) => ({ ...prev, phone: e.target.value }))
                    }
                    placeholder="9876543210"
                    className={`mt-1.5 w-full rounded-lg border px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/10 ${
                      fieldErrors['shippingAddress.phone']
                        ? 'border-rose-500'
                        : 'border-slate-200 focus:border-slate-900'
                    }`}
                  />
                  {fieldErrors['shippingAddress.phone'] && (
                    <p className="mt-1 text-xs text-rose-600">
                      {fieldErrors['shippingAddress.phone']}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="checkout-line1"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Street Address, Flat / House No.
                  </label>
                  <input
                    id="checkout-line1"
                    type="text"
                    value={address.line1}
                    onChange={(e) =>
                      setAddress((prev) => ({ ...prev, line1: e.target.value }))
                    }
                    placeholder="42 Indiranagar 100ft Road, Apt 4B"
                    className={`mt-1.5 w-full rounded-lg border px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/10 ${
                      fieldErrors['shippingAddress.line1']
                        ? 'border-rose-500'
                        : 'border-slate-200 focus:border-slate-900'
                    }`}
                  />
                  {fieldErrors['shippingAddress.line1'] && (
                    <p className="mt-1 text-xs text-rose-600">
                      {fieldErrors['shippingAddress.line1']}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="checkout-city"
                    className="block text-xs font-medium text-slate-700"
                  >
                    City
                  </label>
                  <input
                    id="checkout-city"
                    type="text"
                    value={address.city}
                    onChange={(e) =>
                      setAddress((prev) => ({ ...prev, city: e.target.value }))
                    }
                    placeholder="Bengaluru"
                    className={`mt-1.5 w-full rounded-lg border px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/10 ${
                      fieldErrors['shippingAddress.city']
                        ? 'border-rose-500'
                        : 'border-slate-200 focus:border-slate-900'
                    }`}
                  />
                  {fieldErrors['shippingAddress.city'] && (
                    <p className="mt-1 text-xs text-rose-600">
                      {fieldErrors['shippingAddress.city']}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="checkout-state"
                    className="block text-xs font-medium text-slate-700"
                  >
                    State / UT
                  </label>
                  <select
                    id="checkout-state"
                    value={address.state}
                    onChange={(e) =>
                      setAddress((prev) => ({ ...prev, state: e.target.value }))
                    }
                    className={`mt-1.5 w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/10 ${
                      fieldErrors['shippingAddress.state']
                        ? 'border-rose-500'
                        : 'border-slate-200 focus:border-slate-900'
                    }`}
                  >
                    <option value="">Select state</option>
                    {INDIAN_STATES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  {fieldErrors['shippingAddress.state'] && (
                    <p className="mt-1 text-xs text-rose-600">
                      {fieldErrors['shippingAddress.state']}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="checkout-pincode"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Pincode (6 digits)
                  </label>
                  <input
                    id="checkout-pincode"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={address.pincode}
                    onChange={(e) =>
                      setAddress((prev) => ({
                        ...prev,
                        pincode: e.target.value.replace(/\D/g, '').slice(0, 6),
                      }))
                    }
                    placeholder="560038"
                    className={`mt-1.5 w-full rounded-lg border px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/10 ${
                      fieldErrors['shippingAddress.pincode']
                        ? 'border-rose-500'
                        : 'border-slate-200 focus:border-slate-900'
                    }`}
                  />
                  {fieldErrors['shippingAddress.pincode'] && (
                    <p className="mt-1 text-xs text-rose-600">
                      {fieldErrors['shippingAddress.pincode']}
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* Payment Method (D-09) */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="text-lg font-semibold text-slate-900">
                3. Payment Method
              </h2>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label
                  className={`flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
                    paymentMethod === 'razorpay'
                      ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="razorpay"
                    checked={paymentMethod === 'razorpay'}
                    onChange={() => setPaymentMethod('razorpay')}
                    className="mt-1 accent-slate-900"
                  />
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                      <CreditCard className="h-4 w-4" />
                      Razorpay Online
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      UPI, Cards, Netbanking & Wallets
                    </p>
                  </div>
                </label>

                <label
                  className={`flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
                    paymentMethod === 'cod'
                      ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="cod"
                    checked={paymentMethod === 'cod'}
                    onChange={() => setPaymentMethod('cod')}
                    className="mt-1 accent-slate-900"
                  />
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                      <Truck className="h-4 w-4" />
                      Cash on Delivery
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Pay in cash or UPI upon delivery · Free
                    </p>
                  </div>
                </label>
              </div>

              {paymentNotice && (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 sm:text-sm">
                  {paymentNotice}
                </div>
              )}

              {submitError && (
                <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 sm:text-sm">
                  {submitError}
                </div>
              )}

              <button
                type="submit"
                disabled={!canSubmit}
                className="mt-6 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-6 py-3.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Processing order...
                  </>
                ) : paymentMethod === 'razorpay' ? (
                  `Pay ${formatINR(activePricing.total)} via Razorpay`
                ) : (
                  `Place COD Order · ${formatINR(activePricing.total)}`
                )}
              </button>
            </section>
          </div>

          {/* Right Column: Sticky Order Summary + Promo Coupon (D-05, D-13) */}
          <aside className="lg:col-span-5">
            <div className="sticky top-32 rounded-2xl border border-slate-200 bg-slate-50 p-6">
              <h2 className="text-lg font-semibold text-slate-900">
                Order Summary
              </h2>

              <ul className="mt-4 divide-y divide-slate-200">
                {items.map((item) => (
                  <li
                    key={`${item.productId}:${item.sku}`}
                    className="flex items-center gap-3 py-3"
                  >
                    <div className="relative h-16 w-12 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-white">
                      <Image
                        src={
                          item.image ||
                          'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=400&q=80'
                        }
                        alt={item.name}
                        fill
                        sizes="48px"
                        className="object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900">
                        {item.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {item.color} · {item.size} × {item.quantity}
                      </p>
                    </div>
                    <p className="text-sm font-medium tabular-nums text-slate-900">
                      {formatINR(item.unitPrice * item.quantity)}
                    </p>
                  </li>
                ))}
              </ul>

              {/* Promo Coupon Box */}
              <div className="mt-5 border-t border-slate-200 pt-5">
                <label
                  htmlFor="promo-code"
                  className="block text-xs font-medium text-slate-700"
                >
                  Promo Coupon
                </label>

                {appliedCoupon ? (
                  <div className="mt-2 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                    <span className="inline-flex items-center gap-1.5">
                      <Tag className="h-3.5 w-3.5" />
                      {appliedCoupon} applied (−{formatINR(activePricing.discount)})
                    </span>
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      className="inline-flex items-center gap-1 text-emerald-900 underline"
                    >
                      <X className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="mt-2 flex gap-2">
                      <input
                        id="promo-code"
                        type="text"
                        value={couponInput}
                        onChange={(e) =>
                          setCouponInput(e.target.value.toUpperCase())
                        }
                        placeholder="FIRST20"
                        className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm uppercase text-slate-900 outline-none focus:border-slate-900"
                      />
                      <button
                        type="button"
                        disabled={couponLoading || !couponInput.trim()}
                        onClick={() => applyCouponCode(couponInput)}
                        className="min-h-[44px] shrink-0 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:bg-slate-300"
                      >
                        {couponLoading ? 'Applying...' : 'Apply'}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => applyCouponCode('FIRST20')}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      <Tag className="h-3 w-3" />
                      Try <span className="font-semibold underline">FIRST20</span> for
                      20% off
                    </button>
                  </>
                )}

                {couponError && (
                  <p className="mt-1.5 text-xs text-rose-600">{couponError}</p>
                )}
              </div>

              {/* Authoritative INR Breakdown */}
              <div className="mt-5 space-y-2.5 border-t border-slate-200 pt-5 text-sm text-slate-600">
                <div className="flex items-center justify-between">
                  <span>Subtotal</span>
                  <span className="font-medium tabular-nums text-slate-900">
                    {formatINR(activePricing.subtotal)}
                  </span>
                </div>

                {activePricing.discount > 0 && (
                  <div className="flex items-center justify-between text-emerald-700">
                    <span>Promo Discount</span>
                    <span className="font-medium tabular-nums">
                      −{formatINR(activePricing.discount)}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <span>Shipping</span>
                  <span className="font-medium tabular-nums text-slate-900">
                    {activePricing.shipping === 0
                      ? 'Free'
                      : formatINR(activePricing.shipping)}
                  </span>
                </div>

                <div className="border-t border-slate-200 pt-3">
                  <div className="flex items-center justify-between text-base font-semibold text-slate-900">
                    <span>Total</span>
                    <span className="tabular-nums">
                      {formatINR(activePricing.total)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Inclusive of 12% GST ({formatINR(activePricing.gst)})
                  </p>
                </div>
              </div>
            </div>
          </aside>
        </form>
      </main>
    </div>
  );
}
