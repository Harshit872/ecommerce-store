import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  dbConnect: vi.fn(),
  checkRateLimit: vi.fn(),
  extractClientIp: vi.fn(),
  verifyTurnstileToken: vi.fn(),
  sendMail: vi.fn(),
  createTransport: vi.fn(),
  pendingFindOne: vi.fn(),
  pendingFindOneAndUpdate: vi.fn(),
  pendingDeleteOne: vi.fn(),
  userFindOne: vi.fn(),
  userSave: vi.fn(),
  userCtorSpy: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  dbConnect: mocks.dbConnect,
  default: mocks.dbConnect,
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: mocks.checkRateLimit,
  extractClientIp: mocks.extractClientIp,
}));

vi.mock('@/lib/turnstile', async () => {
  const actual = await vi.importActual('@/lib/turnstile');
  return {
    ...actual,
    verifyTurnstileToken: mocks.verifyTurnstileToken,
  };
});

vi.mock('nodemailer', () => ({
  default: {
    createTransport: mocks.createTransport,
  },
  createTransport: mocks.createTransport,
}));

vi.mock('@/models/PendingVerification', () => ({
  default: {
    findOne: mocks.pendingFindOne,
    findOneAndUpdate: mocks.pendingFindOneAndUpdate,
    deleteOne: mocks.pendingDeleteOne,
  },
}));

vi.mock('@/models/User', () => {
  class MockUser {
    constructor(data) {
      mocks.userCtorSpy(data);
      Object.assign(this, data);
      this.$locals = {};
    }
    save() {
      return mocks.userSave(this);
    }
  }
  MockUser.findOne = mocks.userFindOne;
  return { default: MockUser };
});

import bcrypt from 'bcryptjs';
import { POST as sendOtpPost } from '@/app/api/auth/send-otp/route';
import { POST as verifyOtpPost } from '@/app/api/auth/verify-otp/route';
import { POST as registerPost } from '@/app/api/auth/register/route';
import { DISPOSABLE_EMAIL_DOMAINS, hashOtp, isDisposableEmail } from '@/lib/signupAuth';

function makeJsonReq(url, body) {
  return new Request(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': '203.0.113.42',
    },
    body: JSON.stringify(body),
  });
}

describe('Signup OTP — Turnstile, Mailer, Send/Verify OTP & Auth compatibility', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GMAIL_SMTP_USER = 'atelier.test@gmail.com';
    process.env.GMAIL_SMTP_APP_PASSWORD = 'abcd efgh ijkl mnop';
    process.env.TURNSTILE_SECRET_KEY = 'turnstile-secret';

    mocks.dbConnect.mockResolvedValue({});
    mocks.extractClientIp.mockReturnValue('203.0.113.42');
    mocks.checkRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 4,
      count: 1,
      resetAt: new Date(Date.now() + 60_000),
      retryAfterSeconds: 0,
    });
    mocks.verifyTurnstileToken.mockResolvedValue({ success: true, errorCodes: [] });
    mocks.sendMail.mockResolvedValue({ messageId: 'msg-1' });
    mocks.createTransport.mockReturnValue({ sendMail: mocks.sendMail });
    mocks.pendingFindOne.mockReturnValue({ lean: vi.fn().mockResolvedValue(null) });
    mocks.pendingFindOneAndUpdate.mockResolvedValue({});
    mocks.pendingDeleteOne.mockResolvedValue({ deletedCount: 1 });
    mocks.userFindOne.mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue(null),
      }),
    });
    mocks.userSave.mockResolvedValue({});
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('verifyTurnstileToken fails closed when secret is missing, network fails, or success !== true', async () => {
    const { verifyTurnstileToken: realVerifyTurnstileToken } =
      await vi.importActual('@/lib/turnstile');

    delete process.env.TURNSTILE_SECRET_KEY;
    const missingSecret = await realVerifyTurnstileToken({
      token: 'tok',
      deps: { fetchFn: vi.fn() },
    });
    expect(missingSecret.success).toBe(false);

    process.env.TURNSTILE_SECRET_KEY = 'secret';
    const failedVerify = await realVerifyTurnstileToken({
      token: 'tok',
      deps: {
        fetchFn: vi.fn().mockResolvedValue({
          ok: true,
          json: async () => ({ success: false, 'error-codes': ['invalid-input-response'] }),
        }),
      },
    });
    expect(failedVerify.success).toBe(false);

    const networkErr = await realVerifyTurnstileToken({
      token: 'tok',
      deps: { fetchFn: vi.fn().mockRejectedValue(new Error('timeout')) },
    });
    expect(networkErr.success).toBe(false);

    const okRes = await realVerifyTurnstileToken({
      token: 'tok',
      remoteip: '203.0.113.42',
      deps: {
        fetchFn: vi.fn().mockResolvedValue({
          ok: true,
          json: async () => ({ success: true }),
        }),
      },
    });
    expect(okRes.success).toBe(true);
  });

  it('rejects all configured disposable email domains and >72-char passwords before Turnstile/DB', async () => {
    for (const domain of DISPOSABLE_EMAIL_DOMAINS) {
      expect(isDisposableEmail(`user@${domain}`)).toBe(true);
      const res = await sendOtpPost(
        makeJsonReq('http://localhost/api/auth/send-otp', {
          name: 'Aarav',
          email: `user@${domain}`,
          password: 'password123',
          turnstileToken: 'tok',
        })
      );
      expect(res.status).toBe(400);
    }

    const longPwdRes = await sendOtpPost(
      makeJsonReq('http://localhost/api/auth/send-otp', {
        name: 'Aarav',
        email: 'aarav@gmail.com',
        password: 'x'.repeat(73),
        turnstileToken: 'tok',
      })
    );
    expect(longPwdRes.status).toBe(400);
    expect(mocks.verifyTurnstileToken).not.toHaveBeenCalled();
    expect(mocks.dbConnect).not.toHaveBeenCalled();
  });

  it('returns 403 when Turnstile verification fails before DB or email', async () => {
    mocks.verifyTurnstileToken.mockResolvedValueOnce({
      success: false,
      errorCodes: ['invalid-input-response'],
    });

    const res = await sendOtpPost(
      makeJsonReq('http://localhost/api/auth/send-otp', {
        name: 'Aarav',
        email: 'aarav@gmail.com',
        password: 'password123',
        turnstileToken: 'bad-token',
      })
    );

    expect(res.status).toBe(403);
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
    expect(mocks.dbConnect).not.toHaveBeenCalled();
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });

  it('returns 429 with Retry-After when IP or email rate limit is exceeded', async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      count: 6,
      resetAt: new Date(Date.now() + 300_000),
      retryAfterSeconds: 300,
    });

    const res = await sendOtpPost(
      makeJsonReq('http://localhost/api/auth/send-otp', {
        name: 'Aarav',
        email: 'aarav@gmail.com',
        password: 'password123',
        turnstileToken: 'tok',
      })
    );

    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('300');
    expect(mocks.dbConnect).not.toHaveBeenCalled();
  });

  it('enforces 60s resend cooldown via PendingVerification.lastSentAt with 429 + Retry-After', async () => {
    mocks.pendingFindOne.mockReturnValueOnce({
      lean: vi.fn().mockResolvedValue({
        email: 'aarav@gmail.com',
        lastSentAt: new Date(Date.now() - 15_000),
      }),
    });

    const res = await sendOtpPost(
      makeJsonReq('http://localhost/api/auth/send-otp', {
        name: 'Aarav',
        email: 'aarav@gmail.com',
        password: 'password123',
        turnstileToken: 'tok',
      })
    );

    expect(res.status).toBe(429);
    const retryAfter = Number(res.headers.get('Retry-After'));
    expect(retryAfter).toBeGreaterThanOrEqual(40);
    expect(retryAfter).toBeLessThanOrEqual(46);
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });

  it('returns generic 200 without sending email if User already exists', async () => {
    mocks.userFindOne.mockReturnValueOnce({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({ _id: 'existing-user-id' }),
      }),
    });

    const res = await sendOtpPost(
      makeJsonReq('http://localhost/api/auth/send-otp', {
        name: 'Aarav',
        email: 'aarav@gmail.com',
        password: 'password123',
        turnstileToken: 'tok',
      })
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(mocks.pendingFindOneAndUpdate).not.toHaveBeenCalled();
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });

  it('stores SHA-256 otpHash and bcrypt passwordHash, and sends Gmail SMTP email with stripped app password', async () => {
    const res = await sendOtpPost(
      makeJsonReq('http://localhost/api/auth/send-otp', {
        name: 'Aarav Sharma',
        email: 'Aarav@Gmail.com',
        password: 'password123',
        turnstileToken: 'tok',
      })
    );

    expect(res.status).toBe(200);
    expect(mocks.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        pool: false,
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 10000,
        auth: {
          user: 'atelier.test@gmail.com',
          pass: 'abcdefghijklmnop',
        },
      })
    );

    const upsertSet = mocks.pendingFindOneAndUpdate.mock.calls[0][1].$set;
    expect(upsertSet.email).toBe('aarav@gmail.com');
    expect(upsertSet.otpHash).toMatch(/^[a-f0-9]{64}$/);
    expect(await bcrypt.compare('password123', upsertSet.passwordHash)).toBe(true);

    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
    const mailArgs = mocks.sendMail.mock.calls[0][0];
    expect(mailArgs.to).toBe('aarav@gmail.com');
    const otpMatch = mailArgs.text.match(/\b(\d{6})\b/);
    expect(otpMatch).not.toBeNull();
    expect(hashOtp(otpMatch[1])).toBe(upsertSet.otpHash);
  });

  it('returns 400 on expired OTP and deletes PendingVerification', async () => {
    mocks.pendingFindOne.mockResolvedValueOnce({
      _id: 'pv-1',
      email: 'aarav@gmail.com',
      otpHash: hashOtp('123456'),
      attempts: 0,
      expiresAt: new Date(Date.now() - 1000),
    });

    const res = await verifyOtpPost(
      makeJsonReq('http://localhost/api/auth/verify-otp', {
        email: 'aarav@gmail.com',
        otp: '123456',
      })
    );

    expect(res.status).toBe(400);
    expect(mocks.pendingDeleteOne).toHaveBeenCalledWith({ _id: 'pv-1' });
    expect(mocks.userSave).not.toHaveBeenCalled();
  });

  it('locks out and deletes PendingVerification after 5 failed OTP attempts', async () => {
    mocks.pendingFindOne.mockResolvedValueOnce({
      _id: 'pv-2',
      email: 'aarav@gmail.com',
      otpHash: hashOtp('123456'),
      attempts: 4,
      expiresAt: new Date(Date.now() + 60_000),
    });
    mocks.pendingFindOneAndUpdate.mockResolvedValueOnce({
      _id: 'pv-2',
      attempts: 5,
    });

    const res = await verifyOtpPost(
      makeJsonReq('http://localhost/api/auth/verify-otp', {
        email: 'aarav@gmail.com',
        otp: '999999',
      })
    );

    expect(res.status).toBe(429);
    expect(mocks.pendingDeleteOne).toHaveBeenCalledWith({ _id: 'pv-2' });
    expect(mocks.userSave).not.toHaveBeenCalled();
  });

  it('creates User with hardcoded customer role and emailVerified on valid OTP, preserving password hash for login', async () => {
    const passwordHash = await bcrypt.hash('MySecretPass1', 10);
    mocks.pendingFindOne.mockResolvedValueOnce({
      _id: 'pv-3',
      name: 'Aarav Sharma',
      email: 'aarav@gmail.com',
      passwordHash,
      otpHash: hashOtp('654321'),
      attempts: 0,
      expiresAt: new Date(Date.now() + 300_000),
    });

    const res = await verifyOtpPost(
      makeJsonReq('http://localhost/api/auth/verify-otp', {
        email: 'aarav@gmail.com',
        otp: '654321',
      })
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toEqual({ ok: true });

    expect(mocks.userCtorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Aarav Sharma',
        email: 'aarav@gmail.com',
        password: passwordHash,
        role: 'customer',
      })
    );
    const savedUser = mocks.userSave.mock.calls[0][0];
    expect(savedUser.emailVerified).toBeInstanceOf(Date);
    expect(savedUser.$locals.skipPasswordHash).toBe(true);
    expect(await bcrypt.compare('MySecretPass1', savedUser.password)).toBe(true);
    expect(mocks.pendingDeleteOne).toHaveBeenCalledWith({ _id: 'pv-3' });
  });

  it('keeps /api/auth/register returning 410 Gone', async () => {
    const res = await registerPost(
      makeJsonReq('http://localhost/api/auth/register', {
        name: 'Bot',
        email: 'bot@gmail.com',
        password: 'password123',
      })
    );
    expect(res.status).toBe(410);
  });
});
