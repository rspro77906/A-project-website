import React, { useEffect, useState } from 'react';
import { Filter, LayoutGrid, List, Star, X } from 'lucide-react';
import { ProductCard } from '../../components/shared/ProductCard.tsx';
import { SmartImage } from '../../components/shared/SmartImage.tsx';
import { useStore } from '../../context/StoreContext.tsx';
import { apiFetch } from '../../lib/apiClient.ts';
import type { ProductSummary } from '../../types/store.ts';

interface CategoryAttr {
  id: string;
  name_en: string;
  name_bn: string;
  options: string[];
}

export const CatalogPage: React.FC<{ categorySlug?: string }> = ({ categorySlug }) => {
  const { categories, brands, identity, lang, navigate, currentPath } = useStore();
  const params = new URLSearchParams(currentPath.split('?')[1] || '');

  const [q, setQ] = useState(params.get('q') || '');
  const [selectedCat, setSelectedCat] = useState(categorySlug || params.get('category') || '');
  const [selectedBrands, setSelectedBrands] = useState<string[]>(
    (params.get('brand') || '').split(',').filter(Boolean)
  );
  const [minPrice, setMinPrice] = useState(params.get('min_price') || '');
  const [maxPrice, setMaxPrice] = useState(params.get('max_price') || '');
  const [minRating, setMinRating] = useState(params.get('rating') || '');
  const [mallOnly, setMallOnly] = useState(params.get('mall') === 'true');
  const [choiceOnly, setChoiceOnly] = useState(params.get('choice') === 'true');
  const [freeDelivery, setFreeDelivery] = useState(params.get('free_delivery') === 'true');
  const [discountOnly, setDiscountOnly] = useState(params.get('discount') === 'true');
  const [flashSaleOnly, setFlashSaleOnly] = useState(params.get('flash_sale') === 'true');
  const [inStockOnly, setInStockOnly] = useState(params.get('in_stock') === 'true');
  const [codOnly, setCodOnly] = useState(params.get('cod') === 'true');
  const [shippedFrom, setShippedFrom] = useState(params.get('shipped_from') || '');
  const [sort, setSort] = useState(params.get('sort') || 'best_match');
  const [selectedAttrs, setSelectedAttrs] = useState<Record<string, string>>({});
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [page, setPage] = useState(1);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const [items, setItems] = useState<ProductSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [matchedCat, setMatchedCat] = useState<{ name_en: string; name_bn: string; seo_description_html?: string } | null>(null);
  const [catAttrs, setCatAttrs] = useState<CategoryAttr[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const p = new URLSearchParams(currentPath.split('?')[1] || '');
    setQ(p.get('q') || '');
    setSelectedCat(categorySlug || p.get('category') || '');
    setMallOnly(p.get('mall') === 'true');
    setFreeDelivery(p.get('free_delivery') === 'true');
    setChoiceOnly(p.get('choice') === 'true');
    setDiscountOnly(p.get('discount') === 'true');
    setFlashSaleOnly(p.get('flash_sale') === 'true');
    setInStockOnly(p.get('in_stock') === 'true');
    setCodOnly(p.get('cod') === 'true');
    setSort(p.get('sort') || 'best_match');
  }, [currentPath, categorySlug]);

  useEffect(() => {
    setLoading(true);
    const qs = new URLSearchParams();
    if (q) qs.set('q', q);
    if (selectedCat) qs.set('category', selectedCat);
    if (selectedBrands.length > 0) qs.set('brand', selectedBrands.join(','));
    if (minPrice) qs.set('min_price', minPrice);
    if (maxPrice) qs.set('max_price', maxPrice);
    if (minRating) qs.set('rating', minRating);
    if (mallOnly) qs.set('mall', 'true');
    if (choiceOnly) qs.set('choice', 'true');
    if (freeDelivery) qs.set('free_delivery', 'true');
    if (discountOnly) qs.set('discount', 'true');
    if (flashSaleOnly) qs.set('flash_sale', 'true');
    if (inStockOnly) qs.set('in_stock', 'true');
    if (codOnly) qs.set('cod', 'true');
    if (shippedFrom) qs.set('shipped_from', shippedFrom);
    if (Object.keys(selectedAttrs).length > 0) qs.set('attrs', JSON.stringify(selectedAttrs));
    qs.set('sort', sort);
    qs.set('page', String(page));
    qs.set('limit', '24');

    apiFetch<{
      total: number;
      items: ProductSummary[];
      category: { name_en: string; name_bn: string; seo_description_html?: string } | null;
      categoryAttributes: CategoryAttr[];
    }>(`/products?${qs.toString()}`)
      .then((res) => {
        setItems(res.items || []);
        setTotal(res.total || 0);
        setMatchedCat(res.category);
        setCatAttrs(res.categoryAttributes || []);
      })
      .finally(() => setLoading(false));
  }, [q, selectedCat, selectedBrands, minPrice, maxPrice, minRating, mallOnly, choiceOnly, freeDelivery, discountOnly, flashSaleOnly, inStockOnly, codOnly, shippedFrom, sort, page, selectedAttrs]);

  const clearAllFilters = () => {
    setSelectedCat('');
    setSelectedBrands([]);
    setMinPrice('');
    setMaxPrice('');
    setMinRating('');
    setMallOnly(false);
    setChoiceOnly(false);
    setFreeDelivery(false);
    setDiscountOnly(false);
    setFlashSaleOnly(false);
    setInStockOnly(false);
    setCodOnly(false);
    setShippedFrom('');
    setSelectedAttrs({});
    setPage(1);
  };

  const sidebarContent = (
    <div className="space-y-5 text-xs">
      <div>
        <h3 className="font-bold text-[#212121] mb-2">Categories</h3>
        <div className="space-y-1 max-h-52 overflow-y-auto">
          <button
            type="button"
            onClick={() => setSelectedCat('')}
            className={`block w-full text-left py-1 ${!selectedCat ? 'text-[var(--brand-primary)] font-semibold' : 'text-[#757575]'}`}
          >
            All Categories
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setSelectedCat(c.slug);
                setPage(1);
              }}
              className={`block w-full text-left py-1 truncate ${
                selectedCat === c.slug ? 'text-[var(--brand-primary)] font-semibold' : 'text-[#212121]'
              }`}
            >
              {lang === 'bn' && c.name_bn ? c.name_bn : c.name_en}
            </button>
          ))}
        </div>
      </div>

      {brands.length > 0 && (
        <div className="pt-3 border-t border-[#eff0f5]">
          <h3 className="font-bold text-[#212121] mb-2">Brand</h3>
          <div className="space-y-1.5 max-h-44 overflow-y-auto">
            {brands.map((b) => (
              <label key={b.id} className="flex items-center gap-2 cursor-pointer text-[#212121]">
                <input
                  type="checkbox"
                  checked={selectedBrands.includes(b.slug)}
                  onChange={() => {
                    setSelectedBrands((prev) =>
                      prev.includes(b.slug) ? prev.filter((s) => s !== b.slug) : [...prev, b.slug]
                    );
                    setPage(1);
                  }}
                />
                <span className="truncate">{b.name}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      <div className="pt-3 border-t border-[#eff0f5]">
        <h3 className="font-bold text-[#212121] mb-2">Service & Promotion</h3>
        <div className="space-y-1.5">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={freeDelivery} onChange={(e) => { setFreeDelivery(e.target.checked); setPage(1); }} />
            <span>Free Delivery</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={discountOnly} onChange={(e) => { setDiscountOnly(e.target.checked); setPage(1); }} />
            <span>On Discount / Sale</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={flashSaleOnly} onChange={(e) => { setFlashSaleOnly(e.target.checked); setPage(1); }} />
            <span>Flash Sale Deals</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={mallOnly} onChange={(e) => { setMallOnly(e.target.checked); setPage(1); }} />
            <span>Official Mall</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={choiceOnly} onChange={(e) => { setChoiceOnly(e.target.checked); setPage(1); }} />
            <span>Choice Picks</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={inStockOnly} onChange={(e) => { setInStockOnly(e.target.checked); setPage(1); }} />
            <span>In Stock Only</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={codOnly} onChange={(e) => { setCodOnly(e.target.checked); setPage(1); }} />
            <span>Cash on Delivery</span>
          </label>
        </div>
      </div>

      <div className="pt-3 border-t border-[#eff0f5]">
        <h3 className="font-bold text-[#212121] mb-2">Price ({identity.currency_symbol})</h3>
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            placeholder="Min"
            value={minPrice}
            onChange={(e) => setMinPrice(e.target.value)}
            className="w-full px-2 py-1.5 border border-[#eff0f5] rounded text-xs"
          />
          <span>-</span>
          <input
            type="number"
            placeholder="Max"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            className="w-full px-2 py-1.5 border border-[#eff0f5] rounded text-xs"
          />
        </div>
      </div>

      <div className="pt-3 border-t border-[#eff0f5]">
        <h3 className="font-bold text-[#212121] mb-2">Rating</h3>
        <div className="space-y-1">
          {[5, 4, 3, 2, 1].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setMinRating(minRating === String(r) ? '' : String(r))}
              className={`w-full flex items-center gap-1 py-1 px-1.5 rounded ${
                minRating === String(r) ? 'bg-[#fff7f2] text-[var(--brand-primary)] font-semibold' : ''
              }`}
            >
              {[1, 2, 3, 4, 5].map((s) => (
                <Star key={s} className={`w-3.5 h-3.5 ${s <= r ? 'fill-[#faca51] text-[#faca51]' : 'fill-[#dadada] text-[#dadada]'}`} />
              ))}
              <span className="ml-1">& Up</span>
            </button>
          ))}
        </div>
      </div>

      <div className="pt-3 border-t border-[#eff0f5]">
        <h3 className="font-bold text-[#212121] mb-2">Shipped From</h3>
        <select
          value={shippedFrom}
          onChange={(e) => setShippedFrom(e.target.value)}
          className="w-full px-2 py-1.5 border border-[#eff0f5] rounded bg-white text-xs"
        >
          <option value="">Anywhere</option>
          <option value="Dhaka">Dhaka</option>
          <option value="Chattogram">Chattogram</option>
          <option value="Overseas">Overseas</option>
        </select>
      </div>

      {catAttrs.map((attr) => (
        <div key={attr.id} className="pt-3 border-t border-[#eff0f5]">
          <h3 className="font-bold text-[#212121] mb-2">{attr.name_en}</h3>
          <div className="space-y-1">
            {(attr.options || []).map((opt) => (
              <label key={opt} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name={`attr_${attr.id}`}
                  checked={selectedAttrs[attr.name_en] === opt}
                  onChange={() => setSelectedAttrs({ ...selectedAttrs, [attr.name_en]: opt })}
                />
                <span>{opt}</span>
              </label>
            ))}
          </div>
        </div>
      ))}

      <button
        type="button"
        onClick={clearAllFilters}
        className="w-full py-2 border border-[#eff0f5] rounded text-xs font-semibold text-[#757575] hover:text-[#212121]"
      >
        Reset All Filters
      </button>
    </div>
  );

  return (
    <div className="max-w-[1188px] mx-auto px-3 py-4">
      {/* Breadcrumb */}
      <div className="text-xs text-[#757575] mb-3 flex items-center gap-1.5">
        <button type="button" onClick={() => navigate('/')} className="hover:text-[var(--brand-primary)]">
          Home
        </button>
        <span>›</span>
        <span className="text-[#212121] font-medium">
          {matchedCat ? (lang === 'bn' && matchedCat.name_bn ? matchedCat.name_bn : matchedCat.name_en) : q ? `Search: "${q}"` : 'All Products'}
        </span>
      </div>

      <div className="flex gap-4">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block w-[240px] shrink-0 bg-white border border-[#eff0f5] rounded-[var(--radius-card)] p-4 h-fit">
          {sidebarContent}
        </aside>

        {/* Results Column */}
        <div className="flex-1 min-w-0">
          <div className="bg-white border border-[#eff0f5] rounded-[var(--radius-card)] px-4 py-3 mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-[#757575] tabular-nums">
              <strong className="text-[#212121] text-sm">{total}</strong> items found
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMobileFilterOpen(true)}
                className="lg:hidden px-3 py-1.5 border border-[#eff0f5] rounded text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
              >
                <Filter className="w-3.5 h-3.5" />
                Filters
              </button>

              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                className="px-2.5 py-1.5 border border-[#eff0f5] rounded text-xs bg-white"
              >
                <option value="best_match">Sort: Best Match</option>
                <option value="top_sales">Sort: Top Sales</option>
                <option value="rating">Sort: Top Rated</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="newest">Sort: Newest</option>
              </select>

              <div className="hidden sm:flex border border-[#eff0f5] rounded overflow-hidden">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`p-1.5 ${viewMode === 'grid' ? 'bg-[#fff7f2] text-[var(--brand-primary)]' : 'text-[#757575]'}`}
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`p-1.5 ${viewMode === 'list' ? 'bg-[#fff7f2] text-[var(--brand-primary)]' : 'text-[#757575]'}`}
                >
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Quick Category & Deal Filter Strip */}
          <div className="mb-3 space-y-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {[
                {
                  key: 'free_delivery',
                  label: lang === 'bn' ? 'ফ্রি ডেলিভারি' : 'Free Delivery',
                  active: freeDelivery,
                  toggle: () => { setFreeDelivery(!freeDelivery); setPage(1); },
                },
                {
                  key: 'discount',
                  label: lang === 'bn' ? 'ডিসকাউন্ট / ছাড়' : 'Discount / Sale',
                  active: discountOnly,
                  toggle: () => { setDiscountOnly(!discountOnly); setPage(1); },
                },
                {
                  key: 'flash_sale',
                  label: lang === 'bn' ? 'ফ্ল্যাশ সেল' : 'Flash Sale',
                  active: flashSaleOnly,
                  toggle: () => { setFlashSaleOnly(!flashSaleOnly); setPage(1); },
                },
                {
                  key: 'mall',
                  label: lang === 'bn' ? 'অফিশিয়াল মল' : 'Official Mall',
                  active: mallOnly,
                  toggle: () => { setMallOnly(!mallOnly); setPage(1); },
                },
                {
                  key: 'in_stock',
                  label: lang === 'bn' ? 'স্টকে আছে' : 'In Stock',
                  active: inStockOnly,
                  toggle: () => { setInStockOnly(!inStockOnly); setPage(1); },
                },
                {
                  key: 'cod',
                  label: 'COD',
                  active: codOnly,
                  toggle: () => { setCodOnly(!codOnly); setPage(1); },
                },
              ].map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={chip.toggle}
                  className={`px-3 py-1.5 rounded text-xs font-semibold whitespace-nowrap shrink-0 border transition ${
                    chip.active
                      ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                      : 'bg-white text-[#212121] border-[#eff0f5] hover:border-[var(--brand-primary)]'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
              {(freeDelivery || discountOnly || flashSaleOnly || mallOnly || inStockOnly || codOnly || selectedCat || minPrice || maxPrice || minRating) && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="px-2.5 py-1.5 rounded text-xs font-semibold text-[#d0011b] bg-[#fff1f2] border border-[#fecaca] whitespace-nowrap shrink-0"
                >
                  Reset
                </button>
              )}
            </div>

            {categories.filter((c) => !c.parent_id).length > 0 && (
              <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => { setSelectedCat(''); setPage(1); }}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 border ${
                    !selectedCat ? 'bg-[#0f172a] text-white border-[#0f172a]' : 'bg-white text-[#616161] border-[#eff0f5]'
                  }`}
                >
                  All Categories
                </button>
                {categories
                  .filter((c) => !c.parent_id)
                  .map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => { setSelectedCat(c.slug); setPage(1); }}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 border ${
                        selectedCat === c.slug
                          ? 'bg-[#0f172a] text-white border-[#0f172a]'
                          : 'bg-white text-[#616161] border-[#eff0f5]'
                      }`}
                    >
                      {lang === 'bn' && c.name_bn ? c.name_bn : c.name_en}
                    </button>
                  ))}
              </div>
            )}
          </div>

          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <div key={n} className="bg-white h-72 rounded animate-pulse border border-[#eff0f5]" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="bg-white border border-[#eff0f5] rounded p-10 text-center">
              <p className="text-sm font-semibold text-[#212121]">No matching products found.</p>
              <button
                type="button"
                onClick={clearAllFilters}
                className="mt-3 px-4 py-2 bg-[var(--brand-primary)] text-white text-xs font-semibold rounded"
              >
                Clear Filters
              </button>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
              {items.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          ) : (
            <div className="space-y-2.5">
              {items.map((p) => (
                <div
                  key={p.id}
                  onClick={() => navigate(`/products/${p.slug}`)}
                  className="bg-white border border-[#eff0f5] rounded p-3 flex gap-4 cursor-pointer hover:shadow-md"
                >
                  <div className="w-28 h-28 shrink-0 bg-[#f5f5f5] rounded overflow-hidden">
                    <SmartImage primaryUrl={p.primary_image} backupUrl={p.backup_image} alt={p.title_en} />
                  </div>
                  <div className="flex-1 flex flex-col justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-[#212121]">{p.title_en}</h3>
                      <div className="text-xs text-[#757575] mt-1">
                        {p.brand_name && `${p.brand_name} · `}
                        {p.sold_count} sold · Ships from {p.shipped_from}
                      </div>
                    </div>
                    <div className="text-lg font-bold text-[var(--brand-primary)] tabular-nums">
                      {identity.currency_symbol}
                      {Number(p.discount_price || p.base_price).toLocaleString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Pagination */}
          {total > 24 && (
            <div className="mt-6 flex justify-center gap-2">
              <button
                type="button"
                disabled={page === 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 bg-white border border-[#eff0f5] rounded text-xs disabled:opacity-40"
              >
                Previous
              </button>
              <span className="px-3 py-1.5 text-xs font-semibold">Page {page}</span>
              <button
                type="button"
                disabled={page * 24 >= total}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 bg-white border border-[#eff0f5] rounded text-xs disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}

          {/* Category SEO Guide */}
          {matchedCat?.seo_description_html && (
            <div
              className="mt-8 bg-white border border-[#eff0f5] rounded p-5 prose prose-sm max-w-none text-xs text-[#757575]"
              dangerouslySetInnerHTML={{ __html: matchedCat.seo_description_html }}
            />
          )}
        </div>
      </div>

      {/* Mobile Filter Drawer */}
      {mobileFilterOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 lg:hidden flex justify-end">
          <div className="w-72 bg-white h-full overflow-y-auto p-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#eff0f5] mb-3">
              <span className="font-bold text-sm">Filter Products</span>
              <button type="button" onClick={() => setMobileFilterOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            {sidebarContent}
          </div>
        </div>
      )}
    </div>
  );
};
