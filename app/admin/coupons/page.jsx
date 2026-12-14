import { dbConnect } from '@/lib/db';
import Coupon from '@/models/Coupon';
import { assertAdminPageSession } from '@/lib/adminAuth';
import AdminCouponsClient from '@/components/admin/AdminCouponsClient';

export const dynamic = 'force-dynamic';

function serializeCoupon(coupon) {
  return {
    _id: String(coupon._id),
    code: coupon.code || '',
    discountType: coupon.discountType || 'percentage',
    discountValue: Number(coupon.discountValue || 0),
    minOrderValue: Number(coupon.minOrderValue || 0),
    maxDiscount:
      coupon.maxDiscount !== null && coupon.maxDiscount !== undefined
        ? Number(coupon.maxDiscount)
        : null,
    expiresAt: coupon.expiresAt
      ? new Date(coupon.expiresAt).toISOString()
      : null,
    maxUses: Number(coupon.maxUses || 1),
    usedCount: Number(coupon.usedCount || 0),
    isActive: coupon.isActive !== false,
    createdAt: coupon.createdAt
      ? new Date(coupon.createdAt).toISOString()
      : null,
  };
}

export default async function AdminCouponsPage() {
  await assertAdminPageSession('/admin/coupons');
  await dbConnect();

  const coupons = await Coupon.find({}).sort({ createdAt: -1 }).lean();
  const serialized = coupons.map(serializeCoupon);

  return <AdminCouponsClient initialCoupons={serialized} />;
}
