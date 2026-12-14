'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  RotateCcw,
  ImageOff,
  Sparkles,
  X,
  Check,
} from 'lucide-react';
import {
  LOW_STOCK_THRESHOLD,
  PRODUCT_CATEGORIES,
  rupeesToPaise,
  paiseToRupees,
  slugifyProductName,
  findDuplicateSkus,
  generateVariantMatrix,
} from '@/lib/adminProducts';
import { formatINR } from '@/lib/utils';

function buildEmptyForm() {
  return {
    name: '',
    slug: '',
    category: PRODUCT_CATEGORIES[0],
    description: '',
    basePriceRupees: '1499',
    featured: false,
    isActive: true,
    images: [''],
    variants: [
      {
        size: 'M',
        color: 'Black',
        colorHex: '#0f172a',
        sku: 'ATL-NEW-M-BLK',
        stock: 10,
        priceRupees: '1499',
      },
    ],
  };
}

function productToForm(product) {
  const baseRupees = String(paiseToRupees(product.basePrice || 0));
  return {
    name: product.name || '',
    slug: product.slug || '',
    category: product.category || PRODUCT_CATEGORIES[0],
    description: product.description || '',
    basePriceRupees: baseRupees,
    featured: Boolean(product.featured),
    isActive: product.isActive !== false,
    images:
      Array.isArray(product.images) && product.images.length > 0
        ? [...product.images]
        : [''],
    variants:
      Array.isArray(product.variants) && product.variants.length > 0
        ? product.variants.map((v) => ({
            size: v.size || '',
            color: v.color || '',
            colorHex: v.colorHex || '#0f172a',
            sku: v.sku || '',
            stock: Number(v.stock ?? 0),
            priceRupees: String(paiseToRupees(v.price ?? product.basePrice ?? 0)),
          }))
        : [
            {
              size: 'M',
              color: 'Black',
              colorHex: '#0f172a',
              sku: '',
              stock: 0,
              priceRupees: baseRupees,
            },
          ],
  };
}

function ProductThumbnail({ src, alt }) {
  const trimmed = String(src || '').trim();
  const [brokenSrc, setBrokenSrc] = useState('');
  const broken = !trimmed || brokenSrc === trimmed;

  if (broken) {
    return (
      <div className="flex h-20 w-16 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-400">
        <ImageOff className="h-5 w-5" aria-hidden="true" />
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={trimmed}
      alt={alt || 'Product preview'}
      onError={() => setBrokenSrc(trimmed)}
      className="h-20 w-16 shrink-0 rounded-lg border border-slate-200 bg-slate-100 object-cover"
    />
  );
}

export default function AdminProductsClient({
  initialProducts = [],
  initialEditId = '',
}) {
  const router = useRouter();
  const [products, setProducts] = useState(initialProducts);
  const [statusTab, setStatusTab] = useState('active');
  const [searchQuery, setSearchQuery] = useState('');

  const initialMatchedProduct = useMemo(
    () =>
      initialEditId
        ? initialProducts.find((p) => p._id === initialEditId) || null
        : null,
    [initialEditId, initialProducts]
  );

  const [editorOpen, setEditorOpen] = useState(Boolean(initialMatchedProduct));
  const [editingId, setEditingId] = useState(
    initialMatchedProduct ? initialMatchedProduct._id : null
  );
  const [form, setForm] = useState(() =>
    initialMatchedProduct
      ? productToForm(initialMatchedProduct)
      : buildEmptyForm()
  );
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(
    Boolean(initialMatchedProduct)
  );

  // Matrix generator inputs
  const [genSizes, setGenSizes] = useState('S, M, L, XL');
  const [genColors, setGenColors] = useState('Black, Ivory');
  const [genPrefix, setGenPrefix] = useState('ATL');
  const [genStock, setGenStock] = useState('10');
  const [genPriceRupees, setGenPriceRupees] = useState(
    initialMatchedProduct
      ? String(paiseToRupees(initialMatchedProduct.basePrice || 0))
      : '1499'
  );

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [banner, setBanner] = useState({ type: '', text: '' });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const counts = useMemo(() => {
    const active = products.filter((p) => p.isActive !== false).length;
    const archived = products.length - active;
    return { active, archived, all: products.length };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return products.filter((product) => {
      const isActive = product.isActive !== false;
      if (statusTab === 'active' && !isActive) return false;
      if (statusTab === 'archived' && isActive) return false;

      if (!query) return true;
      const inName = product.name?.toLowerCase().includes(query);
      const inSlug = product.slug?.toLowerCase().includes(query);
      const inCategory = product.category?.toLowerCase().includes(query);
      const inSku = (product.variants || []).some((v) =>
        String(v.sku || '')
          .toLowerCase()
          .includes(query)
      );
      return inName || inSlug || inCategory || inSku;
    });
  }, [products, statusTab, searchQuery]);

  function openCreateEditor() {
    setEditingId(null);
    const empty = buildEmptyForm();
    setForm(empty);
    setSlugManuallyEdited(false);
    setGenPrefix('ATL');
    setGenPriceRupees(empty.basePriceRupees);
    setFormError('');
    setEditorOpen(true);
  }

  function openEditEditor(product) {
    setEditingId(product._id);
    const populated = productToForm(product);
    setForm(populated);
    setSlugManuallyEdited(true);
    const prefixToken =
      slugifyProductName(product.slug || product.name)
        .split('-')
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part.slice(0, 3).toUpperCase())
        .join('-') || 'ATL';
    setGenPrefix(prefixToken);
    setGenPriceRupees(populated.basePriceRupees);
    setFormError('');
    setEditorOpen(true);
  }

  function handleNameChange(nextName) {
    setForm((prev) => ({
      ...prev,
      name: nextName,
      slug: slugManuallyEdited ? prev.slug : slugifyProductName(nextName),
    }));
  }

  function handleImageChange(index, value) {
    setForm((prev) => {
      const next = [...prev.images];
      next[index] = value;
      return { ...prev, images: next };
    });
  }

  function handleAddImage() {
    setForm((prev) => ({ ...prev, images: [...prev.images, ''] }));
  }

  function handleRemoveImage(index) {
    setForm((prev) => {
      const next = prev.images.filter((_, i) => i !== index);
      return { ...prev, images: next.length > 0 ? next : [''] };
    });
  }

  function handleVariantChange(index, field, value) {
    setForm((prev) => {
      const next = [...prev.variants];
      next[index] = { ...next[index], [field]: value };
      return { ...prev, variants: next };
    });
  }

  function handleAddVariant() {
    setForm((prev) => ({
      ...prev,
      variants: [
        ...prev.variants,
        {
          size: 'M',
          color: 'Black',
          colorHex: '#0f172a',
          sku: '',
          stock: 10,
          priceRupees: prev.basePriceRupees || '999',
        },
      ],
    }));
  }

  function handleRemoveVariant(index) {
    setForm((prev) => {
      if (prev.variants.length <= 1) return prev;
      return {
        ...prev,
        variants: prev.variants.filter((_, i) => i !== index),
      };
    });
  }

  function handleGenerateMatrix() {
    const generated = generateVariantMatrix({
      sizesInput: genSizes,
      colorsInput: genColors,
      skuPrefix: genPrefix || 'ATL',
      defaultStock: Number(genStock || 0),
      defaultPriceRupees: Number(genPriceRupees || form.basePriceRupees || 999),
    });

    if (generated.length === 0) {
      setFormError('Enter at least one size and one color to generate rows.');
      return;
    }

    setFormError('');
    setForm((prev) => {
      const existingNonPlaceholder = prev.variants.filter(
        (v) => v.sku && v.sku !== 'ATL-NEW-M-BLK'
      );
      const existingSkus = new Set(
        existingNonPlaceholder.map((v) => String(v.sku).trim().toUpperCase())
      );
      const merged = [
        ...existingNonPlaceholder,
        ...generated
          .filter((row) => !existingSkus.has(row.sku.toUpperCase()))
          .map((row) => ({
            ...row,
            priceRupees: String(row.priceRupees),
          })),
      ];
      return {
        ...prev,
        variants: merged.length > 0 ? merged : generated.map((r) => ({ ...r, priceRupees: String(r.priceRupees) })),
      };
    });
  }

  async function handleSaveProduct(e) {
    e.preventDefault();
    setFormError('');

    const cleanedImages = form.images
      .map((url) => String(url || '').trim())
      .filter(Boolean);

    const payload = {
      name: form.name.trim(),
      slug: slugifyProductName(form.slug || form.name),
      category: form.category,
      description: form.description.trim(),
      basePrice: rupeesToPaise(form.basePriceRupees),
      images: cleanedImages,
      featured: Boolean(form.featured),
      isActive: Boolean(form.isActive),
      variants: form.variants.map((v) => ({
        sku: String(v.sku || '').trim(),
        size: String(v.size || '').trim(),
        color: String(v.color || '').trim(),
        colorHex: /^#[0-9a-fA-F]{6}$/.test(String(v.colorHex || '').trim())
          ? String(v.colorHex).trim()
          : '#0f172a',
        stock: Math.max(0, Math.round(Number(v.stock || 0))),
        price: rupeesToPaise(v.priceRupees || form.basePriceRupees),
      })),
    };

    const dupes = findDuplicateSkus(payload.variants);
    if (dupes.length > 0) {
      setFormError(`Duplicate variant SKUs detected: ${dupes.join(', ')}`);
      return;
    }

    setSubmitting(true);
    try {
      const url = editingId
        ? `/api/admin/products/${editingId}`
        : '/api/admin/products';
      const method = editingId ? 'PATCH' : 'POST';

      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await response.json();
      if (!response.ok) {
        setFormError(data?.error || 'Failed to save product.');
        return;
      }

      const savedProduct = data.product;
      setProducts((prev) => {
        if (editingId) {
          return prev.map((p) => (p._id === editingId ? savedProduct : p));
        }
        return [savedProduct, ...prev];
      });

      setEditorOpen(false);
      setEditingId(null);
      setBanner({
        type: 'success',
        text: editingId
          ? `Updated "${savedProduct.name}" and synced variant inventory.`
          : `Created "${savedProduct.name}" with ${savedProduct.variants?.length || 0} variants.`,
      });
      router.refresh();
    } catch {
      setFormError('Network error while saving product.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);

    try {
      const response = await fetch(`/api/admin/products/${deleteTarget._id}`, {
        method: 'DELETE',
      });
      const data = await response.json();

      if (!response.ok) {
        setBanner({
          type: 'error',
          text: data?.error || 'Failed to delete product.',
        });
        setDeleteTarget(null);
        return;
      }

      if (data.mode === 'archived') {
        setProducts((prev) =>
          prev.map((p) =>
            p._id === deleteTarget._id ? { ...p, isActive: false } : p
          )
        );
        setBanner({
          type: 'success',
          text: `"${deleteTarget.name}" has existing orders and was archived (hidden from storefront).`,
        });
      } else {
        setProducts((prev) => prev.filter((p) => p._id !== deleteTarget._id));
        setBanner({
          type: 'success',
          text: `"${deleteTarget.name}" was permanently deleted.`,
        });
      }

      if (editingId === deleteTarget._id) {
        setEditorOpen(false);
        setEditingId(null);
      }

      setDeleteTarget(null);
      router.refresh();
    } catch {
      setBanner({
        type: 'error',
        text: 'Network error while deleting product.',
      });
    } finally {
      setDeleting(false);
    }
  }

  async function handleRestoreProduct(product) {
    try {
      const payload = {
        name: product.name,
        slug: product.slug,
        category: product.category,
        description: product.description,
        basePrice: Number(product.basePrice || 0),
        images: product.images || [],
        featured: Boolean(product.featured),
        isActive: true,
        variants: (product.variants || []).map((v) => ({
          sku: v.sku,
          size: v.size,
          color: v.color,
          colorHex: v.colorHex || '#0f172a',
          stock: Number(v.stock || 0),
          price: Number(v.price ?? product.basePrice ?? 0),
        })),
      };

      const response = await fetch(`/api/admin/products/${product._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) {
        setBanner({
          type: 'error',
          text: data?.error || 'Failed to restore product.',
        });
        return;
      }

      setProducts((prev) =>
        prev.map((p) => (p._id === product._id ? data.product : p))
      );
      setBanner({
        type: 'success',
        text: `"${product.name}" restored to active catalog.`,
      });
      router.refresh();
    } catch {
      setBanner({
        type: 'error',
        text: 'Network error while restoring product.',
      });
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
            Catalog Management
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">
            Products &amp; Variant Matrix
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage apparel listings, INR prices, live image previews, and
            per-SKU variant stock.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateEditor}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" />
          New Product
        </button>
      </header>

      {/* Feedback Banner */}
      {banner.text && (
        <div
          role={banner.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium ${
            banner.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
          }`}
        >
          <span className="flex items-center gap-2">
            {banner.type === 'success' && <Check className="h-4 w-4 shrink-0" />}
            {banner.text}
          </span>
          <button
            type="button"
            onClick={() => setBanner({ type: '', text: '' })}
            aria-label="Dismiss message"
            className="rounded p-1 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Delete Confirmation Modal/Banner */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-product-title"
          className="rounded-2xl border border-rose-200 bg-rose-50 p-6"
        >
          <h2
            id="delete-product-title"
            className="text-lg font-semibold text-rose-900"
          >
            Delete {deleteTarget.name}?
          </h2>
          <p className="mt-1.5 text-sm text-rose-800">
            Products with existing orders will be archived (hidden from
            storefront) to preserve order history; unreferenced products are
            permanently deleted.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="min-h-[44px] rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-800 disabled:opacity-50"
            >
              {deleting ? 'Processing...' : 'Confirm Delete / Archive'}
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="min-h-[44px] rounded-lg border border-rose-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Create / Edit Editor Panel */}
      {editorOpen && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">
                {editingId ? 'Edit Product' : 'Create New Product'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Enter prices in INR rupees (₹); values are stored cleanly in
                integer paise.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditorOpen(false);
                setEditingId(null);
              }}
              aria-label="Close product editor"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSaveProduct} className="mt-6 space-y-6">
            {formError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700"
              >
                {formError}
              </div>
            )}

            {/* Core Fields */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="product-name"
                  className="block text-xs font-medium text-slate-700"
                >
                  Product Name
                </label>
                <input
                  id="product-name"
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder="Atelier Oxford Linen Shirt"
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none focus:border-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="product-slug"
                  className="block text-xs font-medium text-slate-700"
                >
                  URL Slug
                </label>
                <input
                  id="product-slug"
                  type="text"
                  required
                  value={form.slug}
                  onChange={(e) => {
                    setSlugManuallyEdited(true);
                    setForm((prev) => ({ ...prev, slug: e.target.value }));
                  }}
                  placeholder="atelier-oxford-linen-shirt"
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-200 px-3 font-mono text-xs text-slate-900 outline-none focus:border-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="product-category"
                  className="block text-xs font-medium text-slate-700"
                >
                  Category
                </label>
                <select
                  id="product-category"
                  value={form.category}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, category: e.target.value }))
                  }
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-slate-900"
                >
                  {PRODUCT_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="product-base-price"
                  className="block text-xs font-medium text-slate-700"
                >
                  Base Price (INR ₹)
                </label>
                <input
                  id="product-base-price"
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={form.basePriceRupees}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      basePriceRupees: e.target.value,
                    }))
                  }
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-200 px-3 text-sm tabular-nums text-slate-900 outline-none focus:border-slate-900"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="product-description"
                className="block text-xs font-medium text-slate-700"
              >
                Description
              </label>
              <textarea
                id="product-description"
                rows={3}
                required
                value={form.description}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, description: e.target.value }))
                }
                placeholder="Breathable European linen tailored for a relaxed modern drape..."
                className="mt-1.5 w-full rounded-lg border border-slate-200 p-3 text-sm text-slate-900 outline-none focus:border-slate-900"
              />
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={form.featured}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, featured: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-slate-900"
                />
                Featured on storefront
              </label>

              <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, isActive: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-slate-900"
                />
                Active (visible in storefront)
              </label>
            </div>

            {/* Image URLs with instant preview */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Product Image URLs
                  </h3>
                  <p className="text-xs text-slate-500">
                    Use curated Unsplash URLs (e.g.{' '}
                    <span className="font-mono">
                      https://images.unsplash.com/photo-...
                    </span>
                    ). Live 64&times;80px previews render automatically.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddImage}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:text-slate-900"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Image URL
                </button>
              </div>

              <div className="space-y-2.5">
                {form.images.map((url, idx) => (
                  <div
                    key={idx}
                    className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-2.5"
                  >
                    <ProductThumbnail
                      src={url}
                      alt={`${form.name || 'Product'} image ${idx + 1}`}
                    />
                    <input
                      type="text"
                      value={url}
                      aria-label={`Image URL ${idx + 1}`}
                      onChange={(e) => handleImageChange(idx, e.target.value)}
                      placeholder="https://images.unsplash.com/photo-1596755094514-f87e34085b2c"
                      className="min-h-[44px] min-w-[220px] flex-1 rounded-lg border border-slate-200 px-3 text-xs text-slate-900 outline-none focus:border-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveImage(idx)}
                      className="min-h-[44px] rounded-lg border border-slate-200 px-3 text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick Size x Color Matrix Generator */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    <Sparkles className="h-4 w-4 text-slate-700" />
                    Size &times; Color Matrix Generator
                  </h3>
                  <p className="text-xs text-slate-500">
                    Generate cartesian variant combinations with unique
                    suggested SKUs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateMatrix}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-100"
                >
                  Generate Matrix
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">
                    Sizes (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={genSizes}
                    onChange={(e) => setGenSizes(e.target.value)}
                    placeholder="S, M, L, XL"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">
                    Colors (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={genColors}
                    onChange={(e) => setGenColors(e.target.value)}
                    placeholder="Black, Ivory"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">
                    SKU Prefix
                  </label>
                  <input
                    type="text"
                    value={genPrefix}
                    onChange={(e) => setGenPrefix(e.target.value)}
                    placeholder="ATL-OX"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">
                    Default Stock
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={genStock}
                    onChange={(e) => setGenStock(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs tabular-nums text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">
                    Default Price (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={genPriceRupees}
                    onChange={(e) => setGenPriceRupees(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs tabular-nums text-slate-900"
                  />
                </div>
              </div>
            </div>

            {/* Editable Variant Matrix Table */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Variant Matrix ({form.variants.length}{' '}
                  {form.variants.length === 1 ? 'SKU' : 'SKUs'})
                </h3>
                <button
                  type="button"
                  onClick={handleAddVariant}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:text-slate-900"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Variant
                </button>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                    <tr>
                      <th className="px-3 py-2.5">Size</th>
                      <th className="px-3 py-2.5">Color</th>
                      <th className="px-3 py-2.5">Swatch</th>
                      <th className="px-3 py-2.5">SKU</th>
                      <th className="px-3 py-2.5">Stock</th>
                      <th className="px-3 py-2.5">Price (₹)</th>
                      <th className="px-3 py-2.5 text-right">Row</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {form.variants.map((variant, idx) => (
                      <tr key={idx}>
                        <td className="p-2">
                          <input
                            type="text"
                            required
                            value={variant.size}
                            onChange={(e) =>
                              handleVariantChange(idx, 'size', e.target.value)
                            }
                            className="min-h-[38px] w-20 rounded-md border border-slate-200 px-2 text-xs text-slate-900"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            required
                            value={variant.color}
                            onChange={(e) =>
                              handleVariantChange(idx, 'color', e.target.value)
                            }
                            className="min-h-[38px] w-28 rounded-md border border-slate-200 px-2 text-xs text-slate-900"
                          />
                        </td>
                        <td className="p-2">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="color"
                              aria-label={`Color picker for row ${idx + 1}`}
                              value={
                                /^#[0-9a-fA-F]{6}$/.test(variant.colorHex)
                                  ? variant.colorHex
                                  : '#0f172a'
                              }
                              onChange={(e) =>
                                handleVariantChange(
                                  idx,
                                  'colorHex',
                                  e.target.value
                                )
                              }
                              className="h-8 w-8 cursor-pointer rounded border border-slate-200 bg-white p-0.5"
                            />
                            <input
                              type="text"
                              value={variant.colorHex}
                              onChange={(e) =>
                                handleVariantChange(
                                  idx,
                                  'colorHex',
                                  e.target.value
                                )
                              }
                              className="min-h-[38px] w-20 rounded-md border border-slate-200 px-2 font-mono text-[11px] text-slate-700"
                            />
                          </div>
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            required
                            value={variant.sku}
                            onChange={(e) =>
                              handleVariantChange(idx, 'sku', e.target.value)
                            }
                            className="min-h-[38px] w-36 rounded-md border border-slate-200 px-2 font-mono text-xs text-slate-900"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min={0}
                            step={1}
                            required
                            value={variant.stock}
                            onChange={(e) =>
                              handleVariantChange(idx, 'stock', e.target.value)
                            }
                            className="min-h-[38px] w-20 rounded-md border border-slate-200 px-2 text-xs tabular-nums text-slate-900"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            required
                            value={variant.priceRupees}
                            onChange={(e) =>
                              handleVariantChange(
                                idx,
                                'priceRupees',
                                e.target.value
                              )
                            }
                            className="min-h-[38px] w-24 rounded-md border border-slate-200 px-2 text-xs tabular-nums text-slate-900"
                          />
                        </td>
                        <td className="p-2 text-right">
                          <button
                            type="button"
                            disabled={form.variants.length <= 1}
                            onClick={() => handleRemoveVariant(idx)}
                            className="rounded-md px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => {
                  setEditorOpen(false);
                  setEditingId(null);
                }}
                className="min-h-[44px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] rounded-lg bg-slate-900 px-5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
              >
                {submitting ? 'Saving...' : 'Save Product'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Filter Tabs + Search */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'active', label: `Active (${counts.active})` },
              { id: 'archived', label: `Archived (${counts.archived})` },
              { id: 'all', label: `All (${counts.all})` },
            ].map((tab) => {
              const selected = statusTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusTab(tab.id)}
                  className={`min-h-[44px] rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                    selected
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, category, or SKU..."
              aria-label="Search catalog products"
              className="min-h-[44px] w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 outline-none focus:border-slate-900"
            />
          </div>
        </div>

        {/* Catalog Table */}
        {filteredProducts.length === 0 ? (
          <div className="mt-6 rounded-xl border border-slate-100 bg-slate-50 p-8 text-center">
            <p className="text-sm font-medium text-slate-700">
              No products match the current filter.
            </p>
          </div>
        ) : (
          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold tracking-widest text-slate-400 uppercase">
                  <th className="py-3 pr-4">Product</th>
                  <th className="py-3 pr-4">Category</th>
                  <th className="py-3 pr-4">Base Price</th>
                  <th className="py-3 pr-4">Variants &amp; Stock</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((product) => {
                  const variants = product.variants || [];
                  const totalStock = variants.reduce(
                    (sum, v) => sum + Number(v.stock || 0),
                    0
                  );
                  const hasLowStock = variants.some(
                    (v) => Number(v.stock || 0) <= LOW_STOCK_THRESHOLD
                  );
                  const isActive = product.isActive !== false;

                  return (
                    <tr key={product._id} className="align-middle">
                      <td className="py-4 pr-4">
                        <div className="flex items-center gap-3">
                          <ProductThumbnail
                            src={product.images?.[0]}
                            alt={product.name}
                          />
                          <div>
                            <p className="font-semibold text-slate-900">
                              {product.name}
                            </p>
                            <p className="mt-0.5 font-mono text-xs text-slate-400">
                              /{product.slug}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-4 pr-4 text-slate-700">
                        {product.category}
                      </td>
                      <td className="py-4 pr-4 font-semibold tabular-nums text-slate-900">
                        {formatINR(product.basePrice || 0)}
                      </td>
                      <td className="py-4 pr-4">
                        <p className="tabular-nums text-slate-900">
                          {variants.length}{' '}
                          {variants.length === 1 ? 'variant' : 'variants'} ·{' '}
                          <span className="font-semibold">{totalStock}</span>{' '}
                          units
                        </p>
                        {isActive && hasLowStock && (
                          <span className="mt-1 inline-flex rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                            Low-stock SKU (&le; {LOW_STOCK_THRESHOLD})
                          </span>
                        )}
                      </td>
                      <td className="py-4 pr-4">
                        {isActive ? (
                          <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                            Archived
                          </span>
                        )}
                      </td>
                      <td className="py-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditEditor(product)}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:text-slate-900"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </button>

                          {isActive ? (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(product)}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleRestoreProduct(product)}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Restore
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
