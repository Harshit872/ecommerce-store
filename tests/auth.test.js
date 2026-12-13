import { describe, it, expect } from 'vitest';
import { authConfig } from '@/auth.config';
import { registerSchema } from '@/app/api/auth/register/route';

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

describe('registerSchema', () => {
  it('accepts valid registration input', () => {
    const parsed = registerSchema.safeParse({
      name: 'Aarav Sharma',
      email: 'aarav@example.com',
      password: 'password123',
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects passwords shorter than 8 characters', () => {
    const parsed = registerSchema.safeParse({
      name: 'Aarav Sharma',
      email: 'aarav@example.com',
      password: 'short',
    });
    expect(parsed.success).toBe(false);
  });
});
