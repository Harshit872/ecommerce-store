import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import dbConnect from '@/lib/db';
import RateLimitBucket from '@/models/RateLimitBucket';

let cachedRedis = null;
let cachedRedisConfig = '';
const upstashLimiters = new Map();

function getUpstashLimiter(limit, windowMs, deps = {}) {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (deps.upstashLimiter) {
    return deps.upstashLimiter;
  }

  const RedisClass = deps.RedisClass || Redis;
  const RatelimitClass = deps.RatelimitClass || Ratelimit;

  const configKey = `${url}|${token}`;
  if (!cachedRedis || cachedRedisConfig !== configKey) {
    cachedRedis = new RedisClass({ url, token });
    cachedRedisConfig = configKey;
    upstashLimiters.clear();
  }

  const windowSeconds = Math.max(1, Math.ceil(windowMs / 1000));
  const limiterKey = `${limit}:${windowSeconds}`;
  if (deps.RatelimitClass || !upstashLimiters.has(limiterKey)) {
    const instance = new RatelimitClass({
      redis: cachedRedis,
      limiter: RatelimitClass.slidingWindow(limit, `${windowSeconds} s`),
      prefix: 'atelier:rl',
    });
    if (!deps.RatelimitClass) {
      upstashLimiters.set(limiterKey, instance);
    }
    return instance;
  }

  return upstashLimiters.get(limiterKey);
}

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
 * Distributed rate limiter adapter:
 * Uses Upstash Redis sliding-window when UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
 * are configured; otherwise falls back to the atomic MongoDB TTL RateLimitBucket.
 */
export async function checkRateLimit({
  key,
  limit,
  windowMs,
  now = new Date(),
  deps = {},
}) {
  const hasUpstashEnv = Boolean(
    process.env.UPSTASH_REDIS_REST_URL?.trim() &&
      process.env.UPSTASH_REDIS_REST_TOKEN?.trim()
  );
  const useMongoExplicitly = Boolean(deps.connectFn || deps.BucketModel);

  if (deps.upstashLimiter || (hasUpstashEnv && !useMongoExplicitly)) {
    const limiter = getUpstashLimiter(limit, windowMs, deps);
    const result = await limiter.limit(key);
    if (result?.pending && typeof result.pending.catch === 'function') {
      result.pending.catch(() => {});
    }

    const allowed = Boolean(result?.success);
    const remaining = Math.max(0, Number(result?.remaining ?? 0));
    const resetAt = result?.reset
      ? new Date(result.reset)
      : new Date(now.getTime() + windowMs);
    const retryAfterSeconds = allowed
      ? 0
      : Math.max(1, Math.ceil((resetAt.getTime() - now.getTime()) / 1000));
    const count = allowed ? Math.max(1, limit - remaining) : limit + 1;

    return {
      allowed,
      remaining,
      count,
      resetAt,
      retryAfterSeconds,
    };
  }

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
