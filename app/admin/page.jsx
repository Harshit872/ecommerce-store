import { redirect } from 'next/navigation';
import { auth } from '@/auth';

export default async function AdminPage() {
  const session = await auth();

  if (!session?.user) {
    redirect('/login?callbackUrl=/admin');
  }

  if (session.user.role !== 'admin') {
    redirect('/');
  }

  return (
    <main className="mx-auto max-w-5xl px-6 py-12">
      <div className="rounded-2xl border border-slate-200 bg-white p-8">
        <span className="text-xs font-medium tracking-wide text-slate-500 uppercase">
          Admin Console
        </span>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900">
          Welcome, {session.user.name}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Role-gated admin access verified. Catalog, inventory alerts, coupons, and order fulfillment will be built in Phase 5.
        </p>
      </div>
    </main>
  );
}
