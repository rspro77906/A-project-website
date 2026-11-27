import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  MapPin,
  Package,
  RotateCcw,
  Search,
  ShieldCheck,
  Truck,
  Wallet,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import { apiFetch } from '../../lib/apiClient.ts';

interface LookupOrderItem {
  id: string;
  product_id: string;
  title_snapshot: string;
  variant_snapshot?: string | null;
  image_snapshot?: string | null;
  unit_price: string;
  quantity: number;
  is_returnable: boolean;
  return_days: number;
  return_shipping_payer: 'merchant' | 'customer';
  return_instructions?: string | null;
}

interface LookupResult {
  order: {
    id: string;
    order_number: string;
    order_status: string;
    total_amount: string;
    customer_name: string;
    customer_phone: string;
    created_at: string;
  };
  items: LookupOrderItem[];
  canReturn: boolean;
  daysRemaining: number;
  maxReturnDays: number;
  shippingPayer: 'merchant' | 'customer';
  returnWarehouseAddress: string;
  existingReturn: {
    id: string;
    status: string;
    reason: string;
    description: string;
    refund_method?: string;
    refund_account_number?: string;
    return_courier_name?: string;
    return_tracking_number?: string;
    shipping_payer?: string;
    created_at: string;
  } | null;
}

export const ReturnRequestPage: React.FC = () => {
  const { showToast, navigate, identity } = useStore();
  const [orderNumber, setOrderNumber] = useState('');
  const [contact, setContact] = useState('');
  const [loading, setLoading] = useState(false);
  const [lookup, setLookup] = useState<LookupResult | null>(null);
  const [lookupError, setLookupError] = useState('');

  const [reason, setReason] = useState('Damaged or Defective Item');
  const [description, setDescription] = useState('');
  const [returnCourierName, setReturnCourierName] = useState('Steadfast Courier');
  const [returnTrackingNumber, setReturnTrackingNumber] = useState('');
  const [refundMethod, setRefundMethod] = useState('bkash');
  const [refundAccountNumber, setRefundAccountNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const runLookup = useCallback(async (ord: string, cnt: string) => {
    if (!ord.trim() || !cnt.trim()) return;
    setLoading(true);
    setLookupError('');
    try {
      const res = await apiFetch<LookupResult>(
        `/returns/order-lookup?orderNumber=${encodeURIComponent(ord.trim())}&contact=${encodeURIComponent(cnt.trim())}`
      );
      setLookup(res);
    } catch (err) {
      setLookup(null);
      setLookupError((err as Error).message || 'অর্ডার খুঁজে পাওয়া যায়নি');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const o = params.get('orderNumber') || '';
    const c = params.get('contact') || '';
    if (o) setOrderNumber(o);
    if (c) setContact(c);
    if (o && c) {
      runLookup(o, c);
    }
  }, [runLookup]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    runLookup(orderNumber, contact);
  };

  const submitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookup) return;
    if (!refundAccountNumber.trim()) {
      showToast('টাকা রিফান্ড পাওয়ার জন্য মোবাইল ব্যাংকিং বা ব্যাংক নম্বর লিখুন', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch<{ ok: boolean; returnId: string }>('/returns/submit', {
        method: 'POST',
        body: JSON.stringify({
          orderNumber: lookup.order.order_number,
          contact: contact.trim(),
          reason,
          description,
          refundMethod,
          refundAccountNumber: refundAccountNumber.trim(),
          returnCourierName: returnCourierName.trim(),
          returnTrackingNumber: returnTrackingNumber.trim(),
        }),
      });
      showToast('আপনার রিটার্ন আবেদন সফলভাবে জমা হয়েছে!', 'success');
      await runLookup(lookup.order.order_number, contact.trim());
    } catch (err) {
      showToast((err as Error).message || 'রিটার্ন জমা দিতে সমস্যা হয়েছে', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[960px] mx-auto px-3 py-6 space-y-5">
      <div className="bg-white border border-[#e2e8f0] rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-[#0f172a] flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-[#f85606]" />
              পণ্য রিটার্ন ও রিফান্ড সেন্টার (Product Return Portal)
            </h1>
            <p className="text-xs text-[#64748b] mt-1">
              রিটার্নযোগ্য পণ্যের সময়সীমার মধ্যে আপনার অর্ডার নম্বর ও মোবাইল/ইমেইল দিয়ে রিটার্ন ঠিকানা দেখুন এবং আবেদন করুন।
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/track-order')}
            className="text-xs font-bold text-[#f85606] hover:underline"
          >
            অর্ডার ট্র্যাক করুন →
          </button>
        </div>

        <form onSubmit={handleSearch} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
          <div className="sm:col-span-5">
            <label className="block font-semibold text-[#475569] mb-1">অর্ডার নম্বর *</label>
            <input
              type="text"
              required
              placeholder="যেমন: ORD-20261126-1234"
              value={orderNumber}
              onChange={(e) => setOrderNumber(e.target.value)}
              className="w-full px-3 py-2.5 border border-[#cbd5e1] rounded-lg focus:outline-none focus:border-[#f85606]"
            />
          </div>
          <div className="sm:col-span-5">
            <label className="block font-semibold text-[#475569] mb-1">অর্ডারের মোবাইল নম্বর বা ইমেইল *</label>
            <input
              type="text"
              required
              placeholder="যেমন: 017XXXXXXXX"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              className="w-full px-3 py-2.5 border border-[#cbd5e1] rounded-lg focus:outline-none focus:border-[#f85606]"
            />
          </div>
          <div className="sm:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 bg-[#0f172a] hover:bg-[#1e293b] text-white font-bold rounded-lg flex items-center justify-center gap-1.5"
            >
              <Search className="w-4 h-4" />
              {loading ? 'খুঁজছে...' : 'যাচাই করুন'}
            </button>
          </div>
        </form>

        {lookupError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{lookupError}</span>
          </div>
        )}
      </div>

      {lookup && (
        <div className="space-y-4">
          {/* Warehouse Location & Courier Payer Info Card */}
          <div className="bg-white border border-[#e2e8f0] rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#f1f5f9]">
              <div>
                <div className="text-xs text-[#64748b]">অর্ডার নম্বর</div>
                <div className="text-base font-extrabold text-[#0f172a] font-mono">
                  {lookup.order.order_number} · {identity.currency_symbol}
                  {Number(lookup.order.total_amount).toLocaleString()}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {lookup.canReturn ? (
                  <span className="px-3 py-1 bg-emerald-100 text-emerald-800 rounded-full text-xs font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    রিটার্নযোগ্য (আরও {lookup.daysRemaining} দিন বাকি)
                  </span>
                ) : lookup.existingReturn ? (
                  <span className="px-3 py-1 bg-blue-100 text-blue-800 rounded-full text-xs font-bold uppercase">
                    রিটার্ন স্ট্যাটাস: {lookup.existingReturn.status}
                  </span>
                ) : (
                  <span className="px-3 py-1 bg-red-100 text-red-700 rounded-full text-xs font-bold">
                    রিটার্ন সময়সীমা শেষ অথবা প্রযোজ্য নয়
                  </span>
                )}
              </div>
            </div>

            {/* Warehouse Address & Shipping Fee Rule */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-[#f8fafc] border border-[#cbd5e1] space-y-1.5">
                <div className="font-bold text-[#0f172a] flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-[#f85606]" />
                  পণ্য পাঠানোর ঠিকানা (Return Warehouse Location)
                </div>
                <p className="text-[#334155] leading-relaxed font-medium">
                  {lookup.returnWarehouseAddress}
                </p>
              </div>

              <div
                className={`p-3.5 rounded-xl border space-y-1.5 ${
                  lookup.shippingPayer === 'merchant'
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-amber-50 border-amber-200'
                }`}
              >
                <div className="font-bold text-[#0f172a] flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-[#f85606]" />
                  রিটার্ন কুরিয়ার খরচ নীতি (Courier Charge Policy)
                </div>
                {lookup.shippingPayer === 'merchant' ? (
                  <p className="text-emerald-800 font-semibold leading-relaxed">
                    ✓ এই পণ্যের রিটার্ন কুরিয়ার খরচ <strong>শপ/অ্যাডমিন নিজেই বহন করবে</strong>। কন্ডিশন বা রেগুলার কুরিয়ারে পাঠিয়ে রশিদ/ট্র্যাকিং নম্বর দিন।
                  </p>
                ) : (
                  <p className="text-amber-900 font-semibold leading-relaxed">
                    ℹ️ এই পণ্যের রিটার্ন কুরিয়ার খরচ <strong>কাস্টমারকে নিজের খরচে</strong> কুরিয়ার করে পাঠাতে হবে।
                  </p>
                )}
              </div>
            </div>

            {/* Order Items Return Policy Breakdown */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-[#0f172a] flex items-center gap-1.5">
                <Package className="w-4 h-4 text-[#64748b]" />
                অর্ডারের পণ্যসমূহ ও রিটার্ন যোগ্যতা
              </div>
              <div className="divide-y divide-[#f1f5f9] border rounded-lg">
                {lookup.items.map((it) => (
                  <div key={it.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold text-[#0f172a]">
                        {it.title_snapshot} × {it.quantity}
                      </div>
                      <div className="text-[11px] text-[#64748b]">
                        মূল্য: {identity.currency_symbol}
                        {Number(it.unit_price).toLocaleString()}
                      </div>
                    </div>
                    {it.is_returnable ? (
                      <span className="px-2.5 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded text-[11px] font-bold flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        {it.return_days} দিনের রিটার্ন গ্যারান্টি (
                        {it.return_shipping_payer === 'merchant' ? 'শপ খরচ বহন করবে' : 'কাস্টমার খরচ বহন করবে'})
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 bg-slate-100 text-slate-600 rounded text-[11px] font-bold">
                        রিটার্ন প্রযোজ্য নয়
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Existing Return Status OR New Return Submission Form */}
          {lookup.existingReturn ? (
            <div className="bg-white border border-blue-200 rounded-xl p-5 shadow-sm space-y-2 text-xs">
              <h2 className="text-sm font-extrabold text-[#0f172a] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-600" />
                আপনার রিটার্ন আবেদন জমা হয়েছে
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[#334155]">
                <div>
                  <strong>স্ট্যাটাস:</strong>{' '}
                  <span className="uppercase font-bold text-[#f85606]">{lookup.existingReturn.status}</span>
                </div>
                <div>
                  <strong>কারণ:</strong> {lookup.existingReturn.reason}
                </div>
                {lookup.existingReturn.return_courier_name && (
                  <div>
                    <strong>কুরিয়ার:</strong> {lookup.existingReturn.return_courier_name} (
                    <span className="font-mono">{lookup.existingReturn.return_tracking_number}</span>)
                  </div>
                )}
                {lookup.existingReturn.refund_method && (
                  <div>
                    <strong>রিফান্ড মাধ্যম:</strong>{' '}
                    <span className="uppercase">{lookup.existingReturn.refund_method}</span> —{' '}
                    <span className="font-mono font-bold">{lookup.existingReturn.refund_account_number}</span>
                  </div>
                )}
              </div>
            </div>
          ) : lookup.canReturn ? (
            <form onSubmit={submitReturn} className="bg-white border border-[#e2e8f0] rounded-xl p-5 shadow-sm space-y-4 text-xs">
              <h2 className="text-sm font-extrabold text-[#0f172a] flex items-center gap-2">
                <Wallet className="w-4 h-4 text-[#f85606]" />
                রিটার্ন কুরিয়ার ও রিফান্ড তথ্য ফর্ম পূরণ করুন
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#475569] mb-1">রিটার্নের কারণ *</label>
                  <select
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg bg-white"
                  >
                    <option value="Damaged or Defective Item">পণ্য ভাঙা বা নষ্ট ছিল (Damaged / Defective)</option>
                    <option value="Wrong Product Sent">ভুল পণ্য পাঠানো হয়েছে (Wrong Item)</option>
                    <option value="Size or Color Mismatch">সাইজ বা কালার মিলেনি (Size / Color Issue)</option>
                    <option value="Missing Accessories">অংশ বা অ্যাক্সেসরিজ কম ছিল</option>
                    <option value="Not Satisfied with Quality">মান অনুযায়ী পছন্দ হয়নি</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#475569] mb-1">আপনি কোন কুরিয়ারে পাঠিয়েছেন / পাঠাবেন?</label>
                  <input
                    type="text"
                    placeholder="যেমন: Steadfast, Pathao, RedX, Sundarban"
                    value={returnCourierName}
                    onChange={(e) => setReturnCourierName(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#475569] mb-1">রিটার্ন কুরিয়ার ট্র্যাকিং নম্বর (Parcel ID)</label>
                  <input
                    type="text"
                    placeholder="কুরিয়ার স্লিপের ট্র্যাকিং/রশিদ নম্বর লিখুন"
                    value={returnTrackingNumber}
                    onChange={(e) => setReturnTrackingNumber(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg font-mono"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-[#475569] mb-1">রিফান্ড মাধ্যম *</label>
                    <select
                      value={refundMethod}
                      onChange={(e) => setRefundMethod(e.target.value)}
                      className="w-full px-2.5 py-2 border rounded-lg bg-white"
                    >
                      <option value="bkash">bKash</option>
                      <option value="nagad">Nagad</option>
                      <option value="rocket">Rocket</option>
                      <option value="bank">Bank Transfer</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#475569] mb-1">অ্যাকাউন্ট / মোবাইল নম্বর *</label>
                    <input
                      type="text"
                      required
                      placeholder="01XXXXXXXXX"
                      value={refundAccountNumber}
                      onChange={(e) => setRefundAccountNumber(e.target.value)}
                      className="w-full px-2.5 py-2 border rounded-lg font-mono"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#475569] mb-1">বিস্তারিত মন্তব্য (Optional)</label>
                <textarea
                  rows={2}
                  placeholder="সমস্যার বিস্তারিত বর্ণনা দিন..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto px-8 py-2.5 bg-[#f85606] hover:bg-[#d94802] text-white font-extrabold rounded-lg shadow transition-all disabled:opacity-50"
              >
                {submitting ? 'সাবমিট হচ্ছে...' : 'রিটার্ন আবেদন জমা দিন'}
              </button>
            </form>
          ) : null}
        </div>
      )}
    </div>
  );
};
