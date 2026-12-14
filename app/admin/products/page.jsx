import { dbConnect } from '@/lib/db';
import Product from '@/models/Product';
import { assertAdminPageSession } from '@/lib/adminAuth';
import AdminProductsClient from '@/components/admin/AdminProductsClient';

export const dynamic = 'force-dynamic';

function serializeProduct(product) {
  return {
    _id: String(product._id),
    name: product.name || '',
    slug: product.slug || '',
    category: product.category || 'Shirts',
    description: product.description || '',
    basePrice: Number(product.basePrice || 0),
    images: Array.isArray(product.images) ? product.images : [],
    featured: Boolean(product.featured),
    isActive: product.isActive !== false,
    variants: (Array.isArray(product.variants) ? product.variants : []).map(
      (v) => ({
        sku: v.sku || '',
        size: v.size || '',
        color: v.color || '',
        colorHex: v.colorHex || '#0f172a',
        stock: Number(v.stock || 0),
        price: Number(v.price || 0),
      })
    ),
    createdAt: product.createdAt
      ? new Date(product.createdAt).toISOString()
      : null,
    updatedAt: product.updatedAt
      ? new Date(product.updatedAt).toISOString()
      : null,
  };
}

export default async function AdminProductsPage({ searchParams }) {
  await assertAdminPageSession('/admin/products');
  const sp = await searchParams;
  const initialEditId = String(sp?.edit || '').trim();

  await dbConnect();
  const products = await Product.find({}).sort({ createdAt: -1 }).lean();
  const serialized = products.map(serializeProduct);

  return (
    <AdminProductsClient
      initialProducts={serialized}
      initialEditId={initialEditId}
    />
  );
}
