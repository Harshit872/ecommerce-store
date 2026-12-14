import { assertAdminPageSession } from '@/lib/adminAuth';
import AdminNav from '@/components/admin/AdminNav';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }) {
  const session = await assertAdminPageSession('/admin');
  const adminName = session.user.name || session.user.email || 'Admin';

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto flex max-w-7xl flex-col lg:flex-row">
        <AdminNav adminName={adminName} />
        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
