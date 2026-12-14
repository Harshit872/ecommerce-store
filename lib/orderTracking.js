/**
 * Pure customer order tracking helpers (safe for both RSC and client/unit tests).
 */

export const FULFILLMENT_STEPS = ['Placed', 'Packed', 'Shipped', 'Delivered'];

/**
 * Mask a guest customer's phone number, keeping only the last 4 digits.
 */
export function maskGuestPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  const clean = digits || String(phone || '').trim();
  if (!clean || clean.length <= 4) {
    return '****';
  }
  return '*'.repeat(Math.max(4, clean.length - 4)) + clean.slice(-4);
}

/**
 * Partially mask street line1 for token-only guest tracking views.
 */
export function maskStreetLine1(line1) {
  const trimmed = String(line1 || '').trim();
  if (!trimmed) return '***';

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 1) {
    return `${tokens[0].slice(0, 2)}***`;
  }

  const prefix = tokens.slice(0, 2).join(' ').slice(0, 18).trimEnd();
  return `${prefix} ***`;
}

/**
 * Authorize order detail access via owner userId, admin role, or HMAC receipt token.
 */
export function canAccessOrder({ order, session, token, verifyTokenFn }) {
  if (!order) {
    return { allowed: false, accessMode: null };
  }

  const isAdmin = session?.user?.role === 'admin';
  const ownsOrder =
    Boolean(session?.user?.id) &&
    Boolean(order.userId) &&
    String(order.userId) === String(session.user.id);

  if (ownsOrder) {
    return { allowed: true, accessMode: 'owner' };
  }

  if (isAdmin) {
    return { allowed: true, accessMode: 'admin' };
  }

  if (
    token &&
    typeof verifyTokenFn === 'function' &&
    verifyTokenFn({
      orderNumber: order.orderNumber,
      email: order.email,
      token,
    })
  ) {
    return { allowed: true, accessMode: 'guest_token' };
  }

  return { allowed: false, accessMode: null };
}
