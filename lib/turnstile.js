const TURNSTILE_VERIFY_URL =
  'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/**
 * Server-side Cloudflare Turnstile verification.
 * Fails closed on missing secret, missing token, network error, or non-true success.
 */
export async function verifyTurnstileToken({
  token,
  remoteip,
  deps = {},
} = {}) {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  const cleanToken = typeof token === 'string' ? token.trim() : '';

  if (!secret || !cleanToken) {
    return { success: false, errorCodes: ['missing-input'] };
  }

  const fetchFn = deps.fetchFn || fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    const formData = new URLSearchParams();
    formData.set('secret', secret);
    formData.set('response', cleanToken);
    if (remoteip && remoteip !== 'unknown') {
      formData.set('remoteip', remoteip);
    }

    const res = await fetchFn(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formData.toString(),
      signal: controller.signal,
    });

    if (!res?.ok) {
      return { success: false, errorCodes: ['verify-http-error'] };
    }

    const data = await res.json();
    if (data?.success !== true) {
      return {
        success: false,
        errorCodes: Array.isArray(data?.['error-codes'])
          ? data['error-codes']
          : ['verification-failed'],
      };
    }

    return { success: true, errorCodes: [] };
  } catch {
    return { success: false, errorCodes: ['network-error'] };
  } finally {
    clearTimeout(timer);
  }
}
