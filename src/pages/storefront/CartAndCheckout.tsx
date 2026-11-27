import React, { useEffect, useState } from 'react';
import { CheckCircle2, Gift, Heart, Minus, Plus, Printer, RotateCcw, Trash2 } from 'lucide-react';
import { LocationSelector, getDeliveryEstimate } from '../../components/shared/LocationSelector.tsx';
import { SmartImage } from '../../components/shared/SmartImage.tsx';
import { useStore } from '../../context/StoreContext.tsx';
import { apiFetch } from '../../lib/apiClient.ts';
import type { DeliveryZone } from '../../types/store.ts';

export const CartPage: React.FC = () => {
  const {
    user,
    cart,
    identity,
    lang,
    t,
    refreshCart,
    toggleWishlist,
    openAuthModal,
    navigate,
    showToast,
  } = useStore();

  const [voucherCode, setVoucherCode] = useState('');
  const [discountInfo, setDiscountInfo] = useState<{
    discountAmount: number;
    freeShipping: boolean;
    code: string;
    isFreeGift?: boolean;
    freeGiftProduct?: { id: string; title_en: string; slug: string; primary_image?: string | null } | null;
  } | null>(null);

  useEffect(() => {
    if (!user) {
      openAuthModal('register', { type: 'cart' });
    }
  }, [user, openAuthModal]);

  if (!user) {
    return (
      <div className="max-w-lg mx-auto my-10 px-3">
        <div className="bg-white border border-[#eff0f5] rounded p-8 text-center space-y-3">
          <h1 className="text-lg font-bold text-[#212121]">
            {lang === 'bn' ? 'কার্ট ব্যবহার করতে আগে অ্যাকাউন্ট খুলুন' : 'Create an Account to Use Your Cart'}
          </h1>
          <p className="text-xs text-[#757575]">
            {lang === 'bn'
              ? 'কার্টে পণ্য যোগ করতে বা অর্ডার করতে অনুগ্রহ করে আগে সাইন আপ বা লগইন করুন।'
              : 'Please sign up or sign in before adding products to your cart or placing an order.'}
          </p>
          <div className="flex items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => openAuthModal('register', { type: 'cart' })}
              className="px-6 py-2.5 bg-[var(--brand-primary)] text-white text-xs font-bold rounded"
            >
              {lang === 'bn' ? 'অ্যাকাউন্ট খুলুন (Sign Up)' : 'Sign Up Now'}
            </button>
            <button
              type="button"
              onClick={() => openAuthModal('login', { type: 'cart' })}
              className="px-5 py-2.5 border border-[#eff0f5] text-[#212121] text-xs font-semibold rounded"
            >
              {lang === 'bn' ? 'লগইন' : 'Login'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const lines = cart.map((c) => ({
    id: c.id,
    productId: c.product_id,
    variantId: c.variant_id,
    title: c.title_en,
    slug: c.slug,
    variantName: c.variant_name,
    price: Number(c.variant_discount_price ?? c.variant_price ?? c.discount_price ?? c.base_price),
    quantity: c.quantity,
    isSelected: c.is_selected,
    image: c.variant_image || c.primary_image,
    backupImage: c.backup_image,
  }));

  const selectedLines = lines.filter((l) => l.isSelected);
  const subtotal = selectedLines.reduce((acc, l) => acc + l.price * l.quantity, 0);

  const updateQty = async (lineId: string, nextQty: number) => {
    if (nextQty < 1) return;
    await apiFetch(`/cart/items/${lineId}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity: nextQty }),
    });
    await refreshCart();
  };

  const toggleSelect = async (lineId: string, checked: boolean) => {
    await apiFetch(`/cart/items/${lineId}`, {
      method: 'PATCH',
      body: JSON.stringify({ isSelected: checked }),
    });
    await refreshCart();
  };

  const deleteLine = async (lineId: string) => {
    await apiFetch(`/cart/items/${lineId}`, { method: 'DELETE' });
    await refreshCart();
  };

  const applyVoucher = async () => {
    if (!voucherCode.trim()) return;
    try {
      const res = await apiFetch<{
        discountAmount: number;
        freeShipping: boolean;
        isFreeGift?: boolean;
        freeGiftProduct?: { id: string; title_en: string; slug: string; primary_image?: string | null } | null;
        voucher: { code: string };
      }>(
        '/vouchers/validate',
        {
          method: 'POST',
          body: JSON.stringify({
            code: voucherCode.trim(),
            subtotal,
            items: selectedLines.map((l) => ({ productId: l.productId, price: l.price, quantity: l.quantity })),
          }),
        }
      );
      setDiscountInfo({
        discountAmount: res.discountAmount,
        freeShipping: res.freeShipping,
        code: res.voucher.code,
        isFreeGift: res.isFreeGift,
        freeGiftProduct: res.freeGiftProduct || null,
      });
      sessionStorage.setItem('pending_voucher', res.voucher.code);
      showToast(res.isFreeGift ? `Free Gift unlocked with ${res.voucher.code}!` : 'Voucher applied!', 'success');
    } catch (err) {
      setDiscountInfo(null);
      showToast((err as Error).message, 'error');
    }
  };

  const proceedCheckout = () => {
    if (selectedLines.length === 0) return showToast('Select at least one item', 'error');
    if (discountInfo?.code) {
      sessionStorage.setItem('pending_voucher', discountInfo.code);
    }
    navigate(discountInfo ? `/checkout?voucher=${encodeURIComponent(discountInfo.code)}` : '/checkout');
  };

  return (
    <div className="max-w-[1188px] mx-auto px-3 py-5 pb-20 md:pb-6">
      <h1 className="text-xl font-bold text-[#212121] mb-4">{t('cart')}</h1>

      {lines.length === 0 ? (
        <div className="bg-white border border-[#eff0f5] rounded p-12 text-center">
          <p className="text-sm text-[#757575]">Your shopping cart is empty.</p>
          <button
            type="button"
            onClick={() => navigate('/catalog')}
            className="mt-4 px-6 py-2.5 bg-[var(--brand-primary)] text-white text-xs font-bold rounded"
          >
            Continue Shopping
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8 space-y-2.5">
            {lines.map((line) => (
              <div
                key={line.id}
                className="bg-white border border-[#eff0f5] rounded p-3.5 flex items-center gap-3"
              >
                {user && (
                  <input
                    type="checkbox"
                    checked={line.isSelected}
                    onChange={(e) => toggleSelect(line.id, e.target.checked)}
                  />
                )}
                <div
                  onClick={() => line.slug && navigate(`/products/${line.slug}`)}
                  className="w-20 h-20 shrink-0 bg-[#f5f5f5] rounded overflow-hidden cursor-pointer"
                >
                  <SmartImage primaryUrl={line.image} backupUrl={line.backupImage} alt={line.title} />
                </div>
                <div className="flex-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => line.slug && navigate(`/products/${line.slug}`)}
                    className="text-sm font-semibold text-[#212121] hover:text-[var(--brand-primary)] text-left line-clamp-2"
                  >
                    {line.title}
                  </button>
                  {line.variantName && <div className="text-xs text-[#757575] mt-0.5">{line.variantName}</div>}
                  <div className="text-sm font-bold text-[var(--brand-primary)] mt-1 tabular-nums">
                    {identity.currency_symbol}
                    {line.price.toLocaleString()}
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row items-end sm:items-center gap-2">
                  <div className="flex items-center border border-[#eff0f5] rounded">
                    <button type="button" onClick={() => updateQty(line.id, line.quantity - 1)} className="p-1.5">
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-2.5 text-xs font-semibold tabular-nums">{line.quantity}</span>
                    <button type="button" onClick={() => updateQty(line.id, line.quantity + 1)} className="p-1.5">
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title="Move to Wishlist"
                      onClick={() => toggleWishlist(line.productId)}
                      className="p-1.5 text-[#757575] hover:text-[#ff330c]"
                    >
                      <Heart className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      title="Delete"
                      onClick={() => deleteLine(line.id)}
                      className="p-1.5 text-[#757575] hover:text-[#d0011b]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-4 bg-white border border-[#eff0f5] rounded p-4 h-fit space-y-4">
            <h2 className="text-base font-bold text-[#212121]">{t('orderSummary')}</h2>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[#757575]">{t('subtotal')} ({selectedLines.length} items)</span>
                <span className="font-semibold tabular-nums">
                  {identity.currency_symbol}
                  {subtotal.toLocaleString()}
                </span>
              </div>
              {discountInfo && (
                <div className="flex justify-between text-[#00a650]">
                  <span>Voucher ({discountInfo.code})</span>
                  {discountInfo.isFreeGift ? (
                    <span className="font-bold">FREE GIFT (৳0)</span>
                  ) : (
                    <span className="tabular-nums">
                      -{identity.currency_symbol}
                      {discountInfo.discountAmount.toLocaleString()}
                    </span>
                  )}
                </div>
              )}
              {discountInfo?.isFreeGift && discountInfo.freeGiftProduct && (
                <div className="p-2.5 rounded bg-emerald-50 border border-emerald-200 flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded bg-white border overflow-hidden shrink-0 flex items-center justify-center">
                    {discountInfo.freeGiftProduct.primary_image ? (
                      <SmartImage primaryUrl={discountInfo.freeGiftProduct.primary_image} alt={discountInfo.freeGiftProduct.title_en} />
                    ) : (
                      <Gift className="w-5 h-5 text-emerald-600" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-extrabold text-emerald-700 uppercase">Buy 1 Get 1 Free Gift Included</div>
                    <div className="font-bold text-[#0f172a] truncate">{discountInfo.freeGiftProduct.title_en}</div>
                  </div>
                  <span className="px-1.5 py-0.5 bg-emerald-600 text-white text-[10px] font-extrabold rounded">FREE ৳0</span>
                </div>
              )}
            </div>

            <div className="flex gap-1.5">
              <input
                type="text"
                value={voucherCode}
                onChange={(e) => setVoucherCode(e.target.value)}
                placeholder={t('voucherCode')}
                className="flex-1 px-3 py-2 text-xs border border-[#eff0f5] rounded"
              />
              <button
                type="button"
                onClick={applyVoucher}
                className="px-3 py-2 bg-[var(--brand-secondary)] text-white text-xs font-bold rounded"
              >
                {t('apply')}
              </button>
            </div>

            <div className="pt-3 border-t border-[#eff0f5] flex justify-between items-center">
              <span className="font-bold text-sm">{t('total')}</span>
              <span className="text-lg font-extrabold text-[var(--brand-primary)] tabular-nums">
                {identity.currency_symbol}
                {Math.max(0, subtotal - (discountInfo?.discountAmount || 0)).toLocaleString()}
              </span>
            </div>

            <button
              type="button"
              onClick={proceedCheckout}
              className="w-full py-3 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-bold rounded"
            >
              {t('checkout').toUpperCase()}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

interface SavedAddress {
  id: string;
  full_name: string;
  phone: string;
  division: string;
  district: string;
  area: string;
  street_address: string;
  is_default: boolean;
}

export const CheckoutPage: React.FC = () => {
  const { user, cart, identity, paymentConfig, loyaltyConfig, deliveryConfig, lang, t, refreshCart, navigate, openAuthModal, showToast } =
    useStore();

  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddrId, setSelectedAddrId] = useState<string>('');
  const [zones, setZones] = useState<DeliveryZone[]>([]);

  // New Address state (cascading Region -> City -> Upazila/Thana or manual write)
  const [fullName, setFullName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [division, setDivision] = useState('Dhaka');
  const [district, setDistrict] = useState('Dhaka');
  const [area, setArea] = useState('Gulshan');
  const [street, setStreet] = useState('');

  const [paymentMethod, setPaymentMethod] = useState<
    'cod' | 'cod_partial_advance' | 'bkash' | 'nagad' | 'sslcommerz' | 'manual_mfs'
  >('cod');
  const [manualTrxId, setManualTrxId] = useState('');
  const [manualSender, setManualSender] = useState('');
  const [useCoins, setUseCoins] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const initialVoucher =
    new URLSearchParams(window.location.search).get('voucher') || sessionStorage.getItem('pending_voucher') || '';
  const [voucherInput, setVoucherInput] = useState(initialVoucher);
  const [appliedVoucher, setAppliedVoucher] = useState<{
    code: string;
    discountAmount: number;
    freeShipping: boolean;
    isFreeGift?: boolean;
    freeGiftProduct?: { id: string; title_en: string; slug: string; primary_image?: string | null } | null;
  } | null>(null);

  useEffect(() => {
    if (!user) return;
    apiFetch<{ addresses: SavedAddress[] }>('/account/addresses').then((r) => {
      setAddresses(r.addresses || []);
      const def = r.addresses.find((a) => a.is_default) || r.addresses[0];
      if (def) setSelectedAddrId(def.id);
    });
    apiFetch<{ zones: DeliveryZone[] }>('/delivery-zones').then((r) => setZones(r.zones || []));
  }, [user]);

  const selectedItems = cart.filter((c) => c.is_selected);
  const subtotal = selectedItems.reduce(
    (acc, c) => acc + Number(c.variant_discount_price ?? c.variant_price ?? c.discount_price ?? c.base_price) * c.quantity,
    0
  );

  const validateCheckoutVoucher = async (codeStr: string, silent = false) => {
    const code = codeStr.trim().toUpperCase();
    if (!code || selectedItems.length === 0) return;
    try {
      const res = await apiFetch<{
        discountAmount: number;
        freeShipping: boolean;
        isFreeGift?: boolean;
        freeGiftProduct?: { id: string; title_en: string; slug: string; primary_image?: string | null } | null;
        voucher: { code: string };
      }>(
        '/vouchers/validate',
        {
          method: 'POST',
          body: JSON.stringify({
            code,
            subtotal,
            items: selectedItems.map((c) => ({
              productId: c.product_id,
              price: Number(c.variant_discount_price ?? c.variant_price ?? c.discount_price ?? c.base_price),
              quantity: c.quantity,
            })),
          }),
        }
      );
      setAppliedVoucher({
        code: res.voucher.code,
        discountAmount: res.discountAmount,
        freeShipping: res.freeShipping,
        isFreeGift: res.isFreeGift,
        freeGiftProduct: res.freeGiftProduct || null,
      });
      setVoucherInput(res.voucher.code);
      sessionStorage.setItem('pending_voucher', res.voucher.code);
      if (!silent) showToast(res.isFreeGift ? `Free Gift added with ${res.voucher.code}!` : `Coupon ${res.voucher.code} applied!`, 'success');
    } catch (err) {
      setAppliedVoucher(null);
      sessionStorage.removeItem('pending_voucher');
      if (!silent) showToast((err as Error).message, 'error');
    }
  };

  useEffect(() => {
    if (user && initialVoucher && selectedItems.length > 0 && !appliedVoucher) {
      validateCheckoutVoucher(initialVoucher, true);
    }
  }, [user, selectedItems.length]);

  useEffect(() => {
    if (!user) {
      openAuthModal('register', { type: 'checkout' });
    }
  }, [user, openAuthModal]);

  if (!user) {
    return (
      <div className="max-w-lg mx-auto my-12 bg-white p-8 rounded text-center border border-[#eff0f5]">
        <h2 className="text-base font-bold">
          {lang === 'bn' ? 'অর্ডার করতে আগে অ্যাকাউন্ট খুলুন' : 'Please Create an Account to Checkout'}
        </h2>
        <button
          type="button"
          onClick={() => openAuthModal('register', { type: 'checkout' })}
          className="mt-4 px-6 py-2.5 bg-[var(--brand-primary)] text-white text-xs font-bold rounded"
        >
          {lang === 'bn' ? 'সাইন আপ / লগইন' : 'Sign Up / Login'}
        </button>
      </div>
    );
  }

  const allFreeDel = selectedItems.length > 0 && selectedItems.every((i) => i.is_free_delivery);
  const activeAddr = addresses.find((a) => a.id === selectedAddrId);
  const effDiv = activeAddr?.division || division;
  const effDist = activeAddr?.district || district;
  const effArea = activeAddr?.area || area;
  const matchedZone = zones.find(
    (z) =>
      z.division.toLowerCase() === effDiv.toLowerCase() &&
      (z.district.toLowerCase() === effDist.toLowerCase() ||
        (effDist.toLowerCase().includes('dhaka -') && z.district.toLowerCase().includes('dhaka metro')))
  );
  const est = getDeliveryEstimate(effDiv, effDist, effArea);
  const shippingFee = allFreeDel || appliedVoucher?.freeShipping ? 0 : Number(matchedZone?.base_fee ?? est.fee);
  const shippingEta = matchedZone?.estimated_days || est.estDays;

  const voucherDiscount = appliedVoucher?.discountAmount || 0;
  const coinRate = Number(loyaltyConfig.bdt_per_coin_redeem || 1);
  const maxCoinPct = Number(loyaltyConfig.max_coins_percent_per_order || 20);
  const maxCoinsAllowed = Math.floor(Math.floor((subtotal * maxCoinPct) / 100) / Math.max(0.01, coinRate));
  const coinDiscountPreview = useCoins ? Math.min(user.coins_balance, maxCoinsAllowed) * coinRate : 0;
  const estimatedTotal = Math.max(0, Math.round(subtotal + shippingFee - voucherDiscount - coinDiscountPreview));

  const configuredAccounts = (paymentConfig.manual_mfs_accounts as { label: string; number: string }[]) || [];
  const manualAccounts =
    configuredAccounts.length > 0
      ? configuredAccounts
      : [
          paymentConfig.manual_bkash_number ? { label: 'bKash', number: String(paymentConfig.manual_bkash_number) } : null,
          paymentConfig.manual_nagad_number ? { label: 'Nagad', number: String(paymentConfig.manual_nagad_number) } : null,
          paymentConfig.manual_rocket_number ? { label: 'Rocket', number: String(paymentConfig.manual_rocket_number) } : null,
        ].filter((x): x is { label: string; number: string } => Boolean(x));

  const placeOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedItems.length === 0) return showToast('No items selected in cart', 'error');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; orderNumber: string; paymentRedirectUrl?: string }>('/orders', {
        method: 'POST',
        body: JSON.stringify({
          addressId: selectedAddrId || undefined,
          shippingAddress: selectedAddrId
            ? undefined
            : { full_name: fullName, phone, division, district, area, street_address: street },
          items: selectedItems.map((c) => ({ productId: c.product_id, variantId: c.variant_id, quantity: c.quantity })),
          voucherCode: appliedVoucher?.code || voucherInput.trim() || undefined,
          useCoins,
          paymentMethod,
          manualTrxId: paymentMethod === 'manual_mfs' ? manualTrxId : undefined,
          manualSenderNumber: paymentMethod === 'manual_mfs' ? manualSender : undefined,
        }),
      });
      sessionStorage.removeItem('pending_voucher');
      await refreshCart();
      if (res.paymentRedirectUrl) {
        window.location.href = res.paymentRedirectUrl;
      } else {
        navigate(`/order-success/${res.orderNumber}`);
      }
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={placeOrder} className="max-w-[1188px] mx-auto px-3 py-5 pb-20 md:pb-6 grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-8 space-y-4">
        {/* Address Section */}
        <div className="bg-white border border-[#eff0f5] rounded p-4 space-y-3">
          <h2 className="text-base font-bold text-[#212121]">1. Shipping Address</h2>
          {addresses.length > 0 && (
            <div className="space-y-2">
              {addresses.map((a) => (
                <label
                  key={a.id}
                  className={`flex items-start gap-2.5 p-3 border rounded cursor-pointer text-xs ${
                    selectedAddrId === a.id ? 'border-[var(--brand-primary)] bg-[#fff7f2]' : 'border-[#eff0f5]'
                  }`}
                >
                  <input
                    type="radio"
                    name="addr"
                    checked={selectedAddrId === a.id}
                    onChange={() => setSelectedAddrId(a.id)}
                  />
                  <div>
                    <div className="font-bold text-[#212121]">
                      {a.full_name} · {a.phone}
                    </div>
                    <div className="text-[#757575]">
                      {a.street_address}, {a.area}, {a.district}, {a.division}
                    </div>
                  </div>
                </label>
              ))}
              <label className="flex items-center gap-2 text-xs font-semibold text-[var(--brand-secondary)] cursor-pointer pt-1">
                <input
                  type="radio"
                  name="addr"
                  checked={selectedAddrId === ''}
                  onChange={() => setSelectedAddrId('')}
                />
                + Use a different / new delivery address
              </label>
            </div>
          )}

          {!selectedAddrId && (
            <div className="space-y-3 pt-2 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#757575] mb-1">
                    {lang === 'bn' ? 'প্রাপকের নাম' : 'Receiver Full Name'}
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Receiver Full Name"
                    className="w-full px-3 py-2 border border-[#eff0f5] rounded"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#757575] mb-1">
                    {lang === 'bn' ? 'মোবাইল নম্বর' : 'Mobile Number'}
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="w-full px-3 py-2 border border-[#eff0f5] rounded"
                  />
                </div>
              </div>

              {!deliveryConfig.structured_location_enabled && (
                <div className="px-3 py-2 rounded bg-[#fff7f2] border border-[#ffeae0] text-[11px] text-[#475569]">
                  {lang === 'bn'
                    ? 'আপনার বিভাগ, জেলা, উপজেলা/থানা এবং গ্রাম বা বাসার সম্পূর্ণ ঠিকানা নিচে লিখে দিন।'
                    : 'Please type your Division, District, Upazila/Thana, and complete street/village address below.'}
                </div>
              )}

              <LocationSelector
                division={division}
                district={district}
                area={area}
                lang={lang}
                onChange={(next) => {
                  setDivision(next.division);
                  setDistrict(next.district);
                  setArea(next.area);
                }}
              />

              <div>
                <label className="block text-[11px] font-semibold text-[#757575] mb-1">
                  {lang === 'bn'
                    ? 'গ্রাম / ইউনিয়ন / ডাকঘর / বাসা ও রোড (বিস্তারিত ঠিকানা)'
                    : 'House, Road, Flat / Union, Village & Post Office'}
                </label>
                <input
                  type="text"
                  required
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                  placeholder={
                    lang === 'bn'
                      ? 'শহর: বাসা ২৪, রোড ৫, ব্লক বি · গ্রাম: গ্রাম, ইউনিয়ন, ডাকঘর'
                      : 'City: House 24, Road 5 · Rural: Village, Union, Post Office'
                  }
                  className="w-full px-3 py-2 border border-[#eff0f5] rounded"
                />
              </div>

              <div className="px-3 py-2 rounded bg-[#f8fafc] border border-[#eff0f5] text-[11px] text-[#64748b] flex items-center justify-between">
                <span>
                  Selected Zone: <strong className="text-[#212121]">{area}, {district}, {division}</strong>
                </span>
                <span className="font-semibold text-[#00a650]">
                  Est. {shippingEta} · {shippingFee === 0 ? 'FREE' : `${identity.currency_symbol}${shippingFee}`}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Payment Method Section */}
        <div className="bg-white border border-[#eff0f5] rounded p-4 space-y-3">
          <h2 className="text-base font-bold text-[#212121]">2. Select Payment Method</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {paymentConfig.cod_enabled !== false && (
              <label
                className={`p-3 border rounded cursor-pointer flex items-center gap-2 ${
                  paymentMethod === 'cod' ? 'border-[var(--brand-primary)] bg-[#fff7f2]' : 'border-[#eff0f5]'
                }`}
              >
                <input type="radio" name="pm" checked={paymentMethod === 'cod'} onChange={() => setPaymentMethod('cod')} />
                <div>
                  <div className="font-bold">Cash on Delivery (COD)</div>
                  <div className="text-[#757575]">Pay cash when parcel arrives</div>
                </div>
              </label>
            )}

            {Boolean(paymentConfig.cod_partial_advance_enabled) && (
              <label
                className={`p-3 border rounded cursor-pointer flex items-center gap-2 ${
                  paymentMethod === 'cod_partial_advance' ? 'border-[var(--brand-primary)] bg-[#fff7f2]' : 'border-[#eff0f5]'
                }`}
              >
                <input
                  type="radio"
                  name="pm"
                  checked={paymentMethod === 'cod_partial_advance'}
                  onChange={() => setPaymentMethod('cod_partial_advance')}
                />
                <div>
                  <div className="font-bold">COD + Delivery Charge Advance</div>
                  <div className="text-[#757575]">Pay delivery fee now, product price on delivery</div>
                </div>
              </label>
            )}

            {Boolean(paymentConfig.bkash_enabled) && (
              <label
                className={`p-3 border rounded cursor-pointer flex items-center gap-2 ${
                  paymentMethod === 'bkash' ? 'border-[var(--brand-primary)] bg-[#fff7f2]' : 'border-[#eff0f5]'
                }`}
              >
                <input type="radio" name="pm" checked={paymentMethod === 'bkash'} onChange={() => setPaymentMethod('bkash')} />
                <div className="font-bold">bKash Official Checkout</div>
              </label>
            )}

            {Boolean(paymentConfig.nagad_enabled) && (
              <label
                className={`p-3 border rounded cursor-pointer flex items-center gap-2 ${
                  paymentMethod === 'nagad' ? 'border-[var(--brand-primary)] bg-[#fff7f2]' : 'border-[#eff0f5]'
                }`}
              >
                <input type="radio" name="pm" checked={paymentMethod === 'nagad'} onChange={() => setPaymentMethod('nagad')} />
                <div className="font-bold">Nagad Official Checkout</div>
              </label>
            )}

            {Boolean(paymentConfig.sslcommerz_enabled) && (
              <label
                className={`p-3 border rounded cursor-pointer flex items-center gap-2 ${
                  paymentMethod === 'sslcommerz' ? 'border-[var(--brand-primary)] bg-[#fff7f2]' : 'border-[#eff0f5]'
                }`}
              >
                <input
                  type="radio"
                  name="pm"
                  checked={paymentMethod === 'sslcommerz'}
                  onChange={() => setPaymentMethod('sslcommerz')}
                />
                <div className="font-bold">Cards / Net Banking (SSLCommerz)</div>
              </label>
            )}

            {paymentConfig.manual_mfs_enabled !== false && (
              <label
                className={`p-3 border rounded cursor-pointer flex items-center gap-2 ${
                  paymentMethod === 'manual_mfs' ? 'border-[var(--brand-primary)] bg-[#fff7f2]' : 'border-[#eff0f5]'
                }`}
              >
                <input
                  type="radio"
                  name="pm"
                  checked={paymentMethod === 'manual_mfs'}
                  onChange={() => setPaymentMethod('manual_mfs')}
                />
                <div>
                  <div className="font-bold">Manual bKash / Nagad / Rocket (TrxID)</div>
                  <div className="text-[#757575]">Send Money & submit Transaction ID</div>
                </div>
              </label>
            )}
          </div>

          {paymentMethod === 'manual_mfs' && (
            <div className="p-3 bg-[#f8fafc] border border-[#e2e8f0] rounded space-y-2.5 text-xs">
              {manualAccounts.length > 0 ? (
                <div>
                  <div className="font-semibold mb-1">Send payment to one of our official numbers:</div>
                  {manualAccounts.map((acc, i) => (
                    <div key={i} className="font-mono text-[#0f172a]">
                      {acc.label}: <strong>{acc.number}</strong>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-[#757575]">Send payment to the Store Admin MFS number configured in settings.</div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={manualSender}
                  onChange={(e) => setManualSender(e.target.value)}
                  placeholder="Your Sender Phone Number"
                  className="px-3 py-2 border border-[#eff0f5] rounded bg-white"
                />
                <input
                  type="text"
                  required
                  value={manualTrxId}
                  onChange={(e) => setManualTrxId(e.target.value)}
                  placeholder="Transaction ID (TrxID)"
                  className="px-3 py-2 border border-[#eff0f5] rounded bg-white font-mono"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Summary */}
      <div className="lg:col-span-4 bg-white border border-[#eff0f5] rounded p-4 h-fit space-y-3">
        <h2 className="text-base font-bold text-[#212121]">{t('orderSummary')}</h2>
        <div className="space-y-1.5 text-xs">
          <div className="flex justify-between">
            <span className="text-[#757575]">Items Subtotal ({selectedItems.length})</span>
            <span className="font-semibold tabular-nums">
              {identity.currency_symbol}
              {subtotal.toLocaleString()}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#757575]">{t('shippingFee')}</span>
            <span className="font-semibold tabular-nums">
              {shippingFee === 0 ? 'FREE' : `${identity.currency_symbol}${shippingFee}`}
            </span>
          </div>
          {appliedVoucher && appliedVoucher.discountAmount > 0 && (
            <div className="flex justify-between text-[#00a650]">
              <span>Coupon ({appliedVoucher.code})</span>
              <span className="font-semibold tabular-nums">
                -{identity.currency_symbol}
                {appliedVoucher.discountAmount.toLocaleString()}
              </span>
            </div>
          )}
          {coinDiscountPreview > 0 && (
            <div className="flex justify-between text-[#00a650]">
              <span>Coins Discount</span>
              <span className="font-semibold tabular-nums">
                -{identity.currency_symbol}
                {coinDiscountPreview.toLocaleString()}
              </span>
            </div>
          )}
          {user.coins_balance > 0 && (
            <label className="flex items-center justify-between pt-2 border-t border-[#eff0f5] cursor-pointer">
              <span>Use Coins ({user.coins_balance} available)</span>
              <input type="checkbox" checked={useCoins} onChange={(e) => setUseCoins(e.target.checked)} />
            </label>
          )}
        </div>

        {/* Apply / Change Coupon on Checkout */}
        <div className="pt-2 border-t border-[#eff0f5] space-y-1.5">
          <div className="flex gap-1.5">
            <input
              type="text"
              value={voucherInput}
              onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
              placeholder={t('voucherCode')}
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-[#eff0f5] rounded font-mono uppercase"
            />
            <button
              type="button"
              onClick={() => validateCheckoutVoucher(voucherInput, false)}
              className="px-3 py-1.5 bg-[var(--brand-secondary)] text-white text-xs font-bold rounded whitespace-nowrap"
            >
              {t('apply')}
            </button>
            {appliedVoucher && (
              <button
                type="button"
                onClick={() => {
                  setAppliedVoucher(null);
                  setVoucherInput('');
                  sessionStorage.removeItem('pending_voucher');
                }}
                className="px-2 py-1.5 border border-[#eff0f5] rounded text-xs text-[#757575]"
                title="Remove coupon"
              >
                ×
              </button>
            )}
          </div>
          {appliedVoucher && (
            <div className="space-y-1.5">
              <div className="text-[11px] text-[#00a650] font-medium">
                Coupon <strong>{appliedVoucher.code}</strong> active
                {appliedVoucher.freeShipping ? ' (Free Shipping)' : ''}.
              </div>
              {appliedVoucher.isFreeGift && appliedVoucher.freeGiftProduct && (
                <div className="p-2 rounded bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs">
                  <Gift className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-extrabold text-emerald-700 uppercase">Free Gift Auto-Included</div>
                    <div className="font-bold text-[#0f172a] truncate">{appliedVoucher.freeGiftProduct.title_en}</div>
                  </div>
                  <span className="px-1.5 py-0.5 bg-emerald-600 text-white text-[10px] font-extrabold rounded">৳0</span>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-[#eff0f5] flex justify-between items-center">
          <span className="font-bold text-sm">{t('total')}</span>
          <span className="text-xl font-extrabold text-[var(--brand-primary)] tabular-nums">
            {identity.currency_symbol}
            {estimatedTotal.toLocaleString()}
          </span>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-bold rounded disabled:opacity-60"
        >
          {submitting ? 'PROCESSING...' : t('placeOrder')}
        </button>
      </div>
    </form>
  );
};

export const OrderSuccessPage: React.FC<{ orderNumber: string }> = ({ orderNumber }) => {
  const { identity, navigate } = useStore();
  const [details, setDetails] = useState<{
    order: Record<string, unknown>;
    items: {
      title_snapshot: string;
      variant_snapshot?: string;
      unit_price: string;
      quantity: number;
      is_free_gift?: boolean;
      gift_note?: string | null;
    }[];
  } | null>(null);
  const paymentParam = new URLSearchParams(window.location.search).get('payment');

  useEffect(() => {
    apiFetch<typeof details>(`/orders/${orderNumber}`).then(setDetails).catch(() => {});
  }, [orderNumber]);

  const paymentFailed = paymentParam === 'failed' || paymentParam === 'cancelled';

  return (
    <div className="max-w-2xl mx-auto px-3 py-8">
      <div className="bg-white border border-[#eff0f5] rounded p-6 space-y-5">
        <div className="text-center">
          <CheckCircle2 className={`w-12 h-12 mx-auto ${paymentFailed ? 'text-[#d97706]' : 'text-[#00a650]'}`} />
          <h1 className="text-xl font-bold text-[#212121] mt-2">
            {paymentFailed
              ? `Order Created — Online Payment ${paymentParam === 'cancelled' ? 'Cancelled' : 'Failed'}`
              : paymentParam === 'paid'
              ? 'Payment Verified & Order Confirmed!'
              : 'Order Confirmed!'}
          </h1>
          <p className="text-xs text-[#757575] mt-1">
            Order Number: <strong className="font-mono text-[#212121]">{orderNumber}</strong>
          </p>
          {paymentFailed && (
            <p className="text-xs text-[#b91c1c] mt-2 bg-[#fee2e2] px-3 py-1.5 rounded inline-block">
              Online payment was not completed. You can review your order status or contact support.
            </p>
          )}
        </div>

        {details && (
          <div className="border-t border-[#eff0f5] pt-4 text-xs space-y-3">
            <div className="flex justify-between font-bold">
              <span>{identity.site_name} Invoice</span>
              <span>Status: {String(details.order.order_status).toUpperCase()}</span>
            </div>
            <div className="divide-y divide-[#eff0f5] border border-[#eff0f5] rounded">
              {details.items.map((it, idx) => {
                const isGift = Boolean(it.is_free_gift) || (Number(it.unit_price) === 0 && it.title_snapshot.includes('[FREE GIFT]'));
                return (
                  <div key={idx} className={`p-2.5 flex justify-between ${isGift ? 'bg-emerald-50/70' : ''}`}>
                    <div>
                      <div className="font-semibold flex items-center gap-1.5">
                        {isGift && (
                          <span className="px-1.5 py-0.5 bg-emerald-600 text-white text-[9px] font-extrabold rounded">
                            FREE GIFT
                          </span>
                        )}
                        <span>{it.title_snapshot}</span>
                      </div>
                      {it.variant_snapshot && <div className="text-[#757575]">{it.variant_snapshot}</div>}
                      {it.gift_note && <div className="text-[11px] text-emerald-700 font-medium">{it.gift_note}</div>}
                      <div className="text-[#757575]">Qty: {it.quantity}</div>
                    </div>
                    <div className={`font-bold tabular-nums ${isGift ? 'text-emerald-700' : ''}`}>
                      {isGift ? 'FREE (৳0)' : `${identity.currency_symbol}${(Number(it.unit_price) * it.quantity).toLocaleString()}`}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-between text-sm font-bold pt-2">
              <span>Total Amount</span>
              <span className="text-[var(--brand-primary)] tabular-nums">
                {identity.currency_symbol}
                {Number(details.order.total_amount).toLocaleString()}
              </span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-3 justify-center pt-2 no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 border border-[#eff0f5] rounded text-xs font-semibold flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4" />
            Print / Save PDF Invoice
          </button>
          <button
            type="button"
            onClick={() => navigate(`/returns?orderNumber=${encodeURIComponent(orderNumber)}`)}
            className="px-4 py-2 border border-[#cbd5e1] rounded text-xs font-semibold flex items-center gap-1.5 hover:bg-[#f8fafc]"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#f85606]" />
            রিটার্ন নীতি ও পোর্টাল
          </button>
          <button
            type="button"
            onClick={() => navigate('/account/orders')}
            className="px-5 py-2 bg-[var(--brand-primary)] text-white text-xs font-bold rounded"
          >
            View My Orders
          </button>
        </div>
      </div>
    </div>
  );
};
