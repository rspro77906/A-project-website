import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  Gift,
  Mail,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { SmartImage } from '../../components/shared/SmartImage.tsx';
import { useStore } from '../../context/StoreContext.tsx';
import { apiDownloadBlob, apiFetch } from '../../lib/apiClient.ts';

interface AdminProductRow {
  id: string;
  title_en: string;
  title_bn: string;
  slug: string;
  base_price: string;
  discount_price: string | null;
  stock_total: number;
  sold_count: number;
  status: string;
  category_name?: string;
  brand_name?: string;
  primary_image?: string | null;
}

interface CatRow {
  id: string;
  parent_id: string | null;
  name_en: string;
  name_bn: string;
  slug: string;
  icon_url: string | null;
  image_url: string | null;
  seo_description_html?: string;
  sort_order: number;
}

interface AttrRow {
  id: string;
  category_id: string;
  name_en: string;
  name_bn: string;
  input_type: string;
  options: string[];
}

interface BrandRow {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  is_official: boolean;
}

export const AdminProductsView: React.FC = () => {
  const { identity, refreshBootstrap, showToast } = useStore();
  const [products, setProducts] = useState<AdminProductRow[]>([]);
  const [categories, setCategories] = useState<CatRow[]>([]);
  const [attributes, setAttributes] = useState<AttrRow[]>([]);
  const [brands, setBrands] = useState<BrandRow[]>([]);
  const [q, setQ] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState('');

  const [form, setForm] = useState<{
    title_en: string;
    title_bn: string;
    slug: string;
    category_id: string;
    brand_id: string;
    base_price: string;
    discount_price: string;
    stock_total: string;
    short_highlights: string;
    description_html: string;
    warranty_type: string;
    warranty_period: string;
    is_returnable: boolean;
    return_days: string;
    return_shipping_payer: string;
    return_instructions: string;
    shipped_from: string;
    weight_grams: string;
    status: string;
    is_cod_available: boolean;
    is_free_delivery: boolean;
    is_mall: boolean;
    is_choice: boolean;
    attribute_values: Record<string, string>;
    specifications: { key: string; value: string }[];
    images: { primaryUrl: string; backupUrl?: string; primaryProviderId?: string; backupProviderId?: string }[];
    variants: { sku: string; variant_name: string; price: string; discount_price: string; stock: string }[];
  }>({
    title_en: '',
    title_bn: '',
    slug: '',
    category_id: '',
    brand_id: '',
    base_price: '',
    discount_price: '',
    stock_total: '10',
    short_highlights: '',
    description_html: '',
    warranty_type: 'seller',
    warranty_period: '6 Months',
    is_returnable: true,
    return_days: '7',
    return_shipping_payer: 'customer',
    return_instructions: '',
    shipped_from: 'Dhaka',
    weight_grams: '500',
    status: 'published',
    is_cod_available: true,
    is_free_delivery: false,
    is_mall: false,
    is_choice: false,
    attribute_values: {},
    specifications: [],
    images: [],
    variants: [],
  });

  const loadAll = async () => {
    const [pRes, cRes, bRes] = await Promise.all([
      apiFetch<{ products: AdminProductRow[] }>(`/admin/products?q=${encodeURIComponent(q)}`, { isAdmin: true }),
      apiFetch<{ categories: CatRow[]; attributes: AttrRow[] }>('/admin/categories', { isAdmin: true }),
      apiFetch<{ brands: BrandRow[] }>('/admin/brands', { isAdmin: true }),
    ]);
    setProducts(pRes.products || []);
    setCategories(cRes.categories || []);
    setAttributes(cRes.attributes || []);
    setBrands(bRes.brands || []);
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm({
      title_en: '',
      title_bn: '',
      slug: '',
      category_id: '',
      brand_id: '',
      base_price: '',
      discount_price: '',
      stock_total: '10',
      short_highlights: '',
      description_html: '',
      warranty_type: 'seller',
      warranty_period: '6 Months',
      is_returnable: true,
      return_days: '7',
      return_shipping_payer: 'customer',
      return_instructions: '',
      shipped_from: 'Dhaka',
      weight_grams: '500',
      status: 'published',
      is_cod_available: true,
      is_free_delivery: false,
      is_mall: false,
      is_choice: false,
      attribute_values: {},
      specifications: [],
      images: [],
      variants: [],
    });
    setEditorOpen(true);
  };

  const openEdit = async (id: string) => {
    try {
      const res = await apiFetch<{
        product: Record<string, unknown>;
        images: { primary_url: string; backup_url?: string }[];
        variants: { sku: string; variant_name: string; price: string; discount_price?: string; stock: number }[];
      }>(`/admin/products/${id}`, { isAdmin: true });
      const p = res.product;
      setEditingId(id);
      setForm({
        title_en: String(p.title_en || ''),
        title_bn: String(p.title_bn || ''),
        slug: String(p.slug || ''),
        category_id: String(p.category_id || ''),
        brand_id: String(p.brand_id || ''),
        base_price: String(p.base_price || ''),
        discount_price: p.discount_price ? String(p.discount_price) : '',
        stock_total: String(p.stock_total ?? 0),
        short_highlights: String(p.short_highlights || ''),
        description_html: String(p.description_html || ''),
        warranty_type: String(p.warranty_type || 'none'),
        warranty_period: String(p.warranty_period || ''),
        is_returnable: p.is_returnable !== false,
        return_days: String(p.return_days ?? 7),
        return_shipping_payer: String(p.return_shipping_payer || 'customer'),
        return_instructions: String(p.return_instructions || ''),
        shipped_from: String(p.shipped_from || 'Dhaka'),
        weight_grams: String(p.weight_grams ?? 500),
        status: String(p.status || 'published'),
        is_cod_available: p.is_cod_available !== false,
        is_free_delivery: Boolean(p.is_free_delivery),
        is_mall: Boolean(p.is_mall),
        is_choice: Boolean(p.is_choice),
        attribute_values: (p.attribute_values as Record<string, string>) || {},
        specifications: Array.isArray(p.specifications)
          ? (p.specifications as { key?: string; label?: string; value?: string }[]).map((s) => ({
              key: s.key || s.label || '',
              value: s.value || '',
            }))
          : [],
        images: (res.images || []).map((i) => ({ primaryUrl: i.primary_url, backupUrl: i.backup_url })),
        variants: (res.variants || []).map((v) => ({
          sku: v.sku,
          variant_name: v.variant_name,
          price: String(v.price),
          discount_price: v.discount_price ? String(v.discount_price) : '',
          stock: String(v.stock),
        })),
      });
      setEditorOpen(true);
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const uploadProductImages = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('folder', 'products');
        const uploaded = await apiFetch<{
          primaryUrl: string;
          backupUrl?: string;
          primaryProviderId?: string;
          backupProviderId?: string;
        }>('/admin/upload-media', { method: 'POST', isAdmin: true, body: fd });
        setForm((prev) => ({ ...prev, images: [...prev.images, uploaded] }));
      }
      showToast('Images optimized & uploaded with mirror backup!', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const saveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        category_id: form.category_id || null,
        brand_id: form.brand_id || null,
        base_price: Number(form.base_price),
        discount_price: form.discount_price ? Number(form.discount_price) : null,
        stock_total: Number(form.stock_total),
        return_days: Number(form.return_days),
        weight_grams: Number(form.weight_grams),
        specifications: form.specifications.filter((s) => s.key.trim() && s.value.trim()),
        variants: form.variants.map((v) => ({
          ...v,
          price: Number(v.price || form.base_price || 0),
          discount_price: v.discount_price ? Number(v.discount_price) : null,
          stock: Number(v.stock || 0),
        })),
      };
      if (editingId) {
        await apiFetch(`/admin/products/${editingId}`, { method: 'PATCH', isAdmin: true, body: JSON.stringify(payload) });
        showToast('Product updated!', 'success');
      } else {
        await apiFetch('/admin/products', { method: 'POST', isAdmin: true, body: JSON.stringify(payload) });
        showToast('Product created!', 'success');
      }
      setEditorOpen(false);
      await loadAll();
      refreshBootstrap();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const deleteProduct = async (id: string) => {
    try {
      await apiFetch(`/admin/products/${id}`, { method: 'DELETE', isAdmin: true });
      showToast('Product deleted', 'info');
      loadAll();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const exportCsv = async () => {
    try {
      await apiDownloadBlob('/admin/products-csv/export', 'products-export.csv', true);
      showToast('Products CSV downloaded!', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const importCsv = async () => {
    try {
      const res = await apiFetch<{ imported: number }>('/admin/products-csv/import', {
        method: 'POST',
        isAdmin: true,
        body: JSON.stringify({ csvText }),
      });
      showToast(`Imported ${res.imported} products!`, 'success');
      setCsvOpen(false);
      setCsvText('');
      loadAll();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const catAttrs = attributes.filter((a) => a.category_id === form.category_id);

  return (
    <div className="space-y-4 w-full max-w-full min-w-0">
      <div className="bg-white border border-[#e2e8f0] rounded-lg p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 min-w-0 w-full sm:w-auto">
          <Search className="w-4 h-4 text-[#64748b] shrink-0" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadAll()}
            placeholder="Search products by title or slug..."
            className="flex-1 min-w-0 px-3 py-1.5 text-xs border border-[#e2e8f0] rounded"
          />
          <button type="button" onClick={loadAll} className="px-3 py-1.5 bg-[#0f172a] text-white text-xs font-semibold rounded">
            Search
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="px-3 py-2 border border-[#e2e8f0] text-xs font-semibold rounded flex items-center gap-1.5 hover:bg-[#f8fafc]"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => setCsvOpen(true)}
            className="px-3 py-2 border border-[#e2e8f0] text-xs font-semibold rounded flex items-center gap-1.5 hover:bg-[#f8fafc]"
          >
            <Upload className="w-3.5 h-3.5" />
            Import CSV
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2 bg-[#f85606] hover:bg-[#d94802] text-white text-xs font-bold rounded flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Add Product
          </button>
        </div>
      </div>

      {/* Product Table */}
      <div className="w-full max-w-full min-w-0 bg-white border border-[#e2e8f0] rounded-lg overflow-x-auto">
        <table className="w-full text-xs text-left min-w-[640px]">
          <thead className="bg-[#f8fafc] border-b border-[#e2e8f0] text-[#64748b]">
            <tr>
              <th className="p-3">Product</th>
              <th className="p-3">Category / Brand</th>
              <th className="p-3">Price</th>
              <th className="p-3">Stock / Sold</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f1f5f9]">
            {products.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-[#64748b]">
                  No products created yet. Click &ldquo;Add Product&rdquo; to publish your first real item.
                </td>
              </tr>
            ) : (
              products.map((p) => (
                <tr key={p.id} className="hover:bg-[#f8fafc]">
                  <td className="p-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 bg-[#f1f5f9] rounded overflow-hidden shrink-0">
                        <SmartImage primaryUrl={p.primary_image} alt={p.title_en} />
                      </div>
                      <div>
                        <div className="font-bold text-[#0f172a]">{p.title_en}</div>
                        <div className="text-[11px] text-[#64748b] font-mono">{p.slug}</div>
                      </div>
                    </div>
                  </td>
                  <td className="p-3 text-[#64748b]">
                    {p.category_name || 'Uncategorized'} {p.brand_name ? `· ${p.brand_name}` : ''}
                  </td>
                  <td className="p-3 tabular-nums font-semibold">
                    {identity.currency_symbol}
                    {Number(p.discount_price || p.base_price).toLocaleString()}
                    {p.discount_price && (
                      <span className="ml-1 line-through text-[#94a3b8] font-normal">
                        {Number(p.base_price).toLocaleString()}
                      </span>
                    )}
                  </td>
                  <td className="p-3 tabular-nums">
                    <span className={p.stock_total <= 5 ? 'text-[#b91c1c] font-bold' : 'text-[#00a650] font-semibold'}>
                      {p.stock_total} in stock
                    </span>{' '}
                    · {p.sold_count} sold
                  </td>
                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        p.status === 'published' ? 'bg-[#dcfce7] text-[#15803d]' : 'bg-[#f1f5f9] text-[#64748b]'
                      }`}
                    >
                      {p.status}
                    </span>
                  </td>
                  <td className="p-3 text-right">
                    <div className="inline-flex gap-2">
                      <button type="button" onClick={() => openEdit(p.id)} className="text-[#2563eb] hover:underline">
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => deleteProduct(p.id)} className="text-[#b91c1c] hover:underline">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add/Edit Modal */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3">
          <div className="bg-white rounded-lg max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 bg-white border-b border-[#e2e8f0] px-5 py-3.5 flex items-center justify-between z-10">
              <h3 className="text-sm font-bold text-[#0f172a]">{editingId ? 'Edit Product' : 'Create New Product'}</h3>
              <button type="button" onClick={() => setEditorOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={saveProduct} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Product Title (English) *</label>
                  <input
                    type="text"
                    required
                    value={form.title_en}
                    onChange={(e) => setForm({ ...form, title_en: e.target.value })}
                    className="w-full px-3 py-2 border border-[#e2e8f0] rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Product Title (বাংলা)</label>
                  <input
                    type="text"
                    value={form.title_bn}
                    onChange={(e) => setForm({ ...form, title_bn: e.target.value })}
                    className="w-full px-3 py-2 border border-[#e2e8f0] rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Category</label>
                  <select
                    value={form.category_id}
                    onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                    className="w-full px-3 py-2 border border-[#e2e8f0] rounded bg-white"
                  >
                    <option value="">-- Select Category --</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name_en}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Brand</label>
                  <select
                    value={form.brand_id}
                    onChange={(e) => setForm({ ...form, brand_id: e.target.value })}
                    className="w-full px-3 py-2 border border-[#e2e8f0] rounded bg-white"
                  >
                    <option value="">-- No Brand --</option>
                    {brands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Regular Price *</label>
                  <input
                    type="number"
                    required
                    value={form.base_price}
                    onChange={(e) => setForm({ ...form, base_price: e.target.value })}
                    className="w-full px-3 py-2 border border-[#e2e8f0] rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Discount / Offer Price</label>
                  <input
                    type="number"
                    value={form.discount_price}
                    onChange={(e) => setForm({ ...form, discount_price: e.target.value })}
                    className="w-full px-3 py-2 border border-[#e2e8f0] rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Stock Quantity</label>
                  <input
                    type="number"
                    value={form.stock_total}
                    onChange={(e) => setForm({ ...form, stock_total: e.target.value })}
                    className="w-full px-3 py-2 border border-[#e2e8f0] rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Shipped From & Weight (g)</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={form.shipped_from}
                      onChange={(e) => setForm({ ...form, shipped_from: e.target.value })}
                      className="flex-1 px-3 py-2 border border-[#e2e8f0] rounded"
                    />
                    <input
                      type="number"
                      value={form.weight_grams}
                      onChange={(e) => setForm({ ...form, weight_grams: e.target.value })}
                      className="w-24 px-3 py-2 border border-[#e2e8f0] rounded"
                    />
                  </div>
                </div>
              </div>

              {/* Dynamic Category Attributes */}
              {catAttrs.length > 0 && (
                <div className="p-3 bg-[#f8fafc] border border-[#e2e8f0] rounded space-y-2">
                  <div className="font-bold text-[#0f172a]">Category Filter Attributes</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {catAttrs.map((a) => (
                      <div key={a.id}>
                        <label className="block font-semibold mb-1">{a.name_en}</label>
                        {Array.isArray(a.options) && a.options.length > 0 ? (
                          <select
                            value={form.attribute_values[a.name_en] || ''}
                            onChange={(e) =>
                              setForm({ ...form, attribute_values: { ...form.attribute_values, [a.name_en]: e.target.value } })
                            }
                            className="w-full px-2.5 py-1.5 border border-[#e2e8f0] rounded bg-white"
                          >
                            <option value="">Select</option>
                            {a.options.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={form.attribute_values[a.name_en] || ''}
                            onChange={(e) =>
                              setForm({ ...form, attribute_values: { ...form.attribute_values, [a.name_en]: e.target.value } })
                            }
                            className="w-full px-2.5 py-1.5 border border-[#e2e8f0] rounded bg-white"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block font-semibold mb-1">Short Highlights (one bullet per line)</label>
                <textarea
                  rows={2}
                  value={form.short_highlights}
                  onChange={(e) => setForm({ ...form, short_highlights: e.target.value })}
                  className="w-full px-3 py-2 border border-[#e2e8f0] rounded"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Full Description (HTML supported, sanitized)</label>
                <textarea
                  rows={4}
                  value={form.description_html}
                  onChange={(e) => setForm({ ...form, description_html: e.target.value })}
                  className="w-full px-3 py-2 border border-[#e2e8f0] rounded font-mono"
                />
              </div>

              {/* Multi-Images */}
              <div className="p-3 border border-[#e2e8f0] rounded space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold">Product Images (Auto-WebP + Mirror Backup)</span>
                  <label className="px-3 py-1.5 bg-[#0f172a] text-white rounded cursor-pointer font-semibold">
                    + Upload Images
                    <input type="file" multiple accept="image/*" className="hidden" onChange={(e) => uploadProductImages(e.target.files)} />
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  {form.images.map((img, i) => (
                    <div key={i} className="relative w-20 h-20 border rounded overflow-hidden">
                      <img src={img.primaryUrl} alt="" className="w-full h-full object-cover" />
                      {i === 0 && (
                        <span className="absolute bottom-0 left-0 right-0 bg-[#f85606] text-white text-[9px] text-center font-bold">
                          PRIMARY
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, images: form.images.filter((_, idx) => idx !== i) })}
                        className="absolute top-0.5 right-0.5 bg-black/70 text-white rounded-full p-0.5"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Variants Matrix */}
              <div className="p-3 border border-[#e2e8f0] rounded space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold">Variants / SKUs (Size, Color, Storage)</span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        variants: [
                          ...form.variants,
                          { sku: '', variant_name: '', price: form.base_price, discount_price: form.discount_price, stock: '10' },
                        ],
                      })
                    }
                    className="px-2.5 py-1 bg-[#f8fafc] border border-[#cbd5e1] rounded font-semibold"
                  >
                    + Add Variant
                  </button>
                </div>
                {form.variants.map((v, idx) => (
                  <div key={idx} className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-center">
                    <input
                      type="text"
                      placeholder="Name (e.g. Black / XL)"
                      value={v.variant_name}
                      onChange={(e) => {
                        const next = [...form.variants];
                        next[idx].variant_name = e.target.value;
                        setForm({ ...form, variants: next });
                      }}
                      className="px-2 py-1.5 border rounded"
                    />
                    <input
                      type="text"
                      placeholder="SKU"
                      value={v.sku}
                      onChange={(e) => {
                        const next = [...form.variants];
                        next[idx].sku = e.target.value;
                        setForm({ ...form, variants: next });
                      }}
                      className="px-2 py-1.5 border rounded font-mono"
                    />
                    <input
                      type="number"
                      placeholder="Regular Price"
                      value={v.price}
                      onChange={(e) => {
                        const next = [...form.variants];
                        next[idx].price = e.target.value;
                        setForm({ ...form, variants: next });
                      }}
                      className="px-2 py-1.5 border rounded"
                    />
                    <input
                      type="number"
                      placeholder="Offer Price"
                      value={v.discount_price}
                      onChange={(e) => {
                        const next = [...form.variants];
                        next[idx].discount_price = e.target.value;
                        setForm({ ...form, variants: next });
                      }}
                      className="px-2 py-1.5 border rounded"
                    />
                    <input
                      type="number"
                      placeholder="Stock"
                      value={v.stock}
                      onChange={(e) => {
                        const next = [...form.variants];
                        next[idx].stock = e.target.value;
                        setForm({ ...form, variants: next });
                      }}
                      className="px-2 py-1.5 border rounded"
                    />
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, variants: form.variants.filter((_, i) => i !== idx) })}
                      className="text-[#b91c1c] text-left px-2"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>

              {/* Specifications Matrix */}
              <div className="p-3 border border-[#e2e8f0] rounded space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold">Product Specifications (Key / Value Table)</span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        specifications: [...form.specifications, { key: '', value: '' }],
                      })
                    }
                    className="px-2.5 py-1 bg-[#f8fafc] border border-[#cbd5e1] rounded font-semibold"
                  >
                    + Add Spec
                  </button>
                </div>
                {form.specifications.map((sp, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-center">
                    <input
                      type="text"
                      placeholder="Label (e.g. Material)"
                      value={sp.key}
                      onChange={(e) => {
                        const next = [...form.specifications];
                        next[idx].key = e.target.value;
                        setForm({ ...form, specifications: next });
                      }}
                      className="sm:col-span-2 px-2 py-1.5 border rounded"
                    />
                    <input
                      type="text"
                      placeholder="Value (e.g. 100% Cotton)"
                      value={sp.value}
                      onChange={(e) => {
                        const next = [...form.specifications];
                        next[idx].value = e.target.value;
                        setForm({ ...form, specifications: next });
                      }}
                      className="sm:col-span-2 px-2 py-1.5 border rounded"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setForm({ ...form, specifications: form.specifications.filter((_, i) => i !== idx) })
                      }
                      className="text-[#b91c1c] text-left px-2"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>

              {/* Flags & Warranty */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full px-2.5 py-2 border rounded bg-white"
                  >
                    <option value="published">Published</option>
                    <option value="draft">Draft</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Warranty</label>
                  <input
                    type="text"
                    value={form.warranty_period}
                    onChange={(e) => setForm({ ...form, warranty_period: e.target.value })}
                    placeholder="e.g. 1 Year Brand Warranty"
                    className="w-full px-2.5 py-2 border rounded"
                  />
                </div>
                <label className="flex items-center gap-2 pt-5">
                  <input type="checkbox" checked={form.is_cod_available} onChange={(e) => setForm({ ...form, is_cod_available: e.target.checked })} />
                  COD Available
                </label>
                <label className="flex items-center gap-2 pt-5">
                  <input type="checkbox" checked={form.is_free_delivery} onChange={(e) => setForm({ ...form, is_free_delivery: e.target.checked })} />
                  Free Delivery
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={form.is_mall} onChange={(e) => setForm({ ...form, is_mall: e.target.checked })} />
                  Official Mall Badge
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={form.is_choice} onChange={(e) => setForm({ ...form, is_choice: e.target.checked })} />
                  Choice Deal
                </label>
              </div>

              {/* Product Return Policy & Courier Payer Section */}
              <div className="p-3 bg-[#f0fdf4] border border-[#bbf7d0] rounded space-y-2.5">
                <div className="font-bold text-[#166534] flex items-center gap-1.5 text-xs">
                  <CheckCircle2 className="w-4 h-4 text-[#16a34a]" />
                  পণ্য রিটার্ন পলিসি ও কুরিয়ার খরচ সেটিংস (Return Policy & Shipping Rules)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="flex items-center gap-2 cursor-pointer pt-1 font-semibold text-[#0f172a] text-xs">
                    <input
                      type="checkbox"
                      checked={form.is_returnable}
                      onChange={(e) => setForm({ ...form, is_returnable: e.target.checked })}
                      className="w-4 h-4 accent-[#16a34a]"
                    />
                    পণ্যটি রিটার্নযোগ্য (Is Returnable)
                  </label>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#166534] mb-1">রিটার্ন সময়সীমা</label>
                    <select
                      value={form.return_days}
                      disabled={!form.is_returnable}
                      onChange={(e) => setForm({ ...form, return_days: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-[#86efac] rounded bg-white text-xs disabled:opacity-50"
                    >
                      <option value="7">৭ দিনের রিটার্ন গ্যারান্টি (7 Days)</option>
                      <option value="10">১০ দিনের রিটার্ন গ্যারান্টি (10 Days)</option>
                      <option value="14">১৪ দিনের রিটার্ন গ্যারান্টি (14 Days)</option>
                      <option value="30">৩০ দিনের রিটার্ন গ্যারান্টি (30 Days)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#166534] mb-1">রিটার্ন কুরিয়ার খরচ কে বহন করবে?</label>
                    <select
                      value={form.return_shipping_payer}
                      disabled={!form.is_returnable}
                      onChange={(e) => setForm({ ...form, return_shipping_payer: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-[#86efac] rounded bg-white text-xs disabled:opacity-50"
                    >
                      <option value="customer">কাস্টমার বহন করবে (Customer pays)</option>
                      <option value="merchant">শপ/মার্চেন্ট বহন করবে (Shop pays)</option>
                    </select>
                  </div>
                </div>
                {form.is_returnable && (
                  <div>
                    <label className="block text-[11px] font-semibold text-[#166534] mb-1">
                      রিটার্ন নির্দেশিকা ও ওয়্যারহাউস ঠিকানা (Customer Return Warehouse Instructions)
                    </label>
                    <input
                      type="text"
                      placeholder="যেমন: পণ্য আসল প্যাকেজ সহ ফেরত পাঠাতে হবে। ওয়্যারহাউস ঠিকানা: প্লট ১২, রোড ৪, মিরপুর ১০, ঢাকা।"
                      value={form.return_instructions}
                      onChange={(e) => setForm({ ...form, return_instructions: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-[#86efac] rounded bg-white text-xs"
                    />
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button type="button" onClick={() => setEditorOpen(false)} className="px-4 py-2 border rounded">
                  Cancel
                </button>
                <button type="submit" className="px-6 py-2 bg-[#f85606] text-white font-bold rounded">
                  {editingId ? 'Save Changes' : 'Publish Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk CSV Import Modal */}
      {csvOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg max-w-lg w-full p-5 space-y-3 text-xs">
            <div className="flex justify-between font-bold text-sm">
              <span>Bulk Import Products via CSV</span>
              <button type="button" onClick={() => setCsvOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[#64748b]">
              Header format: <code>title_en,title_bn,slug,base_price,discount_price,stock_total,status,shipped_from</code>
            </p>
            <textarea
              rows={7}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="title_en,title_bn,slug,base_price,discount_price,stock_total,status,shipped_from"
              className="w-full p-2 border rounded font-mono"
            />
            <button type="button" onClick={importCsv} className="w-full py-2.5 bg-[#0f172a] text-white font-bold rounded">
              Import Rows
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminCategoriesAndBrandsView: React.FC = () => {
  const { refreshBootstrap, showToast } = useStore();
  const [categories, setCategories] = useState<CatRow[]>([]);
  const [attributes, setAttributes] = useState<AttrRow[]>([]);
  const [brands, setBrands] = useState<BrandRow[]>([]);

  const [catForm, setCatForm] = useState({ parent_id: '', name_en: '', name_bn: '', slug: '', image_url: '', sort_order: '0' });
  const [attrForm, setAttrForm] = useState({ category_id: '', name_en: '', name_bn: '', optionsText: '' });
  const [brandForm, setBrandForm] = useState({ name: '', slug: '', logo_url: '', is_official: true });

  const load = async () => {
    const [cRes, bRes] = await Promise.all([
      apiFetch<{ categories: CatRow[]; attributes: AttrRow[] }>('/admin/categories', { isAdmin: true }),
      apiFetch<{ brands: BrandRow[] }>('/admin/brands', { isAdmin: true }),
    ]);
    setCategories(cRes.categories || []);
    setAttributes(cRes.attributes || []);
    setBrands(bRes.brands || []);
  };

  useEffect(() => {
    load();
  }, []);

  const uploadImg = async (file: File | undefined, cb: (url: string) => void) => {
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', 'catalog');
      const r = await apiFetch<{ primaryUrl: string }>('/admin/upload-media', { method: 'POST', isAdmin: true, body: fd });
      cb(r.primaryUrl);
      showToast('Image uploaded!', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const addCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/admin/categories', {
        method: 'POST',
        isAdmin: true,
        body: JSON.stringify({ ...catForm, parent_id: catForm.parent_id || null, sort_order: Number(catForm.sort_order) }),
      });
      setCatForm({ parent_id: '', name_en: '', name_bn: '', slug: '', image_url: '', sort_order: '0' });
      showToast('Category added!', 'success');
      await load();
      refreshBootstrap();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const addAttribute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attrForm.category_id) return;
    try {
      await apiFetch(`/admin/categories/${attrForm.category_id}/attributes`, {
        method: 'POST',
        isAdmin: true,
        body: JSON.stringify({
          name_en: attrForm.name_en,
          name_bn: attrForm.name_bn,
          options: attrForm.optionsText.split(',').map((s) => s.trim()).filter(Boolean),
        }),
      });
      setAttrForm({ category_id: '', name_en: '', name_bn: '', optionsText: '' });
      showToast('Dynamic filter attribute added!', 'success');
      load();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const addBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/admin/brands', { method: 'POST', isAdmin: true, body: JSON.stringify(brandForm) });
      setBrandForm({ name: '', slug: '', logo_url: '', is_official: true });
      showToast('Brand added!', 'success');
      await load();
      refreshBootstrap();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
      {/* Categories & Dynamic Attributes */}
      <div className="space-y-4">
        <div className="bg-white border border-[#e2e8f0] rounded-lg p-4 space-y-3">
          <h3 className="text-sm font-bold text-[#0f172a]">Categories (Nested Tree)</h3>
          <form onSubmit={addCategory} className="grid grid-cols-2 gap-2">
            <input
              type="text"
              required
              placeholder="Name (English)"
              value={catForm.name_en}
              onChange={(e) =>
                setCatForm({
                  ...catForm,
                  name_en: e.target.value,
                  slug: catForm.slug || e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
                })
              }
              className="px-2.5 py-2 border rounded"
            />
            <input
              type="text"
              placeholder="Name (বাংলা)"
              value={catForm.name_bn}
              onChange={(e) => setCatForm({ ...catForm, name_bn: e.target.value })}
              className="px-2.5 py-2 border rounded"
            />
            <input
              type="text"
              required
              placeholder="Slug"
              value={catForm.slug}
              onChange={(e) => setCatForm({ ...catForm, slug: e.target.value })}
              className="px-2.5 py-2 border rounded font-mono"
            />
            <select
              value={catForm.parent_id}
              onChange={(e) => setCatForm({ ...catForm, parent_id: e.target.value })}
              className="px-2.5 py-2 border rounded bg-white"
            >
              <option value="">Top-Level Category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  Parent: {c.name_en}
                </option>
              ))}
            </select>
            <label className="px-2.5 py-2 border rounded bg-[#f8fafc] cursor-pointer text-center">
              {catForm.image_url ? 'Image Uploaded ✓' : 'Upload Thumbnail'}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadImg(e.target.files?.[0], (u) => setCatForm({ ...catForm, image_url: u }))} />
            </label>
            <button type="submit" className="px-4 py-2 bg-[#f85606] text-white font-bold rounded">
              + Add Category
            </button>
          </form>

          <div className="divide-y divide-[#f1f5f9] max-h-60 overflow-y-auto pt-2">
            {categories.map((c) => (
              <div key={c.id} className="py-2 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-[#0f172a]">{c.name_en}</span>{' '}
                  <span className="text-[#64748b] font-mono">/{c.slug}</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await apiFetch(`/admin/categories/${c.id}`, { method: 'DELETE', isAdmin: true });
                      showToast('Category deleted', 'info');
                      load();
                      refreshBootstrap();
                    } catch (err) {
                      showToast((err as Error).message, 'error');
                    }
                  }}
                  className="text-[#b91c1c]"
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-[#e2e8f0] rounded-lg p-4 space-y-3">
          <h3 className="text-sm font-bold text-[#0f172a]">Dynamic Category Attributes (Faceted Filters)</h3>
          <form onSubmit={addAttribute} className="grid grid-cols-2 gap-2">
            <select
              required
              value={attrForm.category_id}
              onChange={(e) => setAttrForm({ ...attrForm, category_id: e.target.value })}
              className="px-2.5 py-2 border rounded bg-white col-span-2"
            >
              <option value="">Select Category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name_en}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              placeholder="Attribute (e.g. RAM)"
              value={attrForm.name_en}
              onChange={(e) => setAttrForm({ ...attrForm, name_en: e.target.value })}
              className="px-2.5 py-2 border rounded"
            />
            <input
              type="text"
              placeholder="Options (comma-sep: 4GB,8GB,16GB)"
              value={attrForm.optionsText}
              onChange={(e) => setAttrForm({ ...attrForm, optionsText: e.target.value })}
              className="px-2.5 py-2 border rounded"
            />
            <button type="submit" className="col-span-2 py-2 bg-[#0f172a] text-white font-bold rounded">
              + Add Filter Attribute
            </button>
          </form>
          <div className="text-[11px] text-[#64748b] space-y-1">
            {attributes.map((a) => (
              <div key={a.id} className="p-2 bg-[#f8fafc] rounded">
                <strong>{a.name_en}</strong>: {Array.isArray(a.options) ? a.options.join(', ') : ''}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Brands */}
      <div className="bg-white border border-[#e2e8f0] rounded-lg p-4 space-y-3 h-fit">
        <h3 className="text-sm font-bold text-[#0f172a]">Official Brands</h3>
        <form onSubmit={addBrand} className="grid grid-cols-2 gap-2">
          <input
            type="text"
            required
            placeholder="Brand Name"
            value={brandForm.name}
            onChange={(e) =>
              setBrandForm({
                ...brandForm,
                name: e.target.value,
                slug: brandForm.slug || e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
              })
            }
            className="px-2.5 py-2 border rounded"
          />
          <input
            type="text"
            required
            placeholder="Slug"
            value={brandForm.slug}
            onChange={(e) => setBrandForm({ ...brandForm, slug: e.target.value })}
            className="px-2.5 py-2 border rounded font-mono"
          />
          <label className="px-2.5 py-2 border rounded bg-[#f8fafc] cursor-pointer text-center">
            {brandForm.logo_url ? 'Logo Uploaded ✓' : 'Upload Brand Logo'}
            <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadImg(e.target.files?.[0], (u) => setBrandForm({ ...brandForm, logo_url: u }))} />
          </label>
          <label className="flex items-center gap-2 px-2">
            <input type="checkbox" checked={brandForm.is_official} onChange={(e) => setBrandForm({ ...brandForm, is_official: e.target.checked })} />
            Official Mall Flagship
          </label>
          <button type="submit" className="col-span-2 py-2 bg-[#f85606] text-white font-bold rounded">
            + Add Brand
          </button>
        </form>

        <div className="divide-y divide-[#f1f5f9] pt-2">
          {brands.map((b) => (
            <div key={b.id} className="py-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {b.logo_url && <img src={b.logo_url} alt={b.name} className="w-7 h-7 object-contain border rounded" />}
                <span className="font-semibold">{b.name}</span>
                {b.is_official && <span className="px-1.5 py-0.5 bg-[#003e52] text-white text-[10px] rounded">Mall</span>}
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await apiFetch(`/admin/brands/${b.id}`, { method: 'DELETE', isAdmin: true });
                    showToast('Brand deleted', 'info');
                    load();
                    refreshBootstrap();
                  } catch (err) {
                    showToast((err as Error).message, 'error');
                  }
                }}
                className="text-[#b91c1c]"
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

interface AdminBannerRow {
  id: string;
  placement: string;
  title: string;
  subtitle?: string;
  image_desktop_url: string;
  backup_url?: string | null;
  link_url: string;
  product_id?: string | null;
  product_slug?: string | null;
  product_title?: string | null;
  sort_order?: number;
}

interface AdminPopupRow {
  id: string;
  title: string;
  subtitle: string;
  badge_text: string;
  cta_text: string;
  image_url: string;
  backup_url?: string | null;
  visual_style: string;
  size: string;
  position: string;
  display_page: string;
  is_live_style: boolean;
  show_email_input: boolean;
  contact_email: string;
  discount_type: string;
  discount_value: number | string;
  auto_voucher_code: string;
  product_ids: string[];
  primary_product_id?: string | null;
  animation_style?: string;
  frequency_cap?: string;
  popup_shape?: string;
  display_duration_sec?: number;
  trigger_delay_sec: number;
  sort_order: number;
  is_active: boolean;
  leads_count?: number;
}

interface PopupLeadRow {
  id: string;
  popup_id: string;
  popup_title?: string;
  email: string;
  created_at: string;
}

const DEFAULT_POPUP_FORM = {
  title: '',
  subtitle: '',
  badge_text: 'SPECIAL OFFER',
  cta_text: 'Claim Offer Now',
  image_url: '',
  backup_url: '',
  visual_style: 'offer_card',
  popup_shape: 'card',
  size: 'md',
  position: 'center',
  display_page: 'all',
  animation_style: 'zoom_pulse',
  frequency_cap: 'every_load',
  primary_product_id: '',
  is_live_style: true,
  show_email_input: false,
  contact_email: '',
  discount_type: 'percent',
  discount_value: '15',
  auto_voucher_code: '',
  product_ids: [] as string[],
  trigger_delay_sec: '2',
  display_duration_sec: '0',
};

export const AdminCmsView: React.FC = () => {
  const { homepageSections, refreshBootstrap, showToast } = useStore();
  const [sections, setSections] = useState(homepageSections);
  const [banners, setBanners] = useState<AdminBannerRow[]>([]);
  const [products, setProducts] = useState<AdminProductRow[]>([]);
  const [popups, setPopups] = useState<AdminPopupRow[]>([]);
  const [popupLeads, setPopupLeads] = useState<PopupLeadRow[]>([]);
  const [pages, setPages] = useState<{ slug: string; title_en: string; title_bn: string; content_html: string }[]>([]);
  const [bannerForm, setBannerForm] = useState({
    placement: 'hero',
    title: '',
    subtitle: '',
    image_desktop_url: '',
    backup_url: '',
    link_url: '/catalog',
    product_id: '',
    sort_order: '0',
  });
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [publishingBanner, setPublishingBanner] = useState(false);

  const [popupForm, setPopupForm] = useState(DEFAULT_POPUP_FORM);
  const [editingPopupId, setEditingPopupId] = useState<string | null>(null);
  const [popupProdSearch, setPopupProdSearch] = useState('');
  const [uploadingPopupImg, setUploadingPopupImg] = useState(false);
  const [savingPopup, setSavingPopup] = useState(false);
  const [previewPopupOpen, setPreviewPopupOpen] = useState(true);

  const [activePage, setActivePage] = useState<{ slug: string; title_en: string; title_bn: string; content_html: string } | null>(null);

  const load = async () => {
    const [bRes, pRes, prodRes, popRes, leadsRes] = await Promise.all([
      apiFetch<{ banners: AdminBannerRow[] }>('/admin/cms/banners', { isAdmin: true }),
      apiFetch<{ pages: typeof pages }>('/admin/cms/pages', { isAdmin: true }),
      apiFetch<{ products: AdminProductRow[] }>('/admin/products', { isAdmin: true }),
      apiFetch<{ popups: AdminPopupRow[] }>('/admin/cms/popups', { isAdmin: true }),
      apiFetch<{ leads: PopupLeadRow[] }>('/admin/cms/popup-leads', { isAdmin: true }),
    ]);
    setBanners(bRes.banners || []);
    setPages(pRes.pages || []);
    setProducts(prodRes.products || []);
    setPopups(popRes.popups || []);
    setPopupLeads(leadsRes.leads || []);
    if (!activePage && pRes.pages.length > 0) setActivePage(pRes.pages[0]);
  };

  useEffect(() => {
    setSections(homepageSections);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homepageSections]);

  const moveSection = (idx: number, dir: -1 | 1) => {
    const next = [...sections];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setSections(next);
  };

  const saveSections = async () => {
    try {
      await apiFetch('/admin/branding', {
        method: 'PATCH',
        isAdmin: true,
        body: JSON.stringify({ homepage_sections: sections }),
      });
      await refreshBootstrap();
      showToast('Homepage layout saved!', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const uploadBannerImg = async (file: File | undefined) => {
    if (!file) return;
    setUploadingBanner(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', 'banners');
      fd.append('placement', bannerForm.placement || 'hero');
      const r = await apiFetch<{ primaryUrl: string; backupUrl?: string | null; width?: number; height?: number }>(
        '/admin/upload-media',
        { method: 'POST', isAdmin: true, body: fd }
      );
      setBannerForm((prev) => ({
        ...prev,
        image_desktop_url: r.primaryUrl,
        backup_url: r.backupUrl || '',
      }));
      showToast(
        r.width && r.height
          ? `Image auto-fitted to ${r.width}×${r.height} slider size!`
          : 'Banner image uploaded!',
        'success'
      );
    } catch (err) {
      showToast((err as Error).message || 'Image upload failed', 'error');
    } finally {
      setUploadingBanner(false);
    }
  };

  const uploadPopupMedia = async (file: File | undefined) => {
    if (!file) return;
    setUploadingPopupImg(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', 'popups');
      fd.append('placement', 'popup');
      const r = await apiFetch<{ primaryUrl: string; backupUrl?: string | null }>(
        '/admin/upload-media',
        { method: 'POST', isAdmin: true, body: fd }
      );
      setPopupForm((prev) => ({
        ...prev,
        image_url: r.primaryUrl,
        backup_url: r.backupUrl || '',
      }));
      showToast('Popup image uploaded & auto-sized!', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Popup image upload failed', 'error');
    } finally {
      setUploadingPopupImg(false);
    }
  };

  const createBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bannerForm.image_desktop_url) {
      showToast('Please upload a slider image first', 'error');
      return;
    }
    setPublishingBanner(true);
    try {
      await apiFetch('/admin/cms/banners', {
        method: 'POST',
        isAdmin: true,
        body: JSON.stringify({
          ...bannerForm,
          product_id: bannerForm.product_id || null,
          title: bannerForm.title.trim() || 'Hero Slider',
        }),
      });
      setBannerForm({
        placement: bannerForm.placement,
        title: '',
        subtitle: '',
        image_desktop_url: '',
        backup_url: '',
        link_url: '/catalog',
        product_id: '',
        sort_order: '0',
      });
      showToast('Slider banner published!', 'success');
      await load();
    } catch (err) {
      showToast((err as Error).message || 'Failed to publish banner', 'error');
    } finally {
      setPublishingBanner(false);
    }
  };

  const attachProductToBanner = async (bannerId: string, productId: string) => {
    try {
      await apiFetch(`/admin/cms/banners/${bannerId}`, {
        method: 'PATCH',
        isAdmin: true,
        body: JSON.stringify({ product_id: productId || null }),
      });
      showToast(productId ? 'Slider linked to product!' : 'Slider product link cleared', 'success');
      await load();
    } catch (err) {
      showToast((err as Error).message || 'Failed to update slider link', 'error');
    }
  };

  const togglePopupProductId = (pid: string) => {
    setPopupForm((prev) => ({
      ...prev,
      product_ids: prev.product_ids.includes(pid)
        ? prev.product_ids.filter((id) => id !== pid)
        : [...prev.product_ids, pid],
    }));
  };

  const savePopup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!popupForm.title.trim()) {
      showToast('Popup headline / title is required', 'error');
      return;
    }
    setSavingPopup(true);
    try {
      const payload = {
        ...popupForm,
        discount_value: Number(popupForm.discount_value || 0),
        trigger_delay_sec: Math.max(0, Number(popupForm.trigger_delay_sec || 0)),
        display_duration_sec: Math.max(0, Number(popupForm.display_duration_sec || 0)),
      };
      if (editingPopupId) {
        await apiFetch(`/admin/cms/popups/${editingPopupId}`, {
          method: 'PATCH',
          isAdmin: true,
          body: JSON.stringify(payload),
        });
        showToast('Popup updated successfully!', 'success');
      } else {
        const res = await apiFetch<{ id: string; auto_voucher_code: string }>('/admin/cms/popups', {
          method: 'POST',
          isAdmin: true,
          body: JSON.stringify(payload),
        });
        showToast(
          res.auto_voucher_code
            ? `Popup created with auto-coupon ${res.auto_voucher_code}!`
            : 'Offer popup published!',
          'success'
        );
      }
      setEditingPopupId(null);
      setPopupForm(DEFAULT_POPUP_FORM);
      await load();
    } catch (err) {
      showToast((err as Error).message || 'Failed to save popup', 'error');
    } finally {
      setSavingPopup(false);
    }
  };

  const startEditPopup = (pop: AdminPopupRow) => {
    setEditingPopupId(pop.id);
    setPopupForm({
      title: pop.title || '',
      subtitle: pop.subtitle || '',
      badge_text: pop.badge_text || 'SPECIAL OFFER',
      cta_text: pop.cta_text || 'Claim Offer Now',
      image_url: pop.image_url || '',
      backup_url: pop.backup_url || '',
      visual_style: pop.visual_style || 'offer_card',
      popup_shape: pop.popup_shape || 'card',
      size: pop.size || 'md',
      position: pop.position || 'center',
      display_page: pop.display_page || 'all',
      animation_style: pop.animation_style || 'zoom_pulse',
      frequency_cap: pop.frequency_cap || 'every_load',
      primary_product_id: pop.primary_product_id || '',
      is_live_style: Boolean(pop.is_live_style),
      show_email_input: Boolean(pop.show_email_input),
      contact_email: pop.contact_email || '',
      discount_type: pop.discount_type || 'percent',
      discount_value: String(pop.discount_value ?? '15'),
      auto_voucher_code: pop.auto_voucher_code || '',
      product_ids: Array.isArray(pop.product_ids) ? pop.product_ids : [],
      trigger_delay_sec: String(pop.trigger_delay_sec ?? '2'),
      display_duration_sec: String(pop.display_duration_sec ?? '0'),
    });
    setPreviewPopupOpen(true);
  };

  const saveCmsPage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePage) return;
    try {
      await apiFetch(`/admin/cms/pages/${activePage.slug}`, {
        method: 'PATCH',
        isAdmin: true,
        body: JSON.stringify(activePage),
      });
      showToast(`Page "${activePage.slug}" published!`, 'success');
      load();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const filteredPopupProducts = products.filter(
    (p) => !popupProdSearch.trim() || p.title_en.toLowerCase().includes(popupProdSearch.trim().toLowerCase())
  );

  return (
    <div className="space-y-6 text-xs">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Homepage Section Builder */}
        <div className="bg-white border border-[#e2e8f0] rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0f172a]">Homepage Section Order & Visibility</h3>
            <button type="button" onClick={saveSections} className="px-3 py-1.5 bg-[#00a650] text-white font-bold rounded">
              Save Layout
            </button>
          </div>
          <div className="space-y-1.5">
            {sections.map((s, idx) => (
              <div key={s.key} className="flex items-center justify-between p-2.5 bg-[#f8fafc] border border-[#e2e8f0] rounded">
                <label className="flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={s.enabled}
                    onChange={(e) => {
                      const next = [...sections];
                      next[idx] = { ...s, enabled: e.target.checked };
                      setSections(next);
                    }}
                  />
                  {s.label}
                </label>
                <div className="flex gap-1">
                  <button type="button" onClick={() => moveSection(idx, -1)} className="p-1 border rounded bg-white">
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => moveSection(idx, 1)} className="p-1 border rounded bg-white">
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Hero & Promo Banners with Product Linking */}
        <div className="bg-white border border-[#e2e8f0] rounded-lg p-4 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-[#0f172a]">Hero & Promo Banners (Product-Linked)</h3>
            <p className="text-[11px] text-[#64748b]">
              Upload any photo size — auto-fits 1200×516 Hero Slider. Link any listed product so clicking opens that product directly.
            </p>
          </div>
          <form onSubmit={createBanner} className="grid grid-cols-2 gap-2">
            <select
              value={bannerForm.placement}
              onChange={(e) => setBannerForm({ ...bannerForm, placement: e.target.value })}
              className="px-2.5 py-2 border rounded bg-white"
            >
              <option value="hero">Hero Slider (1200×516)</option>
              <option value="shortcut">Promo Strip (800×320)</option>
            </select>
            <input
              type="text"
              placeholder="Banner Title (optional)"
              value={bannerForm.title}
              onChange={(e) => setBannerForm({ ...bannerForm, title: e.target.value })}
              className="px-2.5 py-2 border rounded"
            />
            <div className="col-span-2">
              <label className="block text-[10px] font-semibold text-[#475569] mb-1">
                Link Slider to Listed Product (Customer clicks slider → opens product page)
              </label>
              <select
                value={bannerForm.product_id}
                onChange={(e) => {
                  const pid = e.target.value;
                  const chosen = products.find((p) => p.id === pid);
                  setBannerForm((prev) => ({
                    ...prev,
                    product_id: pid,
                    link_url: chosen ? `/products/${chosen.slug}` : '/catalog',
                    title: prev.title || chosen?.title_en || '',
                  }));
                }}
                className="w-full px-2.5 py-2 border rounded bg-white"
              >
                <option value="">-- Optional: Select Listed Product (or use custom URL below) --</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title_en} — ৳{Number(p.discount_price || p.base_price).toLocaleString()} ({p.status})
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              placeholder="Fallback Link URL (e.g. /catalog)"
              value={bannerForm.link_url}
              onChange={(e) => setBannerForm({ ...bannerForm, link_url: e.target.value })}
              className="px-2.5 py-2 border rounded"
            />
            <label className="px-2.5 py-2 border rounded bg-[#f8fafc] hover:bg-[#f1f5f9] cursor-pointer text-center font-semibold flex items-center justify-center">
              {uploadingBanner
                ? 'Auto-Resizing...'
                : bannerForm.image_desktop_url
                ? 'Fitted Image Ready ✓'
                : 'Upload Banner Image'}
              <input
                type="file"
                accept="image/*"
                disabled={uploadingBanner}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  uploadBannerImg(file);
                }}
              />
            </label>
            {bannerForm.image_desktop_url && (
              <div className="col-span-2 rounded border border-[#e2e8f0] overflow-hidden bg-[#f8fafc]">
                <img
                  src={bannerForm.image_desktop_url}
                  alt="Fitted slider preview"
                  className="w-full aspect-[1200/516] object-cover"
                />
              </div>
            )}
            <button
              type="submit"
              disabled={uploadingBanner || publishingBanner}
              className="col-span-2 py-2 bg-[#f85606] hover:bg-[#d94802] text-white font-bold rounded disabled:opacity-60"
            >
              {publishingBanner ? 'Publishing...' : '+ Publish Banner'}
            </button>
          </form>

          <div className="space-y-2 max-h-64 overflow-y-auto pt-2">
            {banners.map((b) => (
              <div key={b.id} className="p-2.5 border rounded space-y-2 bg-[#f8fafc]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <img src={b.image_desktop_url} alt={b.title} className="w-16 h-9 object-cover rounded shrink-0" />
                    <div className="min-w-0">
                      <div className="font-bold truncate">{b.title}</div>
                      <div className="text-[10px] text-[#64748b] truncate">
                        {b.placement.toUpperCase()} · {b.product_title ? `Product: ${b.product_title}` : b.link_url}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await apiFetch(`/admin/cms/banners/${b.id}`, { method: 'DELETE', isAdmin: true });
                        showToast('Banner deleted', 'info');
                        load();
                      } catch (err) {
                        showToast((err as Error).message, 'error');
                      }
                    }}
                    className="text-[#b91c1c] shrink-0 font-semibold"
                  >
                    Delete
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-semibold text-[#475569] shrink-0">Linked Product:</span>
                  <select
                    value={b.product_id || ''}
                    onChange={(e) => attachProductToBanner(b.id, e.target.value)}
                    className="flex-1 px-2 py-1 border rounded bg-white text-[11px]"
                  >
                    <option value="">Custom Link ({b.link_url})</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title_en}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Offer Popups & Live Video-Style Builder */}
      <div className="bg-white border border-[#e2e8f0] rounded-lg p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e2e8f0] pb-3">
          <div>
            <h3 className="text-sm font-bold text-[#0f172a] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#f85606]" />
              Offer Popups & Live Video-Style Builder ({popups.length} Popups)
            </h3>
            <p className="text-[11px] text-[#64748b] mt-0.5">
              Create unlimited popups with custom styles, sizes, discounts, product cards, live video-like motion, and optional email capture.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPreviewPopupOpen((v) => !v)}
            className="px-3 py-1.5 border border-[#cbd5e1] rounded font-semibold flex items-center gap-1.5 hover:bg-[#f8fafc]"
          >
            <Eye className="w-3.5 h-3.5" />
            {previewPopupOpen ? 'Hide Live Preview' : 'Live Preview'}
          </button>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <form onSubmit={savePopup} className="xl:col-span-7 space-y-3">
            {editingPopupId && (
              <div className="p-2.5 bg-amber-50 border border-amber-300 rounded flex items-center justify-between gap-2 text-amber-900">
                <span className="font-bold">Editing Existing Popup</span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingPopupId(null);
                    setPopupForm(DEFAULT_POPUP_FORM);
                  }}
                  className="px-2.5 py-1 bg-white border border-amber-300 rounded text-[11px] font-semibold"
                >
                  Cancel Edit
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">Popup Headline *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Flash Eid Deal — Save 25% Today!"
                  value={popupForm.title}
                  onChange={(e) => setPopupForm({ ...popupForm, title: e.target.value })}
                  className="w-full px-2.5 py-2 border rounded"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">Badge / Eyebrow Text</label>
                <input
                  type="text"
                  placeholder="e.g. LIVE OFFER / VIP DEAL"
                  value={popupForm.badge_text}
                  onChange={(e) => setPopupForm({ ...popupForm, badge_text: e.target.value })}
                  className="w-full px-2.5 py-2 border rounded"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">Offer Subtitle / Message</label>
                <input
                  type="text"
                  placeholder="Short persuasive description shown inside the popup"
                  value={popupForm.subtitle}
                  onChange={(e) => setPopupForm({ ...popupForm, subtitle: e.target.value })}
                  className="w-full px-2.5 py-2 border rounded"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">Popup Shape (আকৃতি)</label>
                <select
                  value={popupForm.popup_shape}
                  onChange={(e) => setPopupForm({ ...popupForm, popup_shape: e.target.value })}
                  className="w-full px-2 py-2 border rounded bg-white text-xs font-semibold text-[#0f172a]"
                >
                  <option value="card">Standard Offer Card</option>
                  <option value="circle">Round Circle Badge (গোল)</option>
                  <option value="mini_corner">Mini Corner Widget (ছোট)</option>
                  <option value="pill">Floating Pill Capsule</option>
                  <option value="square">Compact Square Box</option>
                  <option value="wide_strip">Wide Horizontal Strip</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">Visual Theme (স্টাইল)</label>
                <select
                  value={popupForm.visual_style}
                  onChange={(e) => setPopupForm({ ...popupForm, visual_style: e.target.value })}
                  className="w-full px-2 py-2 border rounded bg-white text-xs"
                >
                  <option value="offer_card">Warm Offer Card</option>
                  <option value="editorial_split">Editorial Split</option>
                  <option value="flash_dark">Dark Flash Showcase</option>
                  <option value="minimal_clean">Minimal Clean</option>
                  <option value="neon_cyber">Cyber Neon Glow</option>
                  <option value="festive_celebration">Festive Celebration</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">Popup Size (সাইজ)</label>
                <select
                  value={popupForm.size}
                  onChange={(e) => setPopupForm({ ...popupForm, size: e.target.value })}
                  className="w-full px-2 py-2 border rounded bg-white text-xs"
                >
                  <option value="xs">Extra Small (Mini)</option>
                  <option value="sm">Small (Compact)</option>
                  <option value="md">Medium (Standard)</option>
                  <option value="lg">Large (Showcase)</option>
                  <option value="xl">Extra Large</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">Corner / Position</label>
                <select
                  value={popupForm.position}
                  onChange={(e) => setPopupForm({ ...popupForm, position: e.target.value })}
                  className="w-full px-2 py-2 border rounded bg-white text-xs font-semibold text-[#0f172a]"
                >
                  <option value="center">Center Modal</option>
                  <option value="bottom_right">Bottom Right Corner (নিচে ডানে)</option>
                  <option value="bottom_left">Bottom Left Corner (নিচে বামে)</option>
                  <option value="top_right">Top Right Corner (উপরে ডানে)</option>
                  <option value="top_left">Top Left Corner (উপরে বামে)</option>
                  <option value="top_banner">Top Sticky Strip</option>
                  <option value="bottom_banner">Bottom Sticky Strip</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">Zoom & Motion Effect</label>
                <select
                  value={popupForm.animation_style}
                  onChange={(e) => setPopupForm({ ...popupForm, animation_style: e.target.value })}
                  className="w-full px-2 py-2 border rounded bg-white text-xs"
                >
                  <option value="zoom_pulse">Continuous Zoom In & Out</option>
                  <option value="zoom_fade">Cinematic Zoom In</option>
                  <option value="slide_bounce">Slide-Up & Bounce</option>
                  <option value="flip_card_3d">3D Card Flip</option>
                  <option value="pulse_glow">Aurora Pulse Glow</option>
                  <option value="live_stream">Live Equalizer Motion</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">Frequency Capping</label>
                <select
                  value={popupForm.frequency_cap}
                  onChange={(e) => setPopupForm({ ...popupForm, frequency_cap: e.target.value })}
                  className="w-full px-2 py-2 border rounded bg-white text-xs"
                >
                  <option value="every_load">প্রতিবার পেজ লোডে</option>
                  <option value="once_per_session">প্রতি সেশনে একবার</option>
                  <option value="once_per_day">২৪ ঘণ্টায় একবার</option>
                  <option value="max_2_times">সর্বোচ্চ ২ বার</option>
                  <option value="until_closed">বন্ধ করলে আর দেখাবে না</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">Show On Page</label>
                <select
                  value={popupForm.display_page}
                  onChange={(e) => setPopupForm({ ...popupForm, display_page: e.target.value })}
                  className="w-full px-2 py-2 border rounded bg-white text-xs"
                >
                  <option value="all">All Store Pages</option>
                  <option value="home">Homepage Only</option>
                  <option value="catalog">Catalog & Categories</option>
                  <option value="product">Product Detail Pages</option>
                  <option value="cart_checkout">Cart & Checkout</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">Auto-Hide After (Sec)</label>
                <input
                  type="number"
                  min="0"
                  max="600"
                  placeholder="0 = Stay open"
                  value={popupForm.display_duration_sec}
                  onChange={(e) => setPopupForm({ ...popupForm, display_duration_sec: e.target.value })}
                  className="w-full px-2 py-2 border rounded bg-white text-xs"
                  title="0 = stays open until visitor closes it"
                />
              </div>
            </div>

            {/* Discount + CTA + Delay */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 p-2.5 bg-[#fff7f2] border border-[#fed7aa] rounded">
              <div>
                <label className="block text-[10px] font-semibold text-[#9a3412] mb-1">Discount Type</label>
                <select
                  value={popupForm.discount_type}
                  onChange={(e) => setPopupForm({ ...popupForm, discount_type: e.target.value })}
                  className="w-full px-2 py-1.5 border rounded bg-white"
                >
                  <option value="percent">% Percent Off</option>
                  <option value="fixed">৳ Fixed Off</option>
                  <option value="none">No Discount</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-[#9a3412] mb-1">Discount Value</label>
                <input
                  type="number"
                  min="0"
                  disabled={popupForm.discount_type === 'none'}
                  value={popupForm.discount_value}
                  onChange={(e) => setPopupForm({ ...popupForm, discount_value: e.target.value })}
                  className="w-full px-2 py-1.5 border rounded bg-white disabled:opacity-50"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-[#9a3412] mb-1">Auto Coupon Code</label>
                <input
                  type="text"
                  disabled={popupForm.discount_type === 'none'}
                  placeholder="Auto-generated"
                  value={popupForm.auto_voucher_code}
                  onChange={(e) => setPopupForm({ ...popupForm, auto_voucher_code: e.target.value.toUpperCase() })}
                  className="w-full px-2 py-1.5 border rounded bg-white font-mono uppercase disabled:opacity-50"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-[#9a3412] mb-1">Button Label</label>
                <input
                  type="text"
                  value={popupForm.cta_text}
                  onChange={(e) => setPopupForm({ ...popupForm, cta_text: e.target.value })}
                  className="w-full px-2 py-1.5 border rounded bg-white"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-[#9a3412] mb-1">Delay Start (Sec)</label>
                <input
                  type="number"
                  min="0"
                  max="60"
                  value={popupForm.trigger_delay_sec}
                  onChange={(e) => setPopupForm({ ...popupForm, trigger_delay_sec: e.target.value })}
                  className="w-full px-2 py-1.5 border rounded bg-white"
                />
              </div>
            </div>

            {/* Image + Live Motion + Email Options */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="p-2.5 border rounded bg-[#f8fafc] space-y-2">
                <label className="block text-[11px] font-semibold text-[#0f172a]">Popup Image & Live Video-Style Effect</label>
                <label className="block w-full px-3 py-2 border border-dashed border-[#94a3b8] rounded bg-white hover:bg-[#f1f5f9] cursor-pointer text-center font-semibold">
                  {uploadingPopupImg
                    ? 'Uploading Image...'
                    : popupForm.image_url
                    ? 'Popup Image Uploaded ✓ (Change)'
                    : 'Upload Popup Visual / Photo'}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingPopupImg}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      uploadPopupMedia(f);
                    }}
                  />
                </label>
                <label className="flex items-start gap-2 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={popupForm.is_live_style}
                    onChange={(e) => setPopupForm({ ...popupForm, is_live_style: e.target.checked })}
                    className="mt-0.5"
                  />
                  <span className="text-[11px] text-[#334155]">
                    <strong>Live Video-Style Motion:</strong> smooth zoom pan, light sweep & live animated offer bars (no video file needed)
                  </span>
                </label>
              </div>

              <div className="p-2.5 border rounded bg-[#f8fafc] space-y-2">
                <label className="block text-[11px] font-semibold text-[#0f172a] flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5 text-[#f85606]" /> Optional Email Settings
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={popupForm.show_email_input}
                    onChange={(e) => setPopupForm({ ...popupForm, show_email_input: e.target.checked })}
                  />
                  <span className="text-[11px]">Add Email Subscribe Input Box inside Popup</span>
                </label>
                <input
                  type="email"
                  placeholder="Optional Contact Email shown in popup (e.g. deals@store.com)"
                  value={popupForm.contact_email}
                  onChange={(e) => setPopupForm({ ...popupForm, contact_email: e.target.value })}
                  className="w-full px-2.5 py-1.5 border rounded bg-white"
                />
              </div>
            </div>

            {/* Primary Linked Product for Popup */}
            <div className="p-3 border border-amber-300 rounded-lg bg-amber-50/70 space-y-2">
              <label className="block text-xs font-bold text-amber-900 flex items-center gap-1.5">
                <Gift className="w-4 h-4 text-[#f85606]" />
                Primary Offer Product (প্রধান পণ্য বাছাই করুন — যার সাথে পপ-আপ লিংক থাকবে)
              </label>
              <select
                value={popupForm.primary_product_id}
                onChange={(e) => setPopupForm({ ...popupForm, primary_product_id: e.target.value })}
                className="w-full px-2.5 py-2 border border-amber-300 rounded bg-white text-xs font-medium"
              >
                <option value="">-- No specific primary product (General storewide popup) --</option>
                {products.map((p) => {
                  const pPrice = Number(p.discount_price || p.base_price);
                  return (
                    <option key={p.id} value={p.id}>
                      {p.title_en} (মূল দাম: ৳{pPrice.toLocaleString()})
                    </option>
                  );
                })}
              </select>
              <p className="text-[11px] text-amber-800 leading-relaxed">
                💡 <strong>কঠোর মূল্য নীতি:</strong> এই পপ-আপে ক্লিক করলে কাস্টমার সরাসরি পণ্যটিতে যাবে এবং অফার কুপনটি সক্রিয় হবে। সাধারণ ব্রাউজিং বা সরাসরি এলে পণ্যের মূল দাম অপরিবর্তিত থাকবে।
              </p>
            </div>

            {/* Product Multi-Select for Popup */}
            <div className="p-2.5 border rounded bg-[#f8fafc] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[#0f172a]">
                  Attach Listed Products ({popupForm.product_ids.length} selected — discount auto-applies when clicked)
                </span>
                <input
                  type="text"
                  placeholder="Search products..."
                  value={popupProdSearch}
                  onChange={(e) => setPopupProdSearch(e.target.value)}
                  className="px-2 py-1 border rounded bg-white w-48"
                />
              </div>
              {products.length === 0 ? (
                <div className="text-[11px] text-[#b45309] bg-[#fef3c7] border border-[#fde68a] rounded p-2">
                  No products listed yet. Add products under Products & Inventory to link them inside popups.
                </div>
              ) : (
                <div className="max-h-36 overflow-y-auto bg-white border rounded divide-y divide-[#f1f5f9]">
                  {filteredPopupProducts.map((p) => {
                    const price = Number(p.discount_price || p.base_price);
                    const dv = Number(popupForm.discount_value || 0);
                    const offerPrice =
                      popupForm.discount_type === 'percent'
                        ? Math.max(0, Math.round(price * (1 - dv / 100)))
                        : popupForm.discount_type === 'fixed'
                        ? Math.max(0, price - dv)
                        : price;
                    return (
                      <label key={p.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5 cursor-pointer hover:bg-[#f8fafc]">
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={popupForm.product_ids.includes(p.id)}
                            onChange={() => togglePopupProductId(p.id)}
                          />
                          <span className="truncate font-medium">{p.title_en}</span>
                        </span>
                        <span className="text-[11px] shrink-0 tabular-nums">
                          <span className="text-[#64748b] line-through mr-1">৳{price.toLocaleString()}</span>
                          <span className="font-bold text-[#f85606]">৳{offerPrice.toLocaleString()}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={savingPopup || uploadingPopupImg}
              className="w-full py-2.5 bg-[#0f172a] hover:bg-[#1e293b] text-white font-bold rounded disabled:opacity-60"
            >
              {savingPopup
                ? 'Saving Popup...'
                : editingPopupId
                ? 'Update Offer Popup'
                : '+ Create & Publish Offer Popup'}
            </button>
          </form>

          {/* Right Column: Live Visual Preview + Existing Popups */}
          <div className="xl:col-span-5 space-y-4">
            {previewPopupOpen && (() => {
              const previewDisc =
                popupForm.discount_type !== 'none' && Number(popupForm.discount_value) > 0
                  ? popupForm.discount_type === 'percent'
                    ? `${popupForm.discount_value}% OFF`
                    : `৳${popupForm.discount_value} OFF`
                  : '';
              const prevPrimary = products.find((p) => p.id === popupForm.primary_product_id) || null;
              const prevImg = popupForm.image_url || prevPrimary?.primary_image || '';
              const themeCls =
                popupForm.visual_style === 'neon_cyber'
                  ? 'bg-slate-950 text-cyan-300 border-2 border-cyan-400 shadow-[0_0_24px_rgba(6,182,212,0.4)]'
                  : popupForm.visual_style === 'festive_celebration'
                  ? 'bg-gradient-to-br from-amber-500 via-rose-600 to-purple-800 text-white border-2 border-amber-300'
                  : popupForm.visual_style === 'flash_dark'
                  ? 'bg-[#0f172a] text-white border-[#334155]'
                  : popupForm.visual_style === 'minimal_clean'
                  ? 'bg-white text-[#0f172a] border-[#e2e8f0]'
                  : 'bg-gradient-to-br from-[#fff7f2] to-white text-[#0f172a] border-[#fed7aa]';

              const effShape =
                popupForm.position === 'top_banner' || popupForm.position === 'bottom_banner'
                  ? 'wide_strip'
                  : popupForm.popup_shape;
              const animCls = popupForm.animation_style === 'zoom_pulse' ? 'animate-zoom-pulse' : '';

              return (
                <div className="border border-[#cbd5e1] rounded-lg p-3 bg-[#f1f5f9]">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-[#475569] mb-2.5">
                    <span>
                      LIVE PREVIEW ({effShape.toUpperCase()} · {popupForm.size.toUpperCase()} · {popupForm.position})
                    </span>
                    {Number(popupForm.display_duration_sec) > 0 && (
                      <span className="px-1.5 py-0.5 bg-slate-800 text-white rounded flex items-center gap-1">
                        <Clock className="w-2.5 h-2.5" /> {popupForm.display_duration_sec}s Auto-Hide
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-center py-2">
                    {effShape === 'circle' ? (
                      <div
                        className={`w-44 h-44 rounded-full overflow-hidden border-2 border-[#f85606] shadow-2xl relative flex flex-col items-center justify-end p-3 text-center bg-slate-900 ${animCls}`}
                      >
                        {prevImg && (
                          <img
                            src={prevImg}
                            alt="Circle Preview"
                            className={`absolute inset-0 w-full h-full object-cover ${popupForm.is_live_style ? 'animate-ken-burns' : ''}`}
                          />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/15" />
                        <div className="relative z-10 flex flex-col items-center gap-1">
                          {previewDisc && (
                            <span className="px-2 py-0.5 bg-[#f85606] text-white text-[10px] font-black rounded-full">
                              {previewDisc}
                            </span>
                          )}
                          <span className="text-white text-xs font-extrabold line-clamp-2">
                            {popupForm.title || 'Circle Deal'}
                          </span>
                          <span className="px-2.5 py-0.5 bg-white text-[#0f172a] text-[10px] font-extrabold rounded-full">
                            {popupForm.cta_text || 'Claim'}
                          </span>
                        </div>
                      </div>
                    ) : effShape === 'pill' ? (
                      <div
                        className={`${themeCls} ${animCls} rounded-full border px-3 py-2 flex items-center gap-2.5 shadow-xl w-full max-w-sm`}
                      >
                        {prevImg && (
                          <img src={prevImg} alt="Pill" className="w-9 h-9 rounded-full object-cover shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1">
                            {previewDisc && (
                              <span className="px-1.5 py-0.5 bg-[#f85606] text-white text-[9px] font-black rounded-full">
                                {previewDisc}
                              </span>
                            )}
                            <span className="text-xs font-bold truncate">{popupForm.title || 'Floating Pill Offer'}</span>
                          </div>
                        </div>
                        <span className="px-2.5 py-1 bg-[#f85606] text-white text-[10px] font-bold rounded-full shrink-0">
                          {popupForm.cta_text || 'Claim'}
                        </span>
                      </div>
                    ) : effShape === 'mini_corner' ? (
                      <div className={`${themeCls} ${animCls} w-60 rounded-xl border shadow-xl overflow-hidden`}>
                        {prevImg && (
                          <div className="h-24 relative overflow-hidden">
                            <img src={prevImg} alt="Mini" className="w-full h-full object-cover" />
                            {previewDisc && (
                              <span className="absolute bottom-1.5 left-2 px-2 py-0.5 bg-[#f85606] text-white text-[10px] font-black rounded">
                                {previewDisc}
                              </span>
                            )}
                          </div>
                        )}
                        <div className="p-2.5 space-y-1.5">
                          <div className="text-xs font-extrabold line-clamp-2">
                            {popupForm.title || 'Mini Corner Deal'}
                          </div>
                          <div className="py-1.5 bg-[#f85606] text-white text-center text-[11px] font-bold rounded-lg">
                            {popupForm.cta_text || 'Claim Offer'}
                          </div>
                        </div>
                      </div>
                    ) : effShape === 'square' ? (
                      <div className={`${themeCls} ${animCls} w-64 aspect-square rounded-2xl border shadow-xl overflow-hidden flex flex-col justify-between`}>
                        <div className="h-[52%] relative overflow-hidden bg-slate-900">
                          {prevImg && <img src={prevImg} alt="Square" className="w-full h-full object-cover" />}
                          {previewDisc && (
                            <span className="absolute bottom-2 left-2 px-2 py-0.5 bg-[#f85606] text-white text-[10px] font-black rounded">
                              {previewDisc}
                            </span>
                          )}
                        </div>
                        <div className="p-3 flex-1 flex flex-col justify-between">
                          <div className="text-xs font-extrabold line-clamp-2">
                            {popupForm.title || 'Square Deal Box'}
                          </div>
                          <div className="py-1.5 bg-[#f85606] text-white text-center text-[11px] font-bold rounded-xl">
                            {popupForm.cta_text || 'Claim Offer'}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className={`${themeCls} ${animCls} w-full rounded-xl overflow-hidden border shadow-lg`}>
                        {prevImg && (
                          <div className="relative h-32 overflow-hidden bg-[#1e293b]">
                            <img
                              src={prevImg}
                              alt="Preview"
                              className={`w-full h-full object-cover ${popupForm.is_live_style ? 'animate-ken-burns' : ''}`}
                            />
                            {popupForm.is_live_style && (
                              <>
                                <div className="animate-live-shimmer" />
                                <div className="absolute top-2 left-2 px-2 py-1 bg-[#dc2626] text-white text-[10px] font-bold rounded flex items-center gap-1.5">
                                  <span className="flex items-end gap-0.5 h-3">
                                    <span className="w-0.5 h-3 bg-white animate-live-eq-1" />
                                    <span className="w-0.5 h-3 bg-white animate-live-eq-2" />
                                    <span className="w-0.5 h-3 bg-white animate-live-eq-3" />
                                  </span>
                                  LIVE OFFER
                                </div>
                              </>
                            )}
                          </div>
                        )}
                        <div className="p-3.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            {popupForm.badge_text && (
                              <span className="text-[10px] font-bold uppercase tracking-wider text-[#f85606]">
                                {popupForm.badge_text}
                              </span>
                            )}
                            {previewDisc && (
                              <span className="px-2 py-0.5 bg-[#f85606] text-white text-[10px] font-bold rounded">
                                {previewDisc}
                              </span>
                            )}
                          </div>
                          <div className="font-bold text-sm">{popupForm.title || 'Your Offer Headline Here'}</div>
                          {popupForm.subtitle && <p className="text-[11px] opacity-80">{popupForm.subtitle}</p>}
                          <div className="pt-1 flex items-center justify-between">
                            <span className="px-3 py-1.5 bg-[#f85606] text-white text-[11px] font-bold rounded flex items-center gap-1">
                              {popupForm.cta_text || 'Claim Offer'} <ArrowRight className="w-3 h-3" />
                            </span>
                            {popupForm.contact_email && (
                              <span className="text-[10px] opacity-75">{popupForm.contact_email}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            <div className="space-y-2 max-h-96 overflow-y-auto">
              <div className="font-bold text-[#0f172a]">Configured Storefront Popups ({popups.length})</div>
              {popups.length === 0 ? (
                <div className="p-4 border border-dashed rounded text-center text-[#64748b]">
                  No offer popups created yet. Create multiple popups for homepage, catalog, product pages, or checkout.
                </div>
              ) : (
                popups.map((pop) => (
                  <div key={pop.id} className="p-3 border rounded-lg bg-[#f8fafc] space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-[#0f172a] truncate">{pop.title}</div>
                        <div className="text-[10px] text-[#64748b]">
                          Shape: {pop.popup_shape || 'card'} · Pos: {pop.position} · Size: {pop.size.toUpperCase()} · Page: {pop.display_page} · Stay:{' '}
                          {Number(pop.display_duration_sec || 0) > 0 ? `${pop.display_duration_sec}s` : 'Until closed'}
                        </div>
                      </div>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                          pop.is_active ? 'bg-[#dcfce7] text-[#15803d]' : 'bg-[#fee2e2] text-[#b91c1c]'
                        }`}
                      >
                        {pop.is_active ? 'Active' : 'Paused'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#334155]">
                      {pop.is_live_style && <span className="font-bold text-[#dc2626]">Live Motion ON</span>}
                      {pop.discount_type !== 'none' && Number(pop.discount_value) > 0 && (
                        <span className="font-semibold text-[#f85606]">
                          {pop.discount_type === 'percent' ? `${pop.discount_value}% OFF` : `৳${pop.discount_value} OFF`}
                          {pop.auto_voucher_code ? ` (${pop.auto_voucher_code})` : ''}
                        </span>
                      )}
                      {pop.primary_product_id && (
                        <span className="px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded font-semibold">
                          Primary Product Linked
                        </span>
                      )}
                      <span>Products: {Array.isArray(pop.product_ids) ? pop.product_ids.length : 0}</span>
                      {pop.show_email_input && <span>Leads: {pop.leads_count || 0}</span>}
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => startEditPopup(pop)}
                        className="px-2.5 py-1 border rounded bg-white text-[11px] font-semibold text-[#0f172a] hover:bg-[#f1f5f9] flex items-center gap-1"
                      >
                        <Edit3 className="w-3 h-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiFetch(`/admin/cms/popups/${pop.id}`, {
                              method: 'PATCH',
                              isAdmin: true,
                              body: JSON.stringify({ is_active: !pop.is_active }),
                            });
                            load();
                          } catch (err) {
                            showToast((err as Error).message, 'error');
                          }
                        }}
                        className="px-2.5 py-1 border rounded bg-white text-[11px] font-semibold"
                      >
                        {pop.is_active ? 'Pause' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiFetch(`/admin/cms/popups/${pop.id}`, { method: 'DELETE', isAdmin: true });
                            if (editingPopupId === pop.id) {
                              setEditingPopupId(null);
                              setPopupForm(DEFAULT_POPUP_FORM);
                            }
                            showToast('Popup deleted', 'info');
                            load();
                          } catch (err) {
                            showToast((err as Error).message, 'error');
                          }
                        }}
                        className="px-2.5 py-1 text-[#b91c1c] text-[11px] font-semibold"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              )}

              {popupLeads.length > 0 && (
                <div className="pt-2">
                  <div className="font-bold text-[#0f172a] mb-1">Captured Popup Email Leads ({popupLeads.length})</div>
                  <div className="max-h-32 overflow-y-auto border rounded bg-white divide-y divide-[#f1f5f9]">
                    {popupLeads.map((l) => (
                      <div key={l.id} className="px-2.5 py-1.5 flex items-center justify-between text-[11px]">
                        <span className="font-medium">{l.email}</span>
                        <span className="text-[10px] text-[#64748b] truncate max-w-[140px]">{l.popup_title || 'Popup'}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* CMS Legal & Help Pages */}
      <div className="bg-white border border-[#e2e8f0] rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#0f172a]">CMS Legal, Policy & Help Pages</h3>
          <div className="flex flex-wrap gap-1.5">
            {pages.map((p) => (
              <button
                key={p.slug}
                type="button"
                onClick={() => setActivePage(p)}
                className={`px-2.5 py-1 rounded border ${
                  activePage?.slug === p.slug ? 'bg-[#0f172a] text-white border-[#0f172a]' : 'bg-[#f8fafc]'
                }`}
              >
                {p.slug}
              </button>
            ))}
          </div>
        </div>
        {activePage && (
          <form onSubmit={saveCmsPage} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={activePage.title_en}
                onChange={(e) => setActivePage({ ...activePage, title_en: e.target.value })}
                placeholder="Page Title (EN)"
                className="px-3 py-2 border rounded"
              />
              <input
                type="text"
                value={activePage.title_bn}
                onChange={(e) => setActivePage({ ...activePage, title_bn: e.target.value })}
                placeholder="Page Title (BN)"
                className="px-3 py-2 border rounded"
              />
            </div>
            <textarea
              rows={5}
              value={activePage.content_html}
              onChange={(e) => setActivePage({ ...activePage, content_html: e.target.value })}
              className="w-full p-3 border rounded font-mono"
            />
            <button type="submit" className="px-5 py-2 bg-[#00a650] text-white font-bold rounded">
              Save /{activePage.slug} Page
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

interface FlashSaleItemRow {
  id: string;
  flash_sale_id: string;
  product_id: string;
  flash_price: string;
  stock_limit: number;
  sold_count: number;
  title_en: string;
  base_price: string;
}

export const AdminMarketingView: React.FC = () => {
  const { showToast } = useStore();
  const [sales, setSales] = useState<{ id: string; title: string; start_time: string; end_time: string }[]>([]);
  const [saleItems, setSaleItems] = useState<FlashSaleItemRow[]>([]);
  const [vouchers, setVouchers] = useState<{
    id: string;
    code: string;
    type: string;
    value: string;
    min_spend: string;
    max_discount?: string | null;
    used_count: number;
    usage_limit: number;
    per_user_limit?: number;
    expires_at: string;
    is_active?: boolean;
    applicable_product_ids?: string[];
  }[]>([]);
  const [products, setProducts] = useState<AdminProductRow[]>([]);

  const [fsTitle, setFsTitle] = useState('');
  const [fsStart, setFsStart] = useState(() => new Date().toISOString().slice(0, 16));
  const [fsEnd, setFsEnd] = useState(() => new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 16));
  const [fsItems, setFsItems] = useState<{ product_id: string; flash_price: string; stock_limit: string }[]>([]);
  const [fsProdSearch, setFsProdSearch] = useState('');
  const [addToSaleDraft, setAddToSaleDraft] = useState<Record<string, { product_id: string; flash_price: string; stock_limit: string }>>({});

  const [vForm, setVForm] = useState({
    code: '',
    type: 'percent',
    value: '10',
    max_discount: '',
    min_spend: '0',
    usage_limit: '50',
    per_user_limit: '1',
    expires_at: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10),
    scope: 'all' as 'all' | 'specific',
    applicable_product_ids: [] as string[],
  });
  const [prodSearch, setProdSearch] = useState('');

  const load = async () => {
    const [fRes, vRes, pRes] = await Promise.all([
      apiFetch<{ sales: typeof sales; items: FlashSaleItemRow[] }>('/admin/flash-sales', { isAdmin: true }),
      apiFetch<{ vouchers: typeof vouchers }>('/admin/vouchers', { isAdmin: true }),
      apiFetch<{ products: AdminProductRow[] }>('/admin/products', { isAdmin: true }),
    ]);
    setSales(fRes.sales || []);
    setSaleItems(fRes.items || []);
    setVouchers(vRes.vouchers || []);
    setProducts(pRes.products || []);
  };

  useEffect(() => {
    load();
  }, []);

  const addProductToNewFlashSale = (product?: AdminProductRow) => {
    if (products.length === 0) {
      showToast('No products found in catalog yet. Please list at least one product in Products & Inventory first.', 'error');
      return;
    }
    const target = product || products.find((p) => !fsItems.some((i) => i.product_id === p.id)) || products[0];
    const base = Number(target.discount_price || target.base_price || 0);
    const suggestedFlash = Math.max(1, Math.round(base * 0.85));
    setFsItems((prev) => [
      ...prev,
      { product_id: target.id, flash_price: String(suggestedFlash), stock_limit: '10' },
    ]);
  };

  const createFlashSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fsItems.length === 0) {
      showToast('Please add at least one listed product to the Flash Sale first.', 'error');
      return;
    }
    try {
      await apiFetch('/admin/flash-sales', {
        method: 'POST',
        isAdmin: true,
        body: JSON.stringify({
          title: fsTitle,
          start_time: new Date(fsStart).toISOString(),
          end_time: new Date(fsEnd).toISOString(),
          items: fsItems.map((i) => ({ product_id: i.product_id, flash_price: Number(i.flash_price), stock_limit: Number(i.stock_limit) })),
        }),
      });
      setFsTitle('');
      setFsItems([]);
      showToast('Flash Sale campaign launched!', 'success');
      load();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const addItemToExistingSale = async (saleId: string) => {
    if (products.length === 0) {
      showToast('No listed products available to add.', 'error');
      return;
    }
    const draft = addToSaleDraft[saleId] || {
      product_id: products[0].id,
      flash_price: String(Math.max(1, Math.round(Number(products[0].base_price) * 0.85))),
      stock_limit: '10',
    };
    try {
      await apiFetch(`/admin/flash-sales/${saleId}/items`, {
        method: 'POST',
        isAdmin: true,
        body: JSON.stringify({
          product_id: draft.product_id,
          flash_price: Number(draft.flash_price),
          stock_limit: Number(draft.stock_limit || 10),
        }),
      });
      showToast('Product added to Flash Sale!', 'success');
      load();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const createVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (vForm.scope === 'specific' && vForm.applicable_product_ids.length === 0) {
      showToast('Select at least one product for a product-specific coupon', 'error');
      return;
    }
    try {
      await apiFetch('/admin/vouchers', {
        method: 'POST',
        isAdmin: true,
        body: JSON.stringify({
          code: vForm.code,
          type: vForm.type,
          value: Number(vForm.value || 0),
          max_discount: vForm.max_discount ? Number(vForm.max_discount) : null,
          min_spend: Number(vForm.min_spend || 0),
          usage_limit: Number(vForm.usage_limit || 1),
          per_user_limit: Number(vForm.per_user_limit || 1),
          expires_at: new Date(`${vForm.expires_at}T23:59:59`).toISOString(),
          applicable_product_ids: vForm.scope === 'specific' ? vForm.applicable_product_ids : [],
        }),
      });
      setVForm({ ...vForm, code: '', applicable_product_ids: [] });
      showToast('Coupon created!', 'success');
      load();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const toggleProductScopeId = (pid: string) => {
    setVForm((prev) => ({
      ...prev,
      applicable_product_ids: prev.applicable_product_ids.includes(pid)
        ? prev.applicable_product_ids.filter((id) => id !== pid)
        : [...prev.applicable_product_ids, pid],
    }));
  };

  const filteredFlashProducts = products.filter(
    (p) => !fsProdSearch.trim() || p.title_en.toLowerCase().includes(fsProdSearch.trim().toLowerCase())
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
      {/* Flash Sales */}
      <div className="bg-white border border-[#e2e8f0] rounded-lg p-4 space-y-3 h-fit">
        <h3 className="text-sm font-bold text-[#0f172a]">Flash Sale Campaigns</h3>
        <form onSubmit={createFlashSale} className="space-y-2.5">
          <input
            type="text"
            required
            placeholder="Campaign Title (e.g. 11.11 Mega Deals)"
            value={fsTitle}
            onChange={(e) => setFsTitle(e.target.value)}
            className="w-full px-3 py-2 border rounded"
          />
          <div className="grid grid-cols-2 gap-2">
            <input type="datetime-local" value={fsStart} onChange={(e) => setFsStart(e.target.value)} className="px-2 py-1.5 border rounded" />
            <input type="datetime-local" value={fsEnd} onChange={(e) => setFsEnd(e.target.value)} className="px-2 py-1.5 border rounded" />
          </div>

          <div className="p-2.5 bg-[#f8fafc] border border-[#e2e8f0] rounded space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#0f172a]">
                Flash Sale Items ({fsItems.length})
              </span>
              <button
                type="button"
                onClick={() => addProductToNewFlashSale()}
                className="px-2.5 py-1 border border-[#cbd5e1] rounded bg-white hover:bg-[#f1f5f9] font-semibold"
              >
                + Add Product
              </button>
            </div>

            {products.length === 0 ? (
              <div className="p-2.5 bg-[#fef3c7] border border-[#fde68a] rounded text-[11px] text-[#92400e]">
                Your catalog currently has <strong>0 listed products</strong>. Please add at least one product in <strong>Products & Inventory</strong> first, then pick it here for the Flash Sale.
              </div>
            ) : (
              <div className="space-y-1.5">
                <input
                  type="text"
                  value={fsProdSearch}
                  onChange={(e) => setFsProdSearch(e.target.value)}
                  placeholder="Quick search listed products to add..."
                  className="w-full px-2.5 py-1.5 border rounded bg-white"
                />
                <div className="max-h-28 overflow-y-auto bg-white border rounded divide-y divide-[#f1f5f9]">
                  {filteredFlashProducts.map((p) => (
                    <div key={p.id} className="px-2.5 py-1.5 flex items-center justify-between gap-2 hover:bg-[#f8fafc]">
                      <div className="min-w-0">
                        <div className="truncate font-medium">{p.title_en}</div>
                        <div className="text-[10px] text-[#64748b]">
                          Regular: ৳{Number(p.base_price).toLocaleString()} · Stock: {p.stock_total} · {p.status}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => addProductToNewFlashSale(p)}
                        className="px-2 py-1 bg-[#0f172a] text-white text-[10px] font-bold rounded shrink-0"
                      >
                        + Pick
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {fsItems.map((it, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-1.5 items-center bg-white p-1.5 border rounded">
                <select
                  value={it.product_id}
                  onChange={(e) => {
                    const next = [...fsItems];
                    const chosen = products.find((p) => p.id === e.target.value);
                    next[idx].product_id = e.target.value;
                    if (chosen) {
                      next[idx].flash_price = String(Math.max(1, Math.round(Number(chosen.base_price) * 0.85)));
                    }
                    setFsItems(next);
                  }}
                  className="col-span-5 px-2 py-1.5 border rounded bg-white"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title_en}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="1"
                  placeholder="Flash ৳"
                  value={it.flash_price}
                  onChange={(e) => {
                    const next = [...fsItems];
                    next[idx].flash_price = e.target.value;
                    setFsItems(next);
                  }}
                  className="col-span-3 px-2 py-1.5 border rounded"
                />
                <input
                  type="number"
                  min="1"
                  placeholder="Cap"
                  value={it.stock_limit}
                  onChange={(e) => {
                    const next = [...fsItems];
                    next[idx].stock_limit = e.target.value;
                    setFsItems(next);
                  }}
                  className="col-span-3 px-2 py-1.5 border rounded"
                />
                <button
                  type="button"
                  onClick={() => setFsItems(fsItems.filter((_, i) => i !== idx))}
                  className="col-span-1 text-[#b91c1c] flex justify-center"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <button type="submit" className="w-full py-2 bg-[#f85606] text-white font-bold rounded">
            Launch Flash Sale
          </button>
        </form>

        <div className="divide-y divide-[#e2e8f0] pt-2">
          {sales.map((s) => {
            const attached = saleItems.filter((it) => it.flash_sale_id === s.id);
            const draft = addToSaleDraft[s.id] || {
              product_id: products[0]?.id || '',
              flash_price: products[0] ? String(Math.max(1, Math.round(Number(products[0].base_price) * 0.85))) : '',
              stock_limit: '10',
            };
            return (
              <div key={s.id} className="py-3 space-y-2">
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <div className="font-bold text-[#0f172a]">{s.title}</div>
                    <div className="text-[11px] text-[#64748b]">
                      {new Date(s.start_time).toLocaleString()} → {new Date(s.end_time).toLocaleString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await apiFetch(`/admin/flash-sales/${s.id}`, { method: 'DELETE', isAdmin: true });
                        showToast('Flash sale deleted', 'info');
                        load();
                      } catch (err) {
                        showToast((err as Error).message, 'error');
                      }
                    }}
                    className="text-[#b91c1c] font-semibold"
                  >
                    Delete
                  </button>
                </div>

                {/* Items already inside this campaign */}
                <div className="space-y-1 pl-2 border-l-2 border-[#f85606]">
                  {attached.length === 0 ? (
                    <div className="text-[11px] text-[#64748b]">No products attached yet.</div>
                  ) : (
                    attached.map((it) => (
                      <div key={it.id} className="flex items-center justify-between text-[11px] bg-[#f8fafc] px-2 py-1 rounded">
                        <span className="truncate font-medium">
                          {it.title_en} · <strong className="text-[#f85606]">৳{it.flash_price}</strong> (Cap: {it.stock_limit})
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await apiFetch(`/admin/flash-sales/${s.id}/items/${it.id}`, {
                                method: 'DELETE',
                                isAdmin: true,
                              });
                              load();
                            } catch (err) {
                              showToast((err as Error).message, 'error');
                            }
                          }}
                          className="text-[#b91c1c] ml-2"
                        >
                          Remove
                        </button>
                      </div>
                    ))
                  )}

                  {products.length > 0 && (
                    <div className="grid grid-cols-12 gap-1.5 pt-1">
                      <select
                        value={draft.product_id}
                        onChange={(e) => {
                          const p = products.find((pr) => pr.id === e.target.value);
                          setAddToSaleDraft({
                            ...addToSaleDraft,
                            [s.id]: {
                              ...draft,
                              product_id: e.target.value,
                              flash_price: p ? String(Math.max(1, Math.round(Number(p.base_price) * 0.85))) : draft.flash_price,
                            },
                          });
                        }}
                        className="col-span-5 px-2 py-1 border rounded bg-white text-[11px]"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.title_en}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="1"
                        placeholder="Flash ৳"
                        value={draft.flash_price}
                        onChange={(e) =>
                          setAddToSaleDraft({ ...addToSaleDraft, [s.id]: { ...draft, flash_price: e.target.value } })
                        }
                        className="col-span-3 px-2 py-1 border rounded text-[11px]"
                      />
                      <input
                        type="number"
                        min="1"
                        placeholder="Cap"
                        value={draft.stock_limit}
                        onChange={(e) =>
                          setAddToSaleDraft({ ...addToSaleDraft, [s.id]: { ...draft, stock_limit: e.target.value } })
                        }
                        className="col-span-2 px-2 py-1 border rounded text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => addItemToExistingSale(s.id)}
                        className="col-span-2 px-2 py-1 bg-[#0f172a] text-white font-bold rounded text-[10px]"
                      >
                        + Add
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Vouchers & Coupons */}
      <div className="bg-white border border-[#e2e8f0] rounded-lg p-4 space-y-3 h-fit">
        <h3 className="text-sm font-bold text-[#0f172a]">Discount Coupons & Vouchers</h3>
        <form onSubmit={createVoucher} className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Coupon Code</label>
              <input
                type="text"
                required
                placeholder="e.g. SAVE20"
                value={vForm.code}
                onChange={(e) => setVForm({ ...vForm, code: e.target.value.toUpperCase() })}
                className="w-full px-2.5 py-2 border rounded font-mono uppercase"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Discount Type</label>
              <select
                value={vForm.type}
                onChange={(e) => setVForm({ ...vForm, type: e.target.value })}
                className="w-full px-2.5 py-2 border rounded bg-white"
              >
                <option value="percent">Percentage (%)</option>
                <option value="fixed">Fixed Amount (৳)</option>
                <option value="free_shipping">Free Shipping</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                {vForm.type === 'percent' ? 'Discount (%)' : vForm.type === 'fixed' ? 'Discount (৳)' : 'Shipping Value (0)'}
              </label>
              <input
                type="number"
                min="0"
                disabled={vForm.type === 'free_shipping'}
                value={vForm.value}
                onChange={(e) => setVForm({ ...vForm, value: e.target.value })}
                className="w-full px-2.5 py-2 border rounded disabled:bg-[#f8fafc]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Max Discount Cap (৳)</label>
              <input
                type="number"
                min="0"
                placeholder="Optional cap"
                value={vForm.max_discount}
                onChange={(e) => setVForm({ ...vForm, max_discount: e.target.value })}
                className="w-full px-2.5 py-2 border rounded"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Min Spend (৳)</label>
              <input
                type="number"
                min="0"
                value={vForm.min_spend}
                onChange={(e) => setVForm({ ...vForm, min_spend: e.target.value })}
                className="w-full px-2.5 py-2 border rounded"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Total People / Uses Limit</label>
              <input
                type="number"
                min="1"
                required
                value={vForm.usage_limit}
                onChange={(e) => setVForm({ ...vForm, usage_limit: e.target.value })}
                className="w-full px-2.5 py-2 border rounded"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Uses Per Person</label>
              <input
                type="number"
                min="1"
                required
                value={vForm.per_user_limit}
                onChange={(e) => setVForm({ ...vForm, per_user_limit: e.target.value })}
                className="w-full px-2.5 py-2 border rounded"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Expiry Date</label>
              <input
                type="date"
                required
                value={vForm.expires_at}
                onChange={(e) => setVForm({ ...vForm, expires_at: e.target.value })}
                className="w-full px-2.5 py-2 border rounded"
              />
            </div>
          </div>

          {/* Applicable Products Scope Selector */}
          <div className="p-3 bg-[#f8fafc] border border-[#e2e8f0] rounded space-y-2">
            <div className="font-semibold text-[#0f172a]">Apply Coupon To:</div>
            <div className="flex gap-3">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="v_scope"
                  checked={vForm.scope === 'all'}
                  onChange={() => setVForm({ ...vForm, scope: 'all' })}
                />
                <span>All Products (Storewide)</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="v_scope"
                  checked={vForm.scope === 'specific'}
                  onChange={() => setVForm({ ...vForm, scope: 'specific' })}
                />
                <span>Specific Selected Products ({vForm.applicable_product_ids.length})</span>
              </label>
            </div>

            {vForm.scope === 'specific' && (
              <div className="space-y-2 pt-1">
                <input
                  type="text"
                  value={prodSearch}
                  onChange={(e) => setProdSearch(e.target.value)}
                  placeholder="Search product by name..."
                  className="w-full px-2.5 py-1.5 border rounded bg-white"
                />
                <div className="max-h-40 overflow-y-auto bg-white border rounded divide-y divide-[#f1f5f9]">
                  {products
                    .filter((p) => !prodSearch.trim() || p.title_en.toLowerCase().includes(prodSearch.trim().toLowerCase()))
                    .map((p) => (
                      <label key={p.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5 cursor-pointer hover:bg-[#f8fafc]">
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={vForm.applicable_product_ids.includes(p.id)}
                            onChange={() => toggleProductScopeId(p.id)}
                          />
                          <span className="truncate">{p.title_en}</span>
                        </span>
                        <span className="text-[11px] font-semibold text-[#64748b] shrink-0">
                          ৳{Number(p.discount_price || p.base_price).toLocaleString()}
                        </span>
                      </label>
                    ))}
                </div>
              </div>
            )}
          </div>

          <button type="submit" className="w-full py-2.5 bg-[#0f172a] hover:bg-[#1e293b] text-white font-bold rounded">
            + Create Coupon
          </button>
        </form>

        <div className="divide-y divide-[#f1f5f9] pt-2">
          {vouchers.map((v) => {
            const scopedIds = Array.isArray(v.applicable_product_ids) ? v.applicable_product_ids : [];
            const scopedNames = scopedIds
              .map((id) => products.find((p) => p.id === id)?.title_en)
              .filter(Boolean);
            return (
              <div key={v.id} className="py-2.5 flex justify-between items-start gap-2">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-bold text-[#f85606]">{v.code}</span>
                    <span>
                      · {v.type === 'percent' ? `${v.value}% OFF` : v.type === 'free_shipping' ? 'Free Shipping' : `৳${v.value} OFF`}
                    </span>
                    {v.max_discount && <span className="text-[10px] text-[#64748b]">(Max ৳{v.max_discount})</span>}
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        v.is_active !== false ? 'bg-[#dcfce7] text-[#15803d]' : 'bg-[#fee2e2] text-[#b91c1c]'
                      }`}
                    >
                      {v.is_active !== false ? 'Active' : 'Paused'}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#64748b]">
                    Min Spend: ৳{v.min_spend} · Used: {v.used_count}/{v.usage_limit} · Per User: {v.per_user_limit || 1}
                  </div>
                  <div className="text-[11px] text-[#003e52] font-medium truncate">
                    {scopedIds.length === 0
                      ? 'Applies to: All Products'
                      : `Product(s): ${scopedNames.length > 0 ? scopedNames.join(', ') : `${scopedIds.length} selected`}`}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await apiFetch(`/admin/vouchers/${v.id}`, {
                          method: 'PATCH',
                          isAdmin: true,
                          body: JSON.stringify({ is_active: v.is_active === false }),
                        });
                        load();
                      } catch (err) {
                        showToast((err as Error).message, 'error');
                      }
                    }}
                    className="px-2 py-1 border rounded text-[11px]"
                  >
                    {v.is_active !== false ? 'Pause' : 'Enable'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await apiFetch(`/admin/vouchers/${v.id}`, { method: 'DELETE', isAdmin: true });
                        showToast('Coupon deleted', 'info');
                        load();
                      } catch (err) {
                        showToast((err as Error).message, 'error');
                      }
                    }}
                    className="text-[#b91c1c]"
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
