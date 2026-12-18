import mongoose from 'mongoose';
import { dbConnect } from '../lib/db.js';
import User from '../models/User.js';
import Product from '../models/Product.js';
import Coupon from '../models/Coupon.js';

try {
  process.loadEnvFile('.env.local');
} catch {
  // .env.local may not exist in CI/production environments
}

const SAMPLE_PRODUCTS = [
  {
    name: 'Relaxed Linen Camp Shirt',
    slug: 'relaxed-linen-camp-shirt',
    description:
      'Breathable 100% European flax linen camp-collar shirt tailored for warm Indian summers.',
    category: 'Shirts',
    basePrice: 189900,
    featured: true,
    images: [
      'https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=900&q=80',
    ],
    variants: [
      { sku: 'RLCS-WHT-S', size: 'S', color: 'Ivory White', colorHex: '#f8fafc', stock: 12, price: 189900 },
      { sku: 'RLCS-WHT-M', size: 'M', color: 'Ivory White', colorHex: '#f8fafc', stock: 18, price: 189900 },
      { sku: 'RLCS-WHT-L', size: 'L', color: 'Ivory White', colorHex: '#f8fafc', stock: 9, price: 189900 },
      { sku: 'RLCS-OLV-M', size: 'M', color: 'Sage Olive', colorHex: '#64748b', stock: 4, price: 189900 },
    ],
  },
  {
    name: 'Heavyweight Supima Crew Tee',
    slug: 'heavyweight-supima-crew-tee',
    description:
      '240 GSM combed Supima cotton jersey tee with a structured ribbed neckline.',
    category: 'T-Shirts',
    basePrice: 99900,
    featured: true,
    images: [
      'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=80',
    ],
    variants: [
      { sku: 'HSCT-BLK-S', size: 'S', color: 'Charcoal Black', colorHex: '#0f172a', stock: 20, price: 99900 },
      { sku: 'HSCT-BLK-M', size: 'M', color: 'Charcoal Black', colorHex: '#0f172a', stock: 25, price: 99900 },
      { sku: 'HSCT-BLK-L', size: 'L', color: 'Charcoal Black', colorHex: '#0f172a', stock: 14, price: 99900 },
      { sku: 'HSCT-SLT-M', size: 'M', color: 'Slate Grey', colorHex: '#475569', stock: 3, price: 99900 },
    ],
  },
  {
    name: 'Pleated Tailored Chino Trousers',
    slug: 'pleated-tailored-chino-trousers',
    description:
      'Single-pleat tapered trousers crafted in stretch cotton twill for effortless all-day comfort.',
    category: 'Trousers',
    basePrice: 249900,
    featured: true,
    images: [
      'https://images.unsplash.com/photo-1624378439575-d8705ad7ae80?auto=format&fit=crop&w=900&q=80',
    ],
    variants: [
      { sku: 'PTCT-SND-30', size: '30', color: 'Sandstone', colorHex: '#d6d3d1', stock: 10, price: 249900 },
      { sku: 'PTCT-SND-32', size: '32', color: 'Sandstone', colorHex: '#d6d3d1', stock: 15, price: 249900 },
      { sku: 'PTCT-NVY-32', size: '32', color: 'Midnight Navy', colorHex: '#1e293b', stock: 11, price: 249900 },
      { sku: 'PTCT-NVY-34', size: '34', color: 'Midnight Navy', colorHex: '#1e293b', stock: 0, price: 249900 },
    ],
  },
  {
    name: 'Structured Wool-Blend Overshirt',
    slug: 'structured-wool-blend-overshirt',
    description:
      'Versatile mid-weight overshirt with horn buttons and dual chest pockets.',
    category: 'Outerwear',
    basePrice: 349900,
    featured: true,
    images: [
      'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=900&q=80',
    ],
    variants: [
      { sku: 'SWBO-CHR-M', size: 'M', color: 'Charcoal', colorHex: '#1e293b', stock: 8, price: 349900 },
      { sku: 'SWBO-CHR-L', size: 'L', color: 'Charcoal', colorHex: '#1e293b', stock: 6, price: 349900 },
      { sku: 'SWBO-ESP-M', size: 'M', color: 'Espresso', colorHex: '#451a03', stock: 5, price: 349900 },
    ],
  },
  {
    name: 'Poplin Wrap Midi Dress',
    slug: 'poplin-wrap-midi-dress',
    description:
      'Crisp organic cotton poplin wrap dress with a cinched waist and side-seam pockets.',
    category: 'Dresses',
    basePrice: 279900,
    featured: false,
    images: [
      'https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=900&q=80',
    ],
    variants: [
      { sku: 'PWMD-BLK-S', size: 'S', color: 'Obsidian', colorHex: '#0f172a', stock: 9, price: 279900 },
      { sku: 'PWMD-BLK-M', size: 'M', color: 'Obsidian', colorHex: '#0f172a', stock: 12, price: 279900 },
      { sku: 'PWMD-SKY-S', size: 'S', color: 'Ice Blue', colorHex: '#cbd5e1', stock: 7, price: 279900 },
    ],
  },
  {
    name: 'Oxford Button-Down Shirt',
    slug: 'oxford-button-down-shirt',
    description:
      'Classic garment-washed Oxford cloth shirt with a relaxed contemporary fit.',
    category: 'Shirts',
    basePrice: 169900,
    featured: false,
    images: [
      'https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?auto=format&fit=crop&w=900&q=80',
    ],
    variants: [
      { sku: 'OBDS-BLU-S', size: 'S', color: 'Slate Blue', colorHex: '#64748b', stock: 14, price: 169900 },
      { sku: 'OBDS-BLU-M', size: 'M', color: 'Slate Blue', colorHex: '#64748b', stock: 16, price: 169900 },
      { sku: 'OBDS-BLU-L', size: 'L', color: 'Slate Blue', colorHex: '#64748b', stock: 10, price: 169900 },
    ],
  },
];

async function seed() {
  await dbConnect();

  const adminEmail = process.env.SEED_ADMIN_EMAIL || 'admin@atelierstore.in';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'Admin@12345';

  const existingAdmin = await User.findOne({ email: adminEmail });
  if (!existingAdmin) {
    await User.create({
      name: 'Atelier Admin',
      email: adminEmail,
      password: adminPassword,
      role: 'admin',
      emailVerified: new Date(),
    });
    console.log(`Seeded admin user: ${adminEmail}`);
  } else {
    console.log(`Admin user already exists: ${adminEmail}`);
  }

  const oneYearFromNow = new Date();
  oneYearFromNow.setFullYear(oneYearFromNow.getFullYear() + 1);

  await Coupon.findOneAndUpdate(
    { code: 'FIRST20' },
    {
      $setOnInsert: {
        code: 'FIRST20',
        discountType: 'percentage',
        discountValue: 20,
        minOrderValue: 99900,
        maxDiscount: 50000,
        expiresAt: oneYearFromNow,
        maxUses: 500,
        usedCount: 0,
        isActive: true,
      },
    },
    { upsert: true, new: true }
  );
  console.log('Seeded coupon: FIRST20');

  for (const product of SAMPLE_PRODUCTS) {
    await Product.findOneAndUpdate(
      { slug: product.slug },
      { $setOnInsert: product },
      { upsert: true, new: true }
    );
  }
  console.log(`Seeded ${SAMPLE_PRODUCTS.length} apparel products.`);

  await mongoose.disconnect();
  console.log('Seed complete.');
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
