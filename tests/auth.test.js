import { describe, it, expect } from 'vitest';
import { authConfig } from '@/auth.config';
import { POST as registerPost } from '@/app/api/auth/register/route';
import { sendOtpSchema, verifyOtpSchema } from '@/lib/signupAuth';

describe('authConfig.callbacks.authorized', () => {
  const { authorized } = authConfig.callbacks;

  it('blocks unauthenticated requests to /admin', () => {
    const res = authorized({
      auth: null,
      request: { nextUrl: new URL('http://localhost:3000/admin') },
    });
    expect(res).toBe(false);
  });

  it('redirects customer-role requests on /admin to /', () => {
    const res = authorized({
      auth: { user: { id: '1', role: 'customer' } },
      request: { nextUrl: new URL('http://localhost:3000/admin') },
    });
    expect(res).toBeInstanceOf(Response);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('http://localhost:3000/');
  });

  it('allows admin-role requests on /admin', () => {
    const res = authorized({
      auth: { user: { id: '1', role: 'admin' } },
      request: { nextUrl: new URL('http://localhost:3000/admin') },
    });
    expect(res).toBe(true);
  });

  it('returns 401 for unauthenticated /api/admin/health', () => {
    const res = authorized({
      auth: null,
      request: { nextUrl: new URL('http://localhost:3000/api/admin/health') },
    });
    expect(res).toBeInstanceOf(Response);
    expect(res.status).toBe(401);
  });

  it('returns 403 for customer-role /api/admin/health', () => {
    const res = authorized({
      auth: { user: { id: '1', role: 'customer' } },
      request: { nextUrl: new URL('http://localhost:3000/api/admin/health') },
    });
    expect(res).toBeInstanceOf(Response);
    expect(res.status).toBe(403);
  });

  it('allows admin-role /api/admin/health', () => {
    const res = authorized({
      auth: { user: { id: '1', role: 'admin' } },
      request: { nextUrl: new URL('http://localhost:3000/api/admin/health') },
    });
    expect(res).toBe(true);
  });
});

describe('POST /api/auth/register (deprecated direct registration)', () => {
  it('immediately returns 410 Gone', async () => {
    const req = new Request('http://localhost:3000/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Aarav Sharma',
        email: 'aarav@gmail.com',
        password: 'password123',
      }),
    });
    const res = await registerPost(req);
    expect(res.status).toBe(410);
  });
});

describe('signup OTP schemas', () => {
  it('accepts valid sendOtpSchema input with non-disposable email', () => {
    const parsed = sendOtpSchema.safeParse({
      name: 'Aarav Sharma',
      email: 'aarav@gmail.com',
      password: 'password123',
      turnstileToken: 'valid-token',
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects passwords shorter than 8 or longer than 72 characters', () => {
    expect(
      sendOtpSchema.safeParse({
        name: 'Aarav Sharma',
        email: 'aarav@gmail.com',
        password: 'short',
        turnstileToken: 'valid-token',
      }).success
    ).toBe(false);

    expect(
      sendOtpSchema.safeParse({
        name: 'Aarav Sharma',
        email: 'aarav@gmail.com',
        password: 'a'.repeat(73),
        turnstileToken: 'valid-token',
      }).success
    ).toBe(false);
  });

  it('rejects disposable email domains and accepts 6-digit OTP in verifyOtpSchema', () => {
    expect(
      sendOtpSchema.safeParse({
        name: 'Aarav Sharma',
        email: 'aarav@mailinator.com',
        password: 'password123',
        turnstileToken: 'valid-token',
      }).success
    ).toBe(false);

    expect(
      verifyOtpSchema.safeParse({
        email: 'aarav@gmail.com',
        otp: '123456',
      }).success
    ).toBe(true);

    expect(
      verifyOtpSchema.safeParse({
        email: 'aarav@gmail.com',
        otp: '12345',
      }).success
    ).toBe(false);
  });
});
