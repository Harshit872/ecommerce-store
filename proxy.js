import NextAuth from 'next-auth';
import { authConfig } from './auth.config';

const { auth } = NextAuth(authConfig);

export function proxy(request, event) {
  return auth(request, event);
}

export const config = {
  matcher: ['/admin/:path*', '/api/admin/:path*'],
};
