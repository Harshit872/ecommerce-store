import { NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db';
import { checkRateLimit, extractClientIp } from '@/lib/rateLimit';
import { verifyOtpHash, verifyOtpSchema } from '@/lib/signupAuth';
import PendingVerification from '@/models/PendingVerification';
import User from '@/models/User';

const VERIFY_IP_LIMIT = 15;
const VERIFY_IP_WINDOW_MS = 15 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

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

  const parsed = verifyOtpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid verification data.' },
      { status: 400 }
    );
  }

  const clientIp = extractClientIp(request);
  const ipRate = await checkRateLimit({
    key: `signup_verify_ip:${clientIp}`,
    limit: VERIFY_IP_LIMIT,
    windowMs: VERIFY_IP_WINDOW_MS,
  });
  if (!ipRate.allowed) {
    return NextResponse.json(
      { error: 'Too many verification attempts. Please try again later.' },
      {
        status: 429,
        headers: { 'Retry-After': String(ipRate.retryAfterSeconds) },
      }
    );
  }

  const email = parsed.data.email.toLowerCase().trim();

  try {
    await dbConnect();

    const now = new Date();
    const pending = await PendingVerification.findOne({ email });

    if (!pending || new Date(pending.expiresAt) <= now) {
      if (pending) {
        await PendingVerification.deleteOne({ _id: pending._id });
      }
      return NextResponse.json(
        {
          error:
            'Verification code is invalid or has expired. Please request a new code.',
        },
        { status: 400 }
      );
    }

    if (Number(pending.attempts || 0) >= MAX_OTP_ATTEMPTS) {
      await PendingVerification.deleteOne({ _id: pending._id });
      return NextResponse.json(
        {
          error:
            'Too many invalid attempts. Please request a new verification code.',
        },
        { status: 429 }
      );
    }

    const isMatch = verifyOtpHash(parsed.data.otp, pending.otpHash);
    if (!isMatch) {
      const updated = await PendingVerification.findOneAndUpdate(
        { _id: pending._id },
        { $inc: { attempts: 1 } },
        { new: true }
      );
      const nextAttempts = Number(
        updated?.attempts ?? Number(pending.attempts || 0) + 1
      );

      if (nextAttempts >= MAX_OTP_ATTEMPTS) {
        await PendingVerification.deleteOne({ _id: pending._id });
        return NextResponse.json(
          {
            error:
              'Too many invalid attempts. Please request a new verification code.',
          },
          { status: 429 }
        );
      }

      return NextResponse.json(
        { error: 'Invalid verification code. Please try again.' },
        { status: 400 }
      );
    }

    try {
      const user = new User({
        name: pending.name,
        email: pending.email,
        password: pending.passwordHash,
        role: 'customer',
        emailVerified: now,
      });
      user.$locals = { skipPasswordHash: true };
      await user.save();
    } catch (createErr) {
      if (createErr?.code === 11000) {
        await PendingVerification.deleteOne({ _id: pending._id }).catch(
          () => {}
        );
        return NextResponse.json(
          { error: 'An account with this email already exists. Please sign in.' },
          { status: 409 }
        );
      }
      throw createErr;
    }

    await PendingVerification.deleteOne({ _id: pending._id });

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    console.error('Verify OTP error:', error?.message || 'Unknown error');
    return NextResponse.json(
      { error: 'Unable to verify code right now.' },
      { status: 500 }
    );
  }
}
