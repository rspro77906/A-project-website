import React, { useEffect, useState } from 'react';
import {
  Banknote,
  Gift,
  Heart,
  MapPin,
  MessageSquare,
  Minus,
  Plus,
  RotateCcw,
  Share2,
  ShieldCheck,
  ShoppingCart,
  Star,
  Store,
  Truck,
  X,
} from 'lucide-react';
import { LocationSelector, getDeliveryEstimate } from '../../components/shared/LocationSelector.tsx';
import { ProductCard } from '../../components/shared/ProductCard.tsx';
import { SmartImage } from '../../components/shared/SmartImage.tsx';
import { useStore } from '../../context/StoreContext.tsx';
import { apiFetch } from '../../lib/apiClient.ts';
import type { DeliveryZone, ProductSummary } from '../../types/store.ts';

interface ProductDetailData {
  product: {
    id: string;
    title_en: string;
    title_bn: string;
    slug: string;
    short_highlights: string;
    description_html: string;
    specifications: { label?: string; key?: string; value: string }[];
    base_price: string;
    discount_price: string | null;
    discount_pct: number;
    stock_total: number;
    sold_count: number;
    rating_avg: string;
    rating_count: number;
    warranty_type: string;
    warranty_period: string;
    is_returnable?: boolean;
    return_days: number;
    return_shipping_payer?: 'merchant' | 'customer';
    return_instructions?: string | null;
    is_cod_available: boolean;
    is_free_delivery: boolean;
    is_mall: boolean;
    category_name_en?: string;
    category_slug?: string;
    brand_name?: string;
    brand_slug?: string;
  };
  images: { id: string; primary_url: string; backup_url: string | null }[];
  variants: {
    id: string;
    sku: string;
    variant_name: string;
    price: string;
    discount_price: string | null;
    stock: number;
    image_url: string | null;
  }[];
  flashDeal: { flash_price: string; stock_limit: number; sold_count: number; end_time: string } | null;
  vouchers: {
    id: string;
    code: string;
    type: string;
    value: string;
    min_spend: string;
    max_discount?: string | null;
    usage_limit?: number;
    used_count?: number;
    per_user_limit?: number;
    applicable_product_ids?: string[];
    free_gift_product_id?: string | null;
    required_product_id?: string | null;
    gift_product_title?: string | null;
  }[];
  reviews: {
    id: string;
    rating: number;
    comment: string;
    images: string[];
    admin_reply: string | null;
    user_name: string;
    created_at: string;
  }[];
  questions: {
    id: string;
    question: string;
    answer: string | null;
    user_name: string;
    created_at: string;
  }[];
  related: ProductSummary[];
}

export const ProductDetailPage: React.FC<{ slug: string }> = ({ slug }) => {
  const {
    identity,
    lang,
    t,
    user,
    navigate,
    addToCart,
    wishlistIds,
    toggleWishlist,
    openAuthModal,
    openChatWithProduct,
    recordViewed,
    selectedZone,
    setSelectedZone,
    showToast,
  } = useStore();

  const [data, setData] = useState<ProductDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [shareOpen, setShareOpen] = useState(false);
  const [zonesModalOpen, setZonesModalOpen] = useState(false);
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [locDraft, setLocDraft] = useState({
    division: selectedZone?.division || 'Dhaka',
    district: selectedZone?.district || 'Dhaka',
    area: selectedZone?.area || 'Gulshan',
  });
  const [photoReviewsOnly, setPhotoReviewsOnly] = useState(false);

  // Review & Question forms
  const [revRating, setRevRating] = useState(5);
  const [revComment, setRevComment] = useState('');
  const [revFiles, setRevFiles] = useState<FileList | null>(null);
  const [qaText, setQaText] = useState('');

  // Coupon preview on PDP
  const [couponInput, setCouponInput] = useState('');
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountAmount: number;
    freeShipping: boolean;
    finalUnitPrice: number;
    finalTotal: number;
    isFreeGift?: boolean;
    freeGiftProduct?: { id: string; title_en: string; slug: string; primary_image?: string | null } | null;
  } | null>(null);

  const loadProduct = () => {
    setLoading(true);
    apiFetch<ProductDetailData>(`/products/${slug}`)
      .then((res) => {
        setData(res);
        setSelectedVariantId(res.variants[0]?.id || null);
        recordViewed({
          id: res.product.id,
          title_en: res.product.title_en,
          title_bn: res.product.title_bn,
          slug: res.product.slug,
          base_price: res.product.base_price,
          discount_price: res.product.discount_price,
          discount_pct: res.product.discount_pct,
          stock_total: res.product.stock_total,
          sold_count: res.product.sold_count,
          rating_avg: res.product.rating_avg,
          rating_count: res.product.rating_count,
          is_mall: res.product.is_mall,
          is_choice: false,
          is_free_delivery: res.product.is_free_delivery,
          is_cod_available: res.product.is_cod_available,
          shipped_from: 'Dhaka',
          primary_image: res.images[0]?.primary_url || null,
          backup_image: res.images[0]?.backup_url || null,
        });
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadProduct();
    apiFetch<{ zones: DeliveryZone[] }>('/delivery-zones')
      .then((r) => {
        setZones(r.zones || []);
        if (!selectedZone && r.zones.length > 0) {
          setSelectedZone(r.zones[0]);
        }
      })
      .catch(() => {});
  }, [slug]);

  useEffect(() => {
    const qVoucher =
      new URLSearchParams(window.location.search).get('voucher') || sessionStorage.getItem('pending_voucher') || '';
    if (data && qVoucher && !appliedCoupon) {
      previewCouponCode(qVoucher, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.product?.id]);

  if (loading) {
    return (
      <div className="max-w-[1188px] mx-auto px-3 py-8">
        <div className="h-96 bg-white rounded animate-pulse" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="max-w-[1188px] mx-auto px-3 py-16 text-center bg-white mt-4 rounded">
        <h2 className="text-lg font-bold">Product Not Found</h2>
        <button
          type="button"
          onClick={() => navigate('/catalog')}
          className="mt-4 px-5 py-2 bg-[var(--brand-primary)] text-white text-xs font-semibold rounded"
        >
          Browse Catalog
        </button>
      </div>
    );
  }

  const { product, images, variants, flashDeal, vouchers, reviews, questions, related } = data;
  const activeVariant = variants.find((v) => v.id === selectedVariantId) || null;
  const basePrice = Number(activeVariant?.price ?? product.base_price);
  const rawDisc = flashDeal?.flash_price ?? activeVariant?.discount_price ?? product.discount_price;
  const activePrice = rawDisc && Number(rawDisc) < basePrice ? Number(rawDisc) : basePrice;
  const availableStock = activeVariant ? activeVariant.stock : product.stock_total;
  const isWished = wishlistIds.includes(product.id);
  const title = lang === 'bn' && product.title_bn ? product.title_bn : product.title_en;

  const summaryObj: ProductSummary = {
    id: product.id,
    title_en: product.title_en,
    title_bn: product.title_bn,
    slug: product.slug,
    base_price: basePrice,
    discount_price: activePrice < basePrice ? activePrice : null,
    discount_pct: product.discount_pct,
    stock_total: availableStock,
    sold_count: product.sold_count,
    rating_avg: product.rating_avg,
    rating_count: product.rating_count,
    is_mall: product.is_mall,
    is_choice: false,
    is_free_delivery: product.is_free_delivery,
    is_cod_available: product.is_cod_available,
    shipped_from: 'Dhaka',
    primary_image: images[0]?.primary_url || null,
    backup_image: images[0]?.backup_url || null,
  };

  const previewCouponCode = async (rawCode: string, copyToClipboard = false) => {
    const code = rawCode.trim().toUpperCase();
    if (!code) return;

    if (!user) {
      sessionStorage.setItem('pending_voucher', code);
      showToast(
        lang === 'bn'
          ? 'কুপন ডিসকাউন্ট পেতে আগে লগইন বা সাইন আপ করুন (প্রতি অ্যাকাউন্টে নির্ধারিত সীমা প্রযোজ্য)।'
          : 'Please sign in or create an account to claim and verify this coupon.',
        'info'
      );
      openAuthModal('register', { type: 'checkout' });
      return;
    }

    setCouponLoading(true);
    setCouponError('');
    try {
      const res = await apiFetch<{
        voucher: { code: string };
        discountAmount: number;
        freeShipping: boolean;
        finalUnitPrice: number;
        finalTotal: number;
        isFreeGift?: boolean;
        freeGiftProduct?: { id: string; title_en: string; slug: string; primary_image?: string | null } | null;
      }>('/vouchers/preview', {
        method: 'POST',
        body: JSON.stringify({
          code,
          productId: product.id,
          price: activePrice,
          quantity: qty,
        }),
      });
      setAppliedCoupon({
        code: res.voucher.code,
        discountAmount: res.discountAmount,
        freeShipping: res.freeShipping,
        finalUnitPrice: res.finalUnitPrice,
        finalTotal: res.finalTotal,
        isFreeGift: res.isFreeGift,
        freeGiftProduct: res.freeGiftProduct || null,
      });
      setCouponInput(res.voucher.code);
      sessionStorage.setItem('pending_voucher', res.voucher.code);
      if (copyToClipboard) {
        navigator.clipboard?.writeText(res.voucher.code).catch(() => {});
      }
      showToast(`Coupon ${res.voucher.code} applied!`, 'success');
    } catch (err) {
      setAppliedCoupon(null);
      setCouponError((err as Error).message);
      showToast((err as Error).message, 'error');
    } finally {
      setCouponLoading(false);
    }
  };

  const handleBuyNow = async () => {
    if (availableStock <= 0) return;
    if (appliedCoupon?.code) {
      sessionStorage.setItem('pending_voucher', appliedCoupon.code);
    }
    if (!user) {
      openAuthModal('register', {
        type: 'buy_now',
        payload: { productId: product.id, variantId: activeVariant?.id || null, quantity: qty },
      });
      return;
    }
    await addToCart(summaryObj, activeVariant?.id || null, qty);
    navigate(appliedCoupon?.code ? `/checkout?voucher=${encodeURIComponent(appliedCoupon.code)}` : '/checkout');
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return openAuthModal('login');
    const form = new FormData();
    form.append('rating', String(revRating));
    form.append('comment', revComment);
    if (revFiles) {
      Array.from(revFiles).forEach((f) => form.append('images', f));
    }
    try {
      await apiFetch(`/products/${product.id}/reviews`, { method: 'POST', body: form });
      setRevComment('');
      setRevFiles(null);
      showToast('Review submitted!', 'success');
      loadProduct();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const submitQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return openAuthModal('login');
    if (!qaText.trim()) return;
    await apiFetch(`/products/${product.id}/questions`, {
      method: 'POST',
      body: JSON.stringify({ question: qaText }),
    });
    setQaText('');
    showToast('Question posted!', 'success');
    loadProduct();
  };

  const shownReviews = photoReviewsOnly ? reviews.filter((r) => (r.images || []).length > 0) : reviews;
  const activeImg = images[activeImgIdx];

  return (
    <div className="max-w-[1188px] mx-auto px-3 py-4 pb-24 sm:pb-6 space-y-4">
      {/* Breadcrumb */}
      <div className="text-xs text-[#757575] flex items-center gap-1.5 flex-wrap">
        <button type="button" onClick={() => navigate('/')} className="hover:text-[var(--brand-primary)]">
          Home
        </button>
        {product.category_slug && (
          <>
            <span>›</span>
            <button
              type="button"
              onClick={() => navigate(`/category/${product.category_slug}`)}
              className="hover:text-[var(--brand-primary)]"
            >
              {product.category_name_en}
            </button>
          </>
        )}
        <span>›</span>
        <span className="text-[#212121] truncate max-w-xs">{title}</span>
      </div>

      {/* Main 3-Column PDP Block */}
      <div className="bg-white border border-[#eff0f5] rounded-[var(--radius-card)] p-4 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Gallery */}
        <div className="lg:col-span-4">
          <div
            onClick={() => setLightboxOpen(true)}
            className="aspect-square w-full bg-[#fafafa] border border-[#eff0f5] rounded overflow-hidden cursor-zoom-in"
          >
            <SmartImage
              primaryUrl={activeVariant?.image_url || activeImg?.primary_url}
              backupUrl={activeImg?.backup_url}
              alt={title}
              className="w-full h-full object-contain"
            />
          </div>
          {images.length > 1 && (
            <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1">
              {images.map((im, idx) => (
                <button
                  key={im.id}
                  type="button"
                  onClick={() => setActiveImgIdx(idx)}
                  className={`w-14 h-14 shrink-0 rounded border overflow-hidden ${
                    idx === activeImgIdx ? 'border-[var(--brand-primary)] ring-1 ring-[var(--brand-primary)]' : 'border-[#eff0f5]'
                  }`}
                >
                  <SmartImage primaryUrl={im.primary_url} backupUrl={im.backup_url} alt={title} />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Middle Info & Purchase */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div>
                {product.is_mall && (
                  <span className="inline-block mb-1.5 px-2 py-0.5 bg-[#d0011b] text-white text-[10px] font-bold uppercase rounded-[2px]">
                    Official Mall
                  </span>
                )}
                <h1 className="text-lg sm:text-xl font-bold text-[#212121] leading-snug">{title}</h1>
              </div>

              <div className="flex items-center gap-2 shrink-0 relative">
                <button
                  type="button"
                  onClick={() => setShareOpen(!shareOpen)}
                  className="p-2 rounded-full hover:bg-[#f5f5f5] text-[#757575]"
                  aria-label="Share"
                >
                  <Share2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => toggleWishlist(product.id)}
                  className="p-2 rounded-full hover:bg-[#f5f5f5]"
                  aria-label="Wishlist"
                >
                  <Heart className={`w-5 h-5 ${isWished ? 'fill-[#ff330c] text-[#ff330c]' : 'text-[#757575]'}`} />
                </button>

                {shareOpen && (
                  <div className="absolute right-0 top-10 bg-white border border-[#eff0f5] rounded shadow-lg p-2 z-30 w-44 text-xs space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(window.location.href);
                        setShareOpen(false);
                        showToast('Product link copied!', 'success');
                      }}
                      className="w-full text-left px-2 py-1.5 hover:bg-[#f5f5f5] rounded"
                    >
                      Copy Link
                    </button>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(window.location.href)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="block px-2 py-1.5 hover:bg-[#f5f5f5] rounded"
                    >
                      Share on WhatsApp
                    </a>
                    <a
                      href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(window.location.href)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="block px-2 py-1.5 hover:bg-[#f5f5f5] rounded"
                    >
                      Share on Facebook
                    </a>
                  </div>
                )}
              </div>
            </div>

            {/* Ratings & Brand */}
            <div className="mt-2 flex items-center gap-2 text-xs text-[#757575] flex-wrap">
              <div className="flex items-center gap-0.5">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    className={`w-3.5 h-3.5 ${
                      s <= Math.round(Number(product.rating_avg || 0))
                        ? 'fill-[#faca51] text-[#faca51]'
                        : 'fill-[#dadada] text-[#dadada]'
                    }`}
                  />
                ))}
              </div>
              <span className="text-[var(--brand-secondary)]">{product.rating_count} Ratings</span>
              <span>|</span>
              <span>{questions.length} Answered Questions</span>
              {product.brand_name && (
                <>
                  <span>|</span>
                  <button
                    type="button"
                    onClick={() => navigate(`/catalog?brand=${product.brand_slug}`)}
                    className="text-[var(--brand-secondary)] hover:underline"
                  >
                    Brand: {product.brand_name}
                  </button>
                </>
              )}
            </div>

            {/* Coupons & Promo Code Preview */}
            <div className="mt-3 p-2.5 bg-[#fffaf7] border border-[#ffeae0] rounded space-y-2">
              {vouchers.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {vouchers.map((v) => {
                    const isProdSpecific = Array.isArray(v.applicable_product_ids) && v.applicable_product_ids.length > 0;
                    const active = appliedCoupon?.code === v.code;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => previewCouponCode(v.code, true)}
                        className={`px-2 py-1 text-[11px] font-semibold rounded border border-dashed transition ${
                          active
                            ? 'bg-[#f85606] text-white border-[#f85606]'
                            : 'bg-[#ffeae0] text-[#f85606] border-[#f85606] hover:bg-[#ffd8c7]'
                        }`}
                      >
                        {isProdSpecific ? 'Product Deal · ' : ''}
                        {v.code} (
                        {v.type === 'free_gift'
                          ? 'FREE GIFT'
                          : v.type === 'percent'
                          ? `${v.value}% OFF`
                          : v.type === 'free_shipping'
                          ? 'FREE SHIP'
                          : `${identity.currency_symbol}${v.value} OFF`}
                        )
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  placeholder={lang === 'bn' ? 'কুপন কোড লিখুন (যদি থাকে)' : 'Enter coupon code to apply'}
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white border border-[#eff0f5] rounded font-mono uppercase"
                />
                <button
                  type="button"
                  disabled={couponLoading || !couponInput.trim()}
                  onClick={() => previewCouponCode(couponInput, true)}
                  className="px-3 py-1.5 bg-[var(--brand-secondary)] hover:bg-[var(--brand-secondary-hover)] text-white text-xs font-bold rounded disabled:opacity-50 whitespace-nowrap"
                >
                  {couponLoading ? '...' : t('apply')}
                </button>
                {appliedCoupon && (
                  <button
                    type="button"
                    onClick={() => {
                      setAppliedCoupon(null);
                      setCouponInput('');
                      setCouponError('');
                      sessionStorage.removeItem('pending_voucher');
                    }}
                    className="px-2 py-1.5 border border-[#eff0f5] bg-white rounded text-xs text-[#757575]"
                    title="Remove coupon"
                  >
                    ×
                  </button>
                )}
              </div>
              {couponError && <div className="text-[11px] text-[#b91c1c] font-medium">{couponError}</div>}
              {appliedCoupon && (
                <div className="text-[11px] text-[#00a650] font-semibold">
                  {appliedCoupon.isFreeGift ? (
                    <div className="mt-1 p-2 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-2">
                      <Gift className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        Coupon <strong>{appliedCoupon.code}</strong> active! Free Gift:{' '}
                        <strong>{appliedCoupon.freeGiftProduct?.title_en || 'Bonus Product'} (৳0)</strong> will be included automatically at checkout.
                      </span>
                    </div>
                  ) : (
                    <span>
                      Coupon {appliedCoupon.code} applied!{' '}
                      {appliedCoupon.freeShipping
                        ? 'Free Delivery unlocked at checkout.'
                        : `Save ${identity.currency_symbol}${appliedCoupon.discountAmount.toLocaleString()} (Net ${identity.currency_symbol}${appliedCoupon.finalTotal.toLocaleString()} for ${qty} item${qty > 1 ? 's' : ''})`}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Price Block */}
            <div className="mt-4 py-3 border-y border-[#eff0f5]">
              <div className="flex flex-wrap items-baseline gap-3">
                <div className="text-2xl sm:text-3xl font-extrabold text-[var(--brand-primary)] tabular-nums">
                  {identity.currency_symbol}
                  {(appliedCoupon && !appliedCoupon.freeShipping ? appliedCoupon.finalUnitPrice : activePrice).toLocaleString()}
                </div>
                {appliedCoupon && !appliedCoupon.freeShipping && appliedCoupon.discountAmount > 0 && (
                  <span className="px-2 py-0.5 bg-[#dcfce7] text-[#15803d] text-[11px] font-bold rounded">
                    With Coupon {appliedCoupon.code}
                  </span>
                )}
              </div>
              {(activePrice < basePrice || (appliedCoupon && appliedCoupon.discountAmount > 0)) && (
                <div className="flex items-center gap-2 mt-1 text-xs tabular-nums">
                  <span className="text-[#9e9e9e] line-through">
                    {identity.currency_symbol}
                    {(appliedCoupon && appliedCoupon.discountAmount > 0 ? activePrice : basePrice).toLocaleString()}
                  </span>
                  {activePrice < basePrice && (
                    <span className="px-1.5 py-0.5 bg-[#ffeae0] text-[#f85606] font-bold rounded-[2px]">
                      -{Math.round(((basePrice - activePrice) / basePrice) * 100)}%
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Variants */}
            {variants.length > 0 && (
              <div className="mt-4">
                <div className="text-xs font-semibold text-[#757575] mb-2">
                  Variant: <span className="text-[#212121]">{activeVariant?.variant_name}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {variants.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      disabled={v.stock <= 0}
                      onClick={() => setSelectedVariantId(v.id)}
                      className={`px-3 py-1.5 text-xs rounded border transition ${
                        selectedVariantId === v.id
                          ? 'border-[var(--brand-primary)] bg-[#fff7f2] text-[var(--brand-primary)] font-semibold'
                          : 'border-[#eff0f5] text-[#212121] hover:border-[#9e9e9e]'
                      } disabled:opacity-40`}
                    >
                      {v.variant_name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Quantity */}
            <div className="mt-4 flex items-center gap-4">
              <span className="text-xs font-semibold text-[#757575]">Quantity</span>
              <div className="flex items-center border border-[#eff0f5] rounded">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="p-2 hover:bg-[#f5f5f5]"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="px-4 text-sm font-semibold tabular-nums">{qty}</span>
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.min(Math.max(1, availableStock), q + 1))}
                  className="p-2 hover:bg-[#f5f5f5]"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              <span className={`text-xs font-medium ${availableStock > 0 ? 'text-[#00a650]' : 'text-[#d0011b]'}`}>
                {availableStock > 0 ? `${availableStock} ${t('inStock')}` : t('outOfStock')}
              </span>
            </div>
          </div>

          {/* Desktop Action Buttons */}
          <div className="hidden sm:grid grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              disabled={availableStock <= 0}
              onClick={handleBuyNow}
              className="py-3 bg-[var(--brand-secondary)] hover:bg-[var(--brand-secondary-hover)] text-white text-sm font-bold rounded-[var(--radius-btn)] disabled:opacity-50"
            >
              {t('buyNow')}
            </button>
            <button
              type="button"
              disabled={availableStock <= 0}
              onClick={() => addToCart(summaryObj, activeVariant?.id || null, qty)}
              className="py-3 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-sm font-bold rounded-[var(--radius-btn)] flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <ShoppingCart className="w-4 h-4" />
              {t('addToCart')}
            </button>
          </div>
        </div>

        {/* Right Sidebar: Delivery, Warranty & Official Store */}
        <div className="lg:col-span-3 space-y-3 bg-[#fafafa] border border-[#eff0f5] rounded p-3.5 text-xs">
          <div>
            <div className="text-[11px] font-bold text-[#757575] uppercase mb-2">{t('deliveryOptions')}</div>
            <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#eff0f5]">
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-[#757575] shrink-0 mt-0.5" />
                <div>
                  <div className="font-medium text-[#212121]">
                    {selectedZone ? `${selectedZone.area}, ${selectedZone.district}` : 'Gulshan, Dhaka - North'}
                  </div>
                  <div className="text-[11px] text-[#757575]">
                    {selectedZone ? `Est. ${selectedZone.estimated_days}` : '1-2 Days'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (selectedZone) {
                    setLocDraft({
                      division: selectedZone.division,
                      district: selectedZone.district,
                      area: selectedZone.area,
                    });
                  }
                  setZonesModalOpen(true);
                }}
                className="text-[11px] font-bold text-[var(--brand-secondary)] shrink-0"
              >
                CHANGE
              </button>
            </div>

            <div className="py-2.5 border-b border-[#eff0f5] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#00a650]" />
                <span>Standard Delivery</span>
              </div>
              <span className="font-bold text-[#212121] tabular-nums">
                {product.is_free_delivery ? 'FREE' : `${identity.currency_symbol}${selectedZone ? selectedZone.base_fee : 60}`}
              </span>
            </div>

            {product.is_cod_available && (
              <div className="pt-2.5 flex items-center gap-2 text-[#00a650] font-medium">
                <Banknote className="w-4 h-4" />
                <span>{t('codAvailable')}</span>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[#eff0f5] space-y-2">
            <div className="text-[11px] font-bold text-[#757575] uppercase">{t('returnWarranty')}</div>
            {product.is_returnable === false ? (
              <div className="flex items-start gap-2 text-[#64748b]">
                <RotateCcw className="w-4 h-4 text-[#94a3b8] shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-[#475569]">রিটার্ন প্রযোজ্য নয় (Non-Returnable)</div>
                  <div className="text-[11px]">এই পণ্যটি ডেলিভারির পর রিটার্ন করা যাবে না।</div>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-start gap-2 text-[#212121]">
                  <RotateCcw className="w-4 h-4 text-[#00a650] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-[#00a650]">
                      ✓ {product.return_days || 7} দিনের সহজ রিটার্ন ({product.return_days || 7} Days Return)
                    </div>
                    <div className="text-[11px] text-[#64748b] mt-0.5">
                      রিটার্ন কুরিয়ার খরচ:{' '}
                      <strong>
                        {product.return_shipping_payer === 'merchant'
                          ? 'শপ / কোম্পানি বহন করবে'
                          : 'কাস্টমার বহন করবে'}
                      </strong>
                    </div>
                    {product.return_instructions && (
                      <div className="text-[11px] text-[#475569] mt-0.5 line-clamp-2">
                        রিটার্ন ঠিকানা: {product.return_instructions}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate('/returns')}
                      className="mt-1 text-[11px] font-bold text-[var(--brand-secondary)] hover:underline"
                    >
                      রিটার্ন পোর্টাল / আবেদন করুন →
                    </button>
                  </div>
                </div>
              </div>
            )}
            <div className="flex items-center gap-2 text-[#212121]">
              <ShieldCheck className="w-4 h-4 text-[#757575]" />
              <span>
                {product.warranty_type === 'none'
                  ? 'No Warranty'
                  : `${product.warranty_type.toUpperCase()} Warranty ${product.warranty_period ? `(${product.warranty_period})` : ''}`}
              </span>
            </div>
          </div>

          <div className="pt-3 border-t border-[#eff0f5]">
            <div className="text-[11px] font-bold text-[#757575] uppercase mb-1.5">{t('soldBy')}</div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-bold text-[#212121]">
                <Store className="w-4 h-4 text-[var(--brand-primary)]" />
                <span>{identity.site_name} {t('officialStore')}</span>
              </div>
              <button
                type="button"
                onClick={() => openChatWithProduct(summaryObj)}
                className="flex items-center gap-1 text-[var(--brand-secondary)] font-bold hover:underline"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                {t('chatNow')}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Sticky Bottom Buy Bar */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-[#eff0f5] px-3 py-2 flex items-center gap-2 shadow-lg">
        <button
          type="button"
          onClick={() => openChatWithProduct(summaryObj)}
          className="px-3 py-2 border border-[#eff0f5] rounded text-xs font-semibold text-[#212121] flex flex-col items-center"
        >
          <MessageSquare className="w-4 h-4 text-[var(--brand-secondary)]" />
        </button>
        <button
          type="button"
          disabled={availableStock <= 0}
          onClick={handleBuyNow}
          className="flex-1 py-2.5 bg-[var(--brand-secondary)] text-white text-xs font-bold rounded disabled:opacity-50"
        >
          {t('buyNow')}
        </button>
        <button
          type="button"
          disabled={availableStock <= 0}
          onClick={() => addToCart(summaryObj, activeVariant?.id || null, qty)}
          className="flex-1 py-2.5 bg-[var(--brand-primary)] text-white text-xs font-bold rounded disabled:opacity-50"
        >
          {t('addToCart')}
        </button>
      </div>

      {/* Specifications & Description */}
      <div className="bg-white border border-[#eff0f5] rounded-[var(--radius-card)] p-5 space-y-4">
        <h2 className="text-base font-bold text-[#212121] border-b border-[#eff0f5] pb-2">{t('specifications')}</h2>
        {product.short_highlights && (
          <p className="text-xs text-[#212121] whitespace-pre-line">{product.short_highlights}</p>
        )}
        {Array.isArray(product.specifications) && product.specifications.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {product.specifications.map((s, idx) => (
              <div key={idx} className="flex border border-[#eff0f5] rounded overflow-hidden">
                <div className="w-40 bg-[#fafafa] px-3 py-2 font-medium text-[#757575]">{s.label || s.key}</div>
                <div className="flex-1 px-3 py-2 text-[#212121]">{s.value}</div>
              </div>
            ))}
          </div>
        )}
        {product.description_html && (
          <div
            className="prose prose-sm max-w-none text-xs text-[#212121]"
            dangerouslySetInnerHTML={{ __html: product.description_html }}
          />
        )}
      </div>

      {/* Ratings & Reviews */}
      <div className="bg-white border border-[#eff0f5] rounded-[var(--radius-card)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eff0f5] pb-2">
          <h2 className="text-base font-bold text-[#212121]">
            {t('reviews')} ({reviews.length})
          </h2>
          <label className="flex items-center gap-1.5 text-xs cursor-pointer">
            <input type="checkbox" checked={photoReviewsOnly} onChange={(e) => setPhotoReviewsOnly(e.target.checked)} />
            <span>With Photos Only</span>
          </label>
        </div>

        <form onSubmit={submitReview} className="p-3 bg-[#fafafa] border border-[#eff0f5] rounded space-y-2.5">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold">Your Rating:</span>
            {[1, 2, 3, 4, 5].map((s) => (
              <button key={s} type="button" onClick={() => setRevRating(s)}>
                <Star className={`w-4 h-4 ${s <= revRating ? 'fill-[#faca51] text-[#faca51]' : 'fill-[#dadada] text-[#dadada]'}`} />
              </button>
            ))}
          </div>
          <textarea
            value={revComment}
            onChange={(e) => setRevComment(e.target.value)}
            placeholder="Write your honest review about this product..."
            rows={2}
            className="w-full px-3 py-2 text-xs border border-[#eff0f5] rounded bg-white"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="file"
              multiple
              accept="image/*"
              onChange={(e) => setRevFiles(e.target.files)}
              className="text-xs"
            />
            <button
              type="submit"
              className="px-4 py-1.5 bg-[var(--brand-primary)] text-white text-xs font-semibold rounded"
            >
              Submit Review
            </button>
          </div>
        </form>

        {shownReviews.length === 0 ? (
          <p className="text-xs text-[#757575]">No reviews yet.</p>
        ) : (
          <div className="space-y-3">
            {shownReviews.map((r) => (
              <div key={r.id} className="border-b border-[#eff0f5] pb-3 last:border-b-0">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <div className="flex">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star key={s} className={`w-3.5 h-3.5 ${s <= r.rating ? 'fill-[#faca51] text-[#faca51]' : 'fill-[#dadada] text-[#dadada]'}`} />
                      ))}
                    </div>
                    <span className="font-semibold text-[#212121]">{r.user_name}</span>
                  </div>
                  <span className="text-[#9e9e9e]">{new Date(r.created_at).toLocaleDateString()}</span>
                </div>
                <p className="text-xs text-[#212121] mt-1.5">{r.comment}</p>
                {Array.isArray(r.images) && r.images.length > 0 && (
                  <div className="mt-2 flex gap-2">
                    {r.images.map((url, idx) => (
                      <div key={idx} className="w-16 h-16 rounded overflow-hidden border border-[#eff0f5]">
                        <SmartImage primaryUrl={url} alt="Review" />
                      </div>
                    ))}
                  </div>
                )}
                {r.admin_reply && (
                  <div className="mt-2 p-2.5 bg-[#f0fdf4] border border-[#bbf7d0] rounded text-xs text-[#166534]">
                    <strong>Store Reply:</strong> {r.admin_reply}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Product Q&A */}
      <div className="bg-white border border-[#eff0f5] rounded-[var(--radius-card)] p-5 space-y-4">
        <h2 className="text-base font-bold text-[#212121] border-b border-[#eff0f5] pb-2">
          {t('qa')} ({questions.length})
        </h2>
        <form onSubmit={submitQuestion} className="flex gap-2">
          <input
            type="text"
            value={qaText}
            onChange={(e) => setQaText(e.target.value)}
            placeholder="Ask a question about this product..."
            className="flex-1 px-3 py-2 text-xs border border-[#eff0f5] rounded"
          />
          <button type="submit" className="px-4 py-2 bg-[var(--brand-secondary)] text-white text-xs font-semibold rounded">
            Ask Question
          </button>
        </form>
        <div className="space-y-3">
          {questions.map((q) => (
            <div key={q.id} className="text-xs border-b border-[#eff0f5] pb-2.5 last:border-b-0">
              <div className="font-semibold text-[#212121]">Q: {q.question}</div>
              <div className="text-[11px] text-[#9e9e9e]">{q.user_name}</div>
              {q.answer && (
                <div className="mt-1 text-[#00a650]">
                  <strong>A:</strong> {q.answer}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Related Products */}
      {related.length > 0 && (
        <section>
          <h2 className="text-base font-bold text-[#212121] mb-2.5">{t('relatedProducts')}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* Delivery Area Change Modal */}
      {zonesModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg max-w-md w-full p-5 max-h-[85vh] overflow-y-auto space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-[#eff0f5]">
              <h3 className="font-bold text-sm">Select Delivery Location</h3>
              <button type="button" onClick={() => setZonesModalOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <LocationSelector
              compact
              division={locDraft.division}
              district={locDraft.district}
              area={locDraft.area}
              lang={lang}
              onChange={(next) => setLocDraft({ division: next.division, district: next.district, area: next.area })}
            />

            {(() => {
              const matched = zones.find(
                (z) =>
                  z.division.toLowerCase() === locDraft.division.toLowerCase() &&
                  (z.district.toLowerCase() === locDraft.district.toLowerCase() ||
                    (locDraft.district.toLowerCase().includes('dhaka -') && z.district.toLowerCase().includes('dhaka metro')))
              );
              const est = getDeliveryEstimate(locDraft.division, locDraft.district, locDraft.area);
              const fee = Number(matched?.base_fee ?? est.fee);
              const eta = matched?.estimated_days || est.estDays;
              return (
                <div className="space-y-3">
                  <div className="p-3 rounded bg-[#fff7f2] border border-[#ffeae0] text-xs flex items-center justify-between">
                    <div>
                      <div className="font-bold text-[#212121]">
                        {locDraft.area}, {locDraft.district}
                      </div>
                      <div className="text-[#757575]">{locDraft.division} Division · Est. {eta}</div>
                    </div>
                    <span className="font-extrabold text-sm text-[var(--brand-primary)] tabular-nums">
                      {identity.currency_symbol}
                      {fee}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedZone({
                        id: matched?.id || 'bd-custom',
                        division: locDraft.division,
                        district: locDraft.district,
                        area: locDraft.area,
                        base_fee: fee,
                        per_kg_fee: matched?.per_kg_fee || 20,
                        cod_available: matched?.cod_available ?? true,
                        estimated_days: eta,
                      });
                      setZonesModalOpen(false);
                    }}
                    className="w-full py-2.5 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-bold rounded"
                  >
                    Confirm Location
                  </button>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Image Lightbox Modal */}
      {lightboxOpen && activeImg && (
        <div
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
        >
          <div className="max-w-3xl max-h-[85vh] w-full">
            <SmartImage
              primaryUrl={activeImg.primary_url}
              backupUrl={activeImg.backup_url}
              alt={title}
              className="w-full h-full max-h-[80vh] object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
