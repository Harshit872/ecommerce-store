import dbConnect from '@/lib/db';
import RateLimitBucket from '@/models/RateLimitBucket';

/**
 * Extract the client IP address from reverse-proxy request headers.
 */
export function extractClientIp(request) {
  const forwardedFor = request?.headers?.get?.('x-forwarded-for');
  if (forwardedFor) {
    const firstIp = forwardedFor.split(',')[0]?.trim();
    if (firstIp) return firstIp;
  }

  const realIp = request?.headers?.get?.('x-real-ip')?.trim();
  if (realIp) return realIp;

  return 'unknown';
}

/**
 * Atomic MongoDB TTL-backed sliding/fixed window rate limiter.
 * Reusable across customer lookup (/api/orders/lookup) and AI chat (/api/chat).
 */
export async function checkRateLimit({
  key,
  limit,
  windowMs,
  now = new Date(),
  deps = {},
}) {
  const { connectFn = dbConnect, BucketModel = RateLimitBucket } = deps;
  await connectFn();

  const nextExpiresAt = new Date(now.getTime() + windowMs);

  let bucket = await BucketModel.findOneAndUpdate(
    { key, expiresAt: { $gt: now } },
    { $inc: { count: 1 } },
    { new: true }
  );

  if (!bucket) {
    try {
      bucket = await BucketModel.findOneAndUpdate(
        {
          key,
          $or: [{ expiresAt: { $lte: now } }, { expiresAt: { $exists: false } }],
        },
        { $set: { count: 1, expiresAt: nextExpiresAt } },
        { upsert: true, new: true }
      );
    } catch (err) {
      if (err?.code === 11000) {
        bucket = await BucketModel.findOneAndUpdate(
          { key, expiresAt: { $gt: now } },
          { $inc: { count: 1 } },
          { new: true }
        );
      } else {
        throw err;
      }
    }
  }

  const count = Number(bucket?.count || 1);
  const expiresAt = bucket?.expiresAt
    ? new Date(bucket.expiresAt)
    : nextExpiresAt;
  const allowed = count <= limit;
  const remaining = Math.max(0, limit - count);
  const retryAfterSeconds = allowed
    ? 0
    : Math.max(1, Math.ceil((expiresAt.getTime() - now.getTime()) / 1000));

  return {
    allowed,
    remaining,
    count,
    resetAt: expiresAt,
    retryAfterSeconds,
  };
}
