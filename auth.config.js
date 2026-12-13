export const authConfig = {
  pages: {
    signIn: '/login',
  },
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
      }
      return token;
    },
    session({ session, token }) {
      if (session?.user) {
        session.user.id = token.id;
        session.user.role = token.role;
      }
      return session;
    },
    authorized({ auth, request: { nextUrl } }) {
      const { pathname } = nextUrl;
      const isAdminApi = pathname.startsWith('/api/admin');
      const isAdminPage = pathname.startsWith('/admin');

      if (isAdminApi) {
        if (!auth?.user) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 });
        }
        if (auth.user.role !== 'admin') {
          return Response.json({ error: 'Forbidden' }, { status: 403 });
        }
        return true;
      }

      if (isAdminPage) {
        if (!auth?.user) {
          return false; // Redirects to /login with callbackUrl
        }
        if (auth.user.role !== 'admin') {
          return Response.redirect(new URL('/', nextUrl));
        }
        return true;
      }

      return true;
    },
  },
};
