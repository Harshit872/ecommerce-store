import crypto from 'node:crypto';
import { z } from 'zod';

export const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'mailinator.com',
  'tempmail.com',
  '10minutemail.com',
  'guerrillamail.com',
  'yopmail.com',
]);

/**
 * Returns true if the email uses a blocked or disposable domain.
 */
export function isDisposableEmail(email) {
  if (typeof email !== 'string') return false;
  const atIndex = email.lastIndexOf('@');
  if (atIndex === -1) return false;
  const domain = email
    .slice(atIndex + 1)
    .trim()
    .toLowerCase();
  if (!domain) return false;

  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
    return true;
  }

  for (const blocked of DISPOSABLE_EMAIL_DOMAINS) {
    if (domain.endsWith(`.${blocked}`)) {
      return true;
    }
  }

  return false;
}

export const sendOtpSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(80, 'Name must be at most 80 characters'),
  email: z
    .email('Please enter a valid email address')
    .max(254, 'Email address is too long')
    .refine((val) => !isDisposableEmail(val), {
      error: 'Please use a valid permanent email address.',
    }),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password must be at most 72 characters'),
  turnstileToken: z
    .string()
    .trim()
    .min(1, 'Please complete the security verification')
    .max(4096, 'Invalid security verification token'),
});

export const verifyOtpSchema = z.object({
  email: z
    .email('Please enter a valid email address')
    .max(254, 'Email address is too long'),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Verification code must be 6 digits'),
});

export function hashOtp(otp) {
  return crypto.createHash('sha256').update(String(otp)).digest('hex');
}

/**
 * Constant-time SHA-256 hex comparison for 6-digit OTP verification.
 */
export function verifyOtpHash(candidateOtp, storedOtpHashHex) {
  if (typeof candidateOtp !== 'string' || typeof storedOtpHashHex !== 'string') {
    return false;
  }
  const candidateBuf = Buffer.from(hashOtp(candidateOtp), 'hex');
  const storedBuf = Buffer.from(storedOtpHashHex, 'hex');
  if (
    candidateBuf.length === 0 ||
    candidateBuf.length !== storedBuf.length
  ) {
    return false;
  }
  return crypto.timingSafeEqual(candidateBuf, storedBuf);
}
