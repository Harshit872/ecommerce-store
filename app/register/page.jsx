'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';

const TURNSTILE_SCRIPT_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get('callbackUrl') || '/';
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '';

  const [step, setStep] = useState('details'); // 'details' | 'verify'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);

  const turnstileContainerRef = useRef(null);
  const turnstileWidgetIdRef = useRef(null);

  const resetTurnstile = useCallback(() => {
    setTurnstileToken('');
    if (
      typeof window !== 'undefined' &&
      window.turnstile &&
      turnstileWidgetIdRef.current !== null
    ) {
      try {
        window.turnstile.reset(turnstileWidgetIdRef.current);
      } catch {
        // Ignore widget reset errors during unmount/remount
      }
    }
  }, []);

  useEffect(() => {
    if (!siteKey) return undefined;

    let cancelled = false;

    function mountWidget() {
      if (
        cancelled ||
        !turnstileContainerRef.current ||
        typeof window === 'undefined' ||
        !window.turnstile ||
        turnstileWidgetIdRef.current !== null
      ) {
        return;
      }

      turnstileContainerRef.current.innerHTML = '';
      turnstileWidgetIdRef.current = window.turnstile.render(
        turnstileContainerRef.current,
        {
          sitekey: siteKey,
          theme: 'light',
          callback: (token) => {
            if (!cancelled) setTurnstileToken(token || '');
          },
          'expired-callback': () => {
            if (!cancelled) setTurnstileToken('');
          },
          'error-callback': () => {
            if (!cancelled) setTurnstileToken('');
          },
        }
      );
    }

    if (window.turnstile) {
      mountWidget();
    } else {
      let script = document.querySelector('script[data-turnstile-script="true"]');
      if (!script) {
        script = document.createElement('script');
        script.src = TURNSTILE_SCRIPT_SRC;
        script.async = true;
        script.defer = true;
        script.dataset.turnstileScript = 'true';
        document.head.appendChild(script);
      }
      script.addEventListener('load', mountWidget);

      return () => {
        cancelled = true;
        script?.removeEventListener('load', mountWidget);
        if (
          typeof window !== 'undefined' &&
          window.turnstile &&
          turnstileWidgetIdRef.current !== null
        ) {
          try {
            window.turnstile.remove(turnstileWidgetIdRef.current);
          } catch {
            // Ignore cleanup errors
          }
          turnstileWidgetIdRef.current = null;
        }
      };
    }

    return () => {
      cancelled = true;
      if (
        typeof window !== 'undefined' &&
        window.turnstile &&
        turnstileWidgetIdRef.current !== null
      ) {
        try {
          window.turnstile.remove(turnstileWidgetIdRef.current);
        } catch {
          // Ignore cleanup errors
        }
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [siteKey, step]);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  async function requestOtp({ isResend = false } = {}) {
    setError('');
    setInfo('');

    if (!turnstileToken) {
      setError('Please complete the security verification first.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          email,
          password,
          turnstileToken,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (res.status === 429 && data.retryAfterSeconds) {
          setResendCooldown(Number(data.retryAfterSeconds));
        }
        setError(data.error || 'Unable to send verification code.');
        resetTurnstile();
        setLoading(false);
        return;
      }

      setResendCooldown(60);
      resetTurnstile();
      if (isResend) {
        setInfo('A new 6-digit verification code has been sent.');
      } else {
        setStep('verify');
        setInfo(`Enter the 6-digit code sent to ${email.trim()}.`);
      }
      setLoading(false);
    } catch {
      setError('Something went wrong. Please try again.');
      resetTurnstile();
      setLoading(false);
    }
  }

  async function handleSendOtpSubmit(e) {
    e.preventDefault();
    await requestOtp({ isResend: false });
  }

  async function handleVerifySubmit(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);

    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          otp: otp.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Verification failed.');
        setLoading(false);
        return;
      }

      const signInResult = await signIn('credentials', {
        email: email.trim().toLowerCase(),
        password,
        redirect: false,
      });

      if (signInResult?.error) {
        router.push(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`);
        return;
      }

      router.push(callbackUrl);
      router.refresh();
    } catch {
      setError('Something went wrong. Please try again.');
      setLoading(false);
    }
  }

  function handleChangeEmail() {
    setStep('details');
    setOtp('');
    setError('');
    setInfo('');
    resetTurnstile();
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-16">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          {step === 'details' ? 'Create your account' : 'Verify your email'}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {step === 'details'
            ? 'Join ATELIER for faster checkout and order tracking.'
            : 'We sent a 6-digit verification code. It expires in 10 minutes.'}
        </p>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        {info && (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
            {info}
          </div>
        )}

        {step === 'details' ? (
          <form onSubmit={handleSendOtpSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="name"
                className="block text-sm font-medium text-slate-700"
              >
                Full Name
              </label>
              <input
                id="name"
                type="text"
                required
                minLength={2}
                maxLength={80}
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
                placeholder="Aarav Sharma"
              />
            </div>

            <div>
              <label
                htmlFor="email"
                className="block text-sm font-medium text-slate-700"
              >
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                maxLength={254}
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
                placeholder="you@gmail.com"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-sm font-medium text-slate-700"
              >
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                minLength={8}
                maxLength={72}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
                placeholder="Minimum 8 characters"
              />
            </div>

            <div>
              {siteKey ? (
                <div ref={turnstileContainerRef} className="min-h-[65px]" />
              ) : (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Security verification is not configured.
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || !turnstileToken}
              className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
            >
              {loading ? 'Sending code...' : 'Send Verification Code'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifySubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="otp"
                className="block text-sm font-medium text-slate-700"
              >
                Verification Code
              </label>
              <input
                id="otp"
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                required
                maxLength={6}
                autoComplete="one-time-code"
                value={otp}
                onChange={(e) =>
                  setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-center text-lg font-semibold tracking-[0.35em] text-slate-900 outline-none focus:border-slate-900"
                placeholder="000000"
              />
            </div>

            <button
              type="submit"
              disabled={loading || otp.length !== 6}
              className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
            >
              {loading ? 'Verifying...' : 'Verify & Create Account'}
            </button>

            <div className="space-y-3 border-t border-slate-100 pt-4">
              {siteKey && (
                <div ref={turnstileContainerRef} className="min-h-[65px]" />
              )}

              <div className="flex items-center justify-between text-sm">
                <button
                  type="button"
                  onClick={() => requestOtp({ isResend: true })}
                  disabled={loading || resendCooldown > 0 || !turnstileToken}
                  className="font-medium text-slate-900 underline underline-offset-4 disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline"
                >
                  {resendCooldown > 0
                    ? `Resend code in ${resendCooldown}s`
                    : 'Resend code'}
                </button>

                <button
                  type="button"
                  onClick={handleChangeEmail}
                  disabled={loading}
                  className="text-slate-600 underline underline-offset-4 hover:text-slate-900 disabled:opacity-50"
                >
                  Change email
                </button>
              </div>
            </div>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-slate-600">
          Already have an account?{' '}
          <Link
            href={`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`}
            className="font-medium text-slate-900 underline underline-offset-4"
          >
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <RegisterForm />
    </Suspense>
  );
}
