import React, { useEffect, useState } from 'react';
import { PackageSearch, RotateCcw, Zap } from 'lucide-react';
import { ProductCard } from '../../components/shared/ProductCard.tsx';
import { SmartImage } from '../../components/shared/SmartImage.tsx';
import { useStore } from '../../context/StoreContext.tsx';
import { apiFetch } from '../../lib/apiClient.ts';
import type { ProductSummary } from '../../types/store.ts';

export const FlashSalePage: React.FC = () => {
  const [sales, setSales] = useState<{ id: string; title: string; start_time: string; end_time: string }[]>([]);
  const [items, setItems] = useState<(ProductSummary & { flash_sale_id: string; flash_price: string; stock_limit: number; sold_count: number })[]>([]);
  const [activeSaleId, setActiveSaleId] = useState<string>('');

  useEffect(() => {
    apiFetch<{ sales: typeof sales; items: typeof items }>('/flash-sales/active').then((r) => {
      setSales(r.sales || []);
      setItems(r.items || []);
      if (r.sales.length > 0) setActiveSaleId(r.sales[0].id);
    });
  }, []);

  const filtered = activeSaleId ? items.filter((i) => i.flash_sale_id === activeSaleId) : items;

  return (
    <div className="max-w-[1188px] mx-auto px-3 py-5 space-y-4">
      <div className="bg-gradient-to-r from-[#ff330c] to-[#f85606] text-white p-5 rounded flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Zap className="w-6 h-6" />
          <div>
            <h1 className="text-xl font-extrabold">Flash Sale</h1>
            <p className="text-xs opacity-90">Limited-time deals with atomic stock guarantees.</p>
          </div>
        </div>
      </div>

      {sales.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {sales.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setActiveSaleId(s.id)}
              className={`px-4 py-2 rounded text-xs font-bold shrink-0 border ${
                activeSaleId === s.id
                  ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                  : 'bg-white text-[#212121] border-[#eff0f5]'
              }`}
            >
              {s.title}
            </button>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#eff0f5] rounded p-12 text-center text-xs text-[#757575]">
          No active flash sale items right now.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
          {filtered.map((item) => (
            <ProductCard key={item.id} product={{ ...item, discount_price: item.flash_price }} />
          ))}
        </div>
      )}
    </div>
  );
};

export const ComparePage: React.FC = () => {
  const { compareList, toggleCompare, identity, navigate, addToCart } = useStore();

  return (
    <div className="max-w-[1188px] mx-auto px-3 py-5">
      <h1 className="text-xl font-bold text-[#212121] mb-4">Compare Products ({compareList.length}/4)</h1>
      {compareList.length === 0 ? (
        <div className="bg-white border border-[#eff0f5] rounded p-12 text-center">
          <p className="text-xs text-[#757575]">Click the Compare icon on any product card to compare up to 4 items side by side.</p>
          <button
            type="button"
            onClick={() => navigate('/catalog')}
            className="mt-4 px-5 py-2 bg-[var(--brand-primary)] text-white text-xs font-bold rounded"
          >
            Browse Products
          </button>
        </div>
      ) : (
        <div className="bg-white border border-[#eff0f5] rounded overflow-x-auto">
          <table className="w-full text-xs">
            <tbody>
              <tr className="border-b border-[#eff0f5]">
                <th className="p-3 text-left bg-[#fafafa] w-40">Product</th>
                {compareList.map((p) => (
                  <td key={p.id} className="p-3 min-w-[200px] border-l border-[#eff0f5] align-top">
                    <div className="w-28 h-28 mx-auto bg-[#f5f5f5] rounded overflow-hidden mb-2">
                      <SmartImage primaryUrl={p.primary_image} backupUrl={p.backup_image} alt={p.title_en} />
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate(`/products/${p.slug}`)}
                      className="font-bold text-[#212121] hover:text-[var(--brand-primary)] text-left"
                    >
                      {p.title_en}
                    </button>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        onClick={() => addToCart(p)}
                        className="px-2.5 py-1 bg-[var(--brand-primary)] text-white rounded text-[11px] font-semibold"
                      >
                        Add to Cart
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleCompare(p)}
                        className="px-2 py-1 border rounded text-[11px] text-[#757575]"
                      >
                        Remove
                      </button>
                    </div>
                  </td>
                ))}
              </tr>
              <tr className="border-b border-[#eff0f5]">
                <th className="p-3 text-left bg-[#fafafa]">Price</th>
                {compareList.map((p) => (
                  <td key={p.id} className="p-3 border-l border-[#eff0f5] font-bold text-[var(--brand-primary)] tabular-nums">
                    {identity.currency_symbol}
                    {Number(p.discount_price || p.base_price).toLocaleString()}
                  </td>
                ))}
              </tr>
              <tr className="border-b border-[#eff0f5]">
                <th className="p-3 text-left bg-[#fafafa]">Rating</th>
                {compareList.map((p) => (
                  <td key={p.id} className="p-3 border-l border-[#eff0f5]">
                    {p.rating_avg} ★ ({p.rating_count} reviews)
                  </td>
                ))}
              </tr>
              <tr className="border-b border-[#eff0f5]">
                <th className="p-3 text-left bg-[#fafafa]">COD / Delivery</th>
                {compareList.map((p) => (
                  <td key={p.id} className="p-3 border-l border-[#eff0f5]">
                    {p.is_free_delivery ? 'Free Delivery' : 'Standard Fee'} · {p.is_cod_available ? 'COD Available' : 'Prepaid'}
                  </td>
                ))}
              </tr>
              <tr>
                <th className="p-3 text-left bg-[#fafafa]">Shipped From</th>
                {compareList.map((p) => (
                  <td key={p.id} className="p-3 border-l border-[#eff0f5]">
                    {p.shipped_from}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const TrackOrderPage: React.FC = () => {
  const { identity, navigate } = useStore();
  const [orderNumber, setOrderNumber] = useState('');
  const [contact, setContact] = useState('');
  const [result, setResult] = useState<{
    order: { order_number: string; order_status: string; payment_status: string; total_amount: string; created_at: string };
    items?: {
      title_snapshot: string;
      variant_snapshot?: string;
      unit_price: string;
      quantity: number;
      is_free_gift?: boolean;
      gift_note?: string | null;
    }[];
    history: { status: string; note: string; created_at: string }[];
    courier: { courier_name: string; tracking_code: string; courier_status: string } | null;
  } | null>(null);
  const [error, setError] = useState('');

  const submitTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setResult(null);
    try {
      const res = await apiFetch<typeof result>(
        `/orders/track?orderNumber=${encodeURIComponent(orderNumber)}&contact=${encodeURIComponent(contact)}`
      );
      setResult(res);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="max-w-xl mx-auto px-3 py-8">
      <div className="bg-white border border-[#eff0f5] rounded p-6 space-y-4">
        <div className="flex items-center gap-2">
          <PackageSearch className="w-5 h-5 text-[var(--brand-primary)]" />
          <h1 className="text-lg font-bold text-[#212121]">Track Your Order</h1>
        </div>
        <form onSubmit={submitTrack} className="space-y-3">
          <input
            type="text"
            required
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value)}
            placeholder="Order Number (e.g. ORD-20261125-1234)"
            className="w-full px-3 py-2 text-xs border border-[#eff0f5] rounded font-mono"
          />
          <input
            type="text"
            required
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            placeholder="Phone Number or Email used for order"
            className="w-full px-3 py-2 text-xs border border-[#eff0f5] rounded"
          />
          <button type="submit" className="w-full py-2.5 bg-[var(--brand-primary)] text-white text-xs font-bold rounded">
            TRACK ORDER
          </button>
        </form>

        {error && <div className="p-3 bg-[#fee2e2] text-[#b91c1c] text-xs rounded">{error}</div>}

        {result && (
          <div className="pt-4 border-t border-[#eff0f5] space-y-3 text-xs">
            <div className="flex justify-between font-bold">
              <span>{result.order.order_number}</span>
              <span className="text-[var(--brand-primary)] uppercase">{result.order.order_status}</span>
            </div>
            <div className="text-[#757575]">
              Total: {identity.currency_symbol}
              {Number(result.order.total_amount).toLocaleString()} · Payment: {result.order.payment_status}
            </div>
            {result.courier && (
              <div className="p-2.5 bg-[#f8fafc] border border-[#e2e8f0] rounded">
                Courier: <strong>{result.courier.courier_name.toUpperCase()}</strong> · Tracking:{' '}
                <span className="font-mono">{result.courier.tracking_code}</span> ({result.courier.courier_status})
              </div>
            )}
            {Array.isArray(result.items) && result.items.length > 0 && (
              <div className="border border-[#eff0f5] rounded divide-y divide-[#eff0f5]">
                {result.items.map((it, idx) => {
                  const isGift = Boolean(it.is_free_gift) || (Number(it.unit_price) === 0 && it.title_snapshot.includes('[FREE GIFT]'));
                  return (
                    <div key={idx} className={`px-2.5 py-2 flex items-center justify-between gap-2 ${isGift ? 'bg-emerald-50/70' : ''}`}>
                      <span className="truncate font-medium">
                        {isGift && (
                          <span className="mr-1.5 px-1.5 py-0.5 bg-emerald-600 text-white text-[9px] font-extrabold rounded">
                            FREE GIFT
                          </span>
                        )}
                        {it.title_snapshot} × {it.quantity}
                      </span>
                      <span className={`font-bold tabular-nums shrink-0 ${isGift ? 'text-emerald-700' : ''}`}>
                        {isGift ? '৳0' : `${identity.currency_symbol}${(Number(it.unit_price) * it.quantity).toLocaleString()}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="space-y-2 pt-2">
              {result.history.map((h, i) => (
                <div key={i} className="flex justify-between text-[11px] border-b border-[#eff0f5] pb-1.5">
                  <div>
                    <strong className="uppercase">{h.status}</strong> — {h.note}
                  </div>
                  <span className="text-[#9e9e9e]">{new Date(h.created_at).toLocaleString()}</span>
                </div>
              ))}
            </div>
            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() =>
                  navigate(
                    `/returns?orderNumber=${encodeURIComponent(result.order.order_number)}&contact=${encodeURIComponent(contact.trim())}`
                  )
                }
                className="px-3.5 py-2 rounded border border-[#f85606] text-[#f85606] font-bold flex items-center gap-1.5 hover:bg-[#fff7f2]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                পণ্য রিটার্ন / রিফান্ড আবেদন করুন
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const CmsPage: React.FC<{ slug: string }> = ({ slug }) => {
  const { lang } = useStore();
  const [page, setPage] = useState<{ title_en: string; title_bn: string; content_html: string } | null>(null);

  useEffect(() => {
    apiFetch<{ page: typeof page }>(`/cms/pages/${slug}`).then((r) => setPage(r.page)).catch(() => setPage(null));
  }, [slug]);

  if (!page) {
    return (
      <div className="max-w-3xl mx-auto px-3 py-10 bg-white mt-4 rounded text-center text-xs text-[#757575]">
        Page not found.
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-3 py-6">
      <div className="bg-white border border-[#eff0f5] rounded p-6">
        <h1 className="text-xl font-bold text-[#212121] mb-4">
          {lang === 'bn' && page.title_bn ? page.title_bn : page.title_en}
        </h1>
        <div className="prose prose-sm max-w-none text-xs text-[#212121]" dangerouslySetInnerHTML={{ __html: page.content_html }} />
      </div>
    </div>
  );
};
