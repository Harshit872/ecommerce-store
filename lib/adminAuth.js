import { NextResponse } from 'next/server';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';

/**
 * Enforce admin role on API Route Handlers, returning 401/403 JSON responses on failure.
 */
export async function requireAdminSession() {
  const session = await auth();

  if (!session?.user) {
    return {
      session: null,
      errorResponse: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }

  if (session.user.role !== 'admin') {
    return {
      session: null,
      errorResponse: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    };
  }

  return { session, errorResponse: null };
}

/**
 * Enforce admin role on RSC pages, redirecting unauthenticated users to login
 * and non-admin users to the storefront home page.
 */
export async function assertAdminPageSession(callbackUrl = '/admin') {
  const session = await auth();

  if (!session?.user) {
    redirect(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`);
  }

  if (session.user.role !== 'admin') {
    redirect('/');
  }

  return session;
}
