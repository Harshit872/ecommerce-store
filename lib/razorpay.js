import crypto from 'node:crypto';
import Razorpay from 'razorpay';

/**
 * Lazily instantiate the Razorpay server client so builds succeed
 * even before Razorpay keys are configured in the environment.
 */
export function getRazorpayClient() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;

  if (!keyId || !keySecret) {
    const err = new Error('Razorpay credentials are not configured');
    err.statusCode = 503;
    throw err;
  }

  return new Razorpay({
    key_id: keyId,
    key_secret: keySecret,
  });
}

function timingSafeHexCompare(expectedHex, receivedHex) {
  if (!expectedHex || !receivedHex || typeof receivedHex !== 'string') {
    return false;
  }
  const a = Buffer.from(expectedHex, 'utf8');
  const b = Buffer.from(receivedHex.trim(), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Verify Razorpay Checkout client callback HMAC SHA256 signature
 * over `${razorpayOrderId}|${razorpayPaymentId}`.
 */
export function verifyRazorpayPaymentSignature({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  secret = process.env.RAZORPAY_KEY_SECRET,
}) {
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature || !secret) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  return timingSafeHexCompare(expected, razorpaySignature);
}

/**
 * Verify Razorpay webhook HMAC SHA256 signature over the exact raw request body.
 */
export function verifyRazorpayWebhookSignature({
  rawBody,
  signature,
  secret = process.env.RAZORPAY_WEBHOOK_SECRET,
}) {
  if (rawBody === undefined || rawBody === null || !signature || !secret) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');

  return timingSafeHexCompare(expected, signature);
}
