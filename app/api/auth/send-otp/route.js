import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db';
import { checkRateLimit, extractClientIp } from '@/lib/rateLimit';
import { verifyTurnstileToken } from '@/lib/turnstile';
import { sendOtpEmail } from '@/lib/mailer';
import { hashOtp, sendOtpSchema } from '@/lib/signupAuth';
import PendingVerification from '@/models/PendingVerification';
import User from '@/models/User';

const IP_LIMIT = 5;
const IP_WINDOW_MS = 15 * 60 * 1000;
const EMAIL_LIMIT = 3;
const EMAIL_WINDOW_MS = 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const OTP_TTL_MS = 10 * 60 * 1000;

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = sendOtpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid registration data.' },
      { status: 400 }
    );
  }

  const clientIp = extractClientIp(request);
  const turnstileResult = await verifyTurnstileToken({
    token: parsed.data.turnstileToken,
    remoteip: clientIp,
  });
  if (!turnstileResult.success) {
    return NextResponse.json(
      { error: 'Security verification failed. Please try again.' },
      { status: 403 }
    );
  }

  const email = parsed.data.email.toLowerCase().trim();
  const name = parsed.data.name.trim();

  const ipRate = await checkRateLimit({
    key: `signup_otp_ip:${clientIp}`,
    limit: IP_LIMIT,
    windowMs: IP_WINDOW_MS,
  });
  if (!ipRate.allowed) {
    return NextResponse.json(
      { error: 'Too many verification requests. Please try again later.' },
      {
        status: 429,
        headers: { 'Retry-After': String(ipRate.retryAfterSeconds) },
      }
    );
  }

  const emailRate = await checkRateLimit({
    key: `signup_otp_email:${email}`,
    limit: EMAIL_LIMIT,
    windowMs: EMAIL_WINDOW_MS,
  });
  if (!emailRate.allowed) {
    return NextResponse.json(
      {
        error:
          'Too many verification requests for this email. Please try again later.',
      },
      {
        status: 429,
        headers: { 'Retry-After': String(emailRate.retryAfterSeconds) },
      }
    );
  }

  try {
    await dbConnect();

    const now = new Date();
    const existingPending = await PendingVerification.findOne({ email }).lean();
    if (existingPending?.lastSentAt) {
      const elapsedMs =
        now.getTime() - new Date(existingPending.lastSentAt).getTime();
      if (elapsedMs < RESEND_COOLDOWN_MS) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((RESEND_COOLDOWN_MS - elapsedMs) / 1000)
        );
        return NextResponse.json(
          {
            error: `Please wait ${retryAfterSeconds}s before requesting another code.`,
            retryAfterSeconds,
          },
          {
            status: 429,
            headers: { 'Retry-After': String(retryAfterSeconds) },
          }
        );
      }
    }

    const existingUser = await User.findOne({ email }).select('_id').lean();
    if (existingUser) {
      return NextResponse.json(
        {
          ok: true,
          message:
            'If this email is eligible, a 6-digit verification code has been sent.',
        },
        { status: 200 }
      );
    }

    const otp = crypto.randomInt(100000, 999999).toString();
    const otpHash = hashOtp(otp);
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

    await PendingVerification.findOneAndUpdate(
      { email },
      {
        $set: {
          name,
          email,
          passwordHash,
          otpHash,
          attempts: 0,
          lastSentAt: now,
          expiresAt,
        },
      },
      { upsert: true, new: true }
    );

    try {
      await sendOtpEmail({ to: email, name, otp });
    } catch (mailError) {
      console.error(
        'Signup OTP email send failed:',
        mailError?.message || 'SMTP error'
      );
      await PendingVerification.deleteOne({ email, lastSentAt: now }).catch(
        () => {}
      );
      return NextResponse.json(
        {
          error:
            'Unable to send verification email right now. Please try again.',
        },
        { status: 502 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        message:
          'If this email is eligible, a 6-digit verification code has been sent.',
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Send OTP error:', error?.message || 'Unknown error');
    return NextResponse.json(
      { error: 'Unable to process verification request right now.' },
      { status: 500 }
    );
  }
}
