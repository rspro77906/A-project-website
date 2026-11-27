import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Bell, Check, Copy, Gift, Sparkles, Tag, Volume2 } from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import { apiFetch } from '../../lib/apiClient.ts';

export interface PublicNotificationItem {
  id: string;
  title: string;
  body: string;
  image_url?: string | null;
  link?: string | null;
  coupon_code?: string | null;
  coupon_discount_type?: 'percent' | 'fixed' | 'free_gift' | string | null;
  coupon_discount_value?: number | null;
  coupon_usage_limit?: number | null;
  required_product_id?: string | null;
  free_gift_product_id?: string | null;
  required_product?: { id: string; title_en: string; slug: string; primary_image?: string | null } | null;
  free_gift_product?: { id: string; title_en: string; slug: string; primary_image?: string | null } | null;
  target_products?: { id: string; title_en: string; slug: string; primary_image?: string | null }[];
  created_at: string;
}

const SEEN_STORAGE_KEY = 'public_notif_last_seen_at';

function getLastSeenAt(): number {
  try {
    return Number(localStorage.getItem(SEEN_STORAGE_KEY) || '0');
  } catch {
    return 0;
  }
}

function markAllPublicSeen() {
  try {
    localStorage.setItem(SEEN_STORAGE_KEY, String(Date.now()));
  } catch {
    // ignore
  }
}

export const PublicNotificationBell: React.FC = () => {
  const { user, notifications: userNotifs, unreadNotifCount, refreshNotifications, navigate, showToast } = useStore();
  const [open, setOpen] = useState(false);
  const [publicNotifs, setPublicNotifs] = useState<PublicNotificationItem[]>([]);
  const [lastSeenAt, setLastSeenAt] = useState<number>(() => getLastSeenAt());
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const loadPublic = useCallback(async () => {
    try {
      const res = await apiFetch<{ notifications: PublicNotificationItem[] }>('/notifications/public');
      setPublicNotifs(res.notifications || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadPublic();

    // Listen to WebSocket broadcast events from StoreContext
    const onWsBroadcast = (e: Event) => {
      const payload = (e as CustomEvent<PublicNotificationItem>).detail;
      if (payload?.id) {
        setPublicNotifs((prev) =>
          prev.some((x) => x.id === payload.id) ? prev : [payload, ...prev].slice(0, 20)
        );
      }
      loadPublic();
    };
    window.addEventListener('store:broadcast_received', onWsBroadcast);

    // Redundant SSE fallback listener so instant notifications work everywhere
    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/v1/events');
      es.onmessage = (ev) => {
        try {
          const pkt = JSON.parse(ev.data) as { event: string; payload: PublicNotificationItem };
          if (pkt.event === 'notification:broadcast' && pkt.payload?.id) {
            setPublicNotifs((prev) =>
              prev.some((x) => x.id === pkt.payload.id) ? prev : [pkt.payload, ...prev].slice(0, 20)
            );
            loadPublic();
          }
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore SSE error
    }

    return () => {
      window.removeEventListener('store:broadcast_received', onWsBroadcast);
      es?.close();
    };
  }, [loadPublic]);

  const unreadPublicCount = publicNotifs.filter((n) => new Date(n.created_at).getTime() > lastSeenAt).length;
  const totalUnread = unreadPublicCount + (user ? unreadNotifCount : 0);

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      markAllPublicSeen();
      setLastSeenAt(Date.now());
    }
  };

  const applyCouponAndGo = (n: PublicNotificationItem) => {
    if (n.coupon_code) {
      try {
        sessionStorage.setItem('pending_voucher', n.coupon_code);
        navigator.clipboard?.writeText(n.coupon_code).catch(() => {});
      } catch {
        // ignore
      }
      setCopiedCode(n.coupon_code);
      showToast(`কুপন ${n.coupon_code} কপি ও অ্যাক্টিভ হয়েছে!`, 'success');
    }
    setOpen(false);
    if (n.required_product?.slug) {
      navigate(`/products/${n.required_product.slug}${n.coupon_code ? `?voucher=${encodeURIComponent(n.coupon_code)}` : ''}`);
    } else if (n.target_products && n.target_products.length === 1) {
      navigate(`/products/${n.target_products[0].slug}${n.coupon_code ? `?voucher=${encodeURIComponent(n.coupon_code)}` : ''}`);
    } else {
      navigate(n.link || '/notifications');
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={handleToggle}
        className="relative p-1.5 text-[var(--text-primary)] hover:text-[var(--brand-primary)] transition-colors"
        aria-label="Store Notifications"
      >
        <Bell className="w-5 h-5" />
        {totalUnread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#ff330c] text-white text-[10px] font-extrabold flex items-center justify-center shadow animate-pulse">
            {totalUnread > 9 ? '9+' : totalUnread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-[#e2e8f0] rounded-xl shadow-2xl z-50 overflow-hidden">
          <div className="px-3.5 py-2.5 bg-[#0f172a] text-white flex items-center justify-between">
            <span className="font-bold text-xs flex items-center gap-1.5">
              <Volume2 className="w-4 h-4 text-[#f85606]" />
              লাইভ নোটিফিকেশন ও অফার (সর্বশেষ ২০টি)
            </span>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate('/notifications');
              }}
              className="text-[11px] font-bold text-[#fb923c] hover:underline"
            >
              সব দেখুন →
            </button>
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-[#f1f5f9]">
            {user && userNotifs.length > 0 && (
              <div className="bg-[#fff7f2]/60">
                <div className="px-3 py-1.5 text-[10px] font-bold uppercase text-[#9a3412] tracking-wider">
                  আপনার অ্যাকাউন্ট আপডেট
                </div>
                {userNotifs.slice(0, 3).map((un) => (
                  <button
                    key={un.id}
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/notifications/${un.id}/read`, { method: 'PATCH' }).catch(() => {});
                      refreshNotifications();
                      setOpen(false);
                      if (un.link) navigate(un.link);
                    }}
                    className={`w-full text-left px-3.5 py-2 hover:bg-[#fff7f2] ${!un.is_read ? 'font-semibold' : ''}`}
                  >
                    <div className="text-xs text-[#0f172a]">{un.title}</div>
                    <div className="text-[11px] text-[#64748b] line-clamp-1">{un.body}</div>
                  </button>
                ))}
              </div>
            )}

            {publicNotifs.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#64748b]">
                এখনো কোনো ব্রডকাস্ট নোটিফিকেশন আসেনি।
              </div>
            ) : (
              publicNotifs.slice(0, 8).map((n) => (
                <div key={n.id} className="p-3 hover:bg-[#f8fafc] transition-colors space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-bold text-[#0f172a] leading-snug">{n.title}</div>
                    <span className="text-[10px] text-[#94a3b8] shrink-0">
                      {new Date(n.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#475569] line-clamp-2">{n.body}</p>

                  {n.coupon_code && (
                    <div className="p-2 rounded-lg bg-[#fff7f2] border border-[#fed7aa] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#9a3412]">
                          {n.coupon_discount_type === 'free_gift' ? (
                            <Gift className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <Tag className="w-3.5 h-3.5 text-[#f85606] shrink-0" />
                          )}
                          <span className="font-mono text-[#f85606]">{n.coupon_code}</span>
                          {n.coupon_discount_type === 'free_gift' ? (
                            <span className="text-emerald-700 truncate">· ফ্রি গিফট!</span>
                          ) : n.coupon_discount_type === 'percent' ? (
                            <span>· {n.coupon_discount_value}% ছাড়</span>
                          ) : (
                            <span>· ৳{n.coupon_discount_value} ছাড়</span>
                          )}
                        </div>
                        {n.coupon_usage_limit && (
                          <div className="text-[10px] text-[#7c2d12]">
                            প্রথম {n.coupon_usage_limit} জন ব্যবহার করতে পারবেন
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => applyCouponAndGo(n)}
                        className="px-2.5 py-1 bg-[#f85606] hover:bg-[#d94802] text-white text-[10px] font-bold rounded shrink-0 flex items-center gap-1"
                      >
                        {copiedCode === n.coupon_code ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        ব্যবহার করুন
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              navigate('/notifications');
            }}
            className="w-full py-2.5 bg-[#f8fafc] hover:bg-[#f1f5f9] text-[#0f172a] font-bold text-xs border-t border-[#e2e8f0] flex items-center justify-center gap-1"
          >
            সকল ২০টি নোটিফিকেশন ও অফার দেখুন <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

export const StoreNotificationsPage: React.FC = () => {
  const { navigate, showToast } = useStore();
  const [items, setItems] = useState<PublicNotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ notifications: PublicNotificationItem[] }>('/notifications/public');
      setItems(res.notifications || []);
      markAllPublicSeen();
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const onRealtime = () => load();
    window.addEventListener('store:broadcast_received', onRealtime);
    return () => window.removeEventListener('store:broadcast_received', onRealtime);
  }, [load]);

  const claimOffer = (n: PublicNotificationItem) => {
    if (n.coupon_code) {
      try {
        sessionStorage.setItem('pending_voucher', n.coupon_code);
        navigator.clipboard?.writeText(n.coupon_code).catch(() => {});
      } catch {
        // ignore
      }
      setCopiedId(n.id);
      showToast(`কুপন কোড ${n.coupon_code} কপি ও অ্যাক্টিভ হয়েছে!`, 'success');
    }
    if (n.required_product?.slug) {
      navigate(`/products/${n.required_product.slug}${n.coupon_code ? `?voucher=${encodeURIComponent(n.coupon_code)}` : ''}`);
    } else if (n.target_products && n.target_products.length === 1) {
      navigate(`/products/${n.target_products[0].slug}${n.coupon_code ? `?voucher=${encodeURIComponent(n.coupon_code)}` : ''}`);
    } else if (n.link) {
      navigate(n.link);
    } else {
      navigate('/catalog');
    }
  };

  return (
    <div className="max-w-[920px] mx-auto px-3 py-6 space-y-4">
      <div className="bg-white border border-[#e2e8f0] rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold text-[#0f172a] flex items-center gap-2">
            <Bell className="w-5 h-5 text-[#f85606]" />
            স্টোর নোটিফিকেশন ও এক্সক্লুসিভ অফার সেন্টার
          </h1>
          <p className="text-xs text-[#64748b] mt-0.5">
            অ্যাডমিন প্যানেল থেকে পাঠানো সর্বশেষ ২০টি লাইভ নোটিফিকেশন, কুপন ও ফ্রি গিফট অফার এখানে সাথে সাথে দেখা যাবে।
          </p>
        </div>
        <span className="px-3 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-full text-xs font-bold flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
          Live Instant Sync ON
        </span>
      </div>

      {loading ? (
        <div className="bg-white rounded-xl p-8 text-center text-xs text-[#64748b]">লোড হচ্ছে...</div>
      ) : items.length === 0 ? (
        <div className="bg-white border border-[#e2e8f0] rounded-xl p-10 text-center space-y-2">
          <Bell className="w-10 h-10 text-[#cbd5e1] mx-auto" />
          <div className="text-sm font-bold text-[#0f172a]">কোনো নোটিফিকেশন পাওয়া যায়নি</div>
          <p className="text-xs text-[#64748b]">নতুন কোনো অফার বা ঘোষণা এলে সাথে সাথেই এখানে দেখতে পাবেন।</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((n, idx) => (
            <div
              key={n.id}
              className="bg-white border border-[#e2e8f0] hover:border-[#f85606] rounded-xl p-4 sm:p-5 shadow-sm transition-all space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-[#fff7f2] text-[#f85606] font-extrabold text-xs flex items-center justify-center border border-[#fed7aa]">
                    {idx + 1}
                  </span>
                  <h2 className="text-sm sm:text-base font-extrabold text-[#0f172a]">{n.title}</h2>
                </div>
                <span className="text-[11px] text-[#64748b] bg-[#f8fafc] px-2.5 py-0.5 rounded border border-[#e2e8f0]">
                  {new Date(n.created_at).toLocaleString()}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">{n.body}</p>

              {n.coupon_code && (
                <div className="p-3.5 rounded-xl bg-gradient-to-r from-[#fff7f2] to-[#fffaf5] border border-[#fed7aa] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {n.coupon_discount_type === 'free_gift' ? (
                          <span className="px-2 py-0.5 bg-emerald-600 text-white text-[11px] font-bold rounded flex items-center gap-1">
                            <Gift className="w-3.5 h-3.5" /> Buy 1 Get 1 Free Gift
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 bg-[#f85606] text-white text-[11px] font-bold rounded flex items-center gap-1">
                            <Sparkles className="w-3.5 h-3.5" />
                            {n.coupon_discount_type === 'percent'
                              ? `${n.coupon_discount_value}% ডিসকাউন্ট`
                              : `৳${n.coupon_discount_value} ছাড়`}
                          </span>
                        )}
                        <span className="px-2.5 py-0.5 bg-white border-2 border-dashed border-[#f85606] text-[#f85606] font-mono font-black text-sm rounded">
                          {n.coupon_code}
                        </span>
                      </div>

                      {n.coupon_usage_limit && (
                        <div className="text-[11px] font-semibold text-[#9a3412]">
                          ⚡ সীমিত অফার: প্রথম {n.coupon_usage_limit} জন কাস্টমার এই কুপন ব্যবহার করতে পারবেন।
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => claimOffer(n)}
                      className="px-4 py-2 bg-[#f85606] hover:bg-[#d94802] text-white text-xs font-extrabold rounded-lg flex items-center gap-1.5 shadow"
                    >
                      {copiedId === n.id ? <Check className="w-4 h-4" /> : <Tag className="w-4 h-4" />}
                      কুপন ব্যবহার ও পণ্য দেখুন
                    </button>
                  </div>

                  {/* BOGO Details */}
                  {n.coupon_discount_type === 'free_gift' && (n.required_product || n.free_gift_product) && (
                    <div className="pt-2 border-t border-[#fed7aa] grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {n.required_product && (
                        <div className="p-2 bg-white rounded-lg border border-[#e2e8f0] flex items-center gap-2">
                          <span className="text-[10px] font-bold px-1.5 py-0.5 bg-slate-100 text-slate-700 rounded">কিনতে হবে</span>
                          <span className="font-bold truncate">{n.required_product.title_en}</span>
                        </div>
                      )}
                      {n.free_gift_product && (
                        <div className="p-2 bg-emerald-50 rounded-lg border border-emerald-200 flex items-center gap-2">
                          <span className="text-[10px] font-bold px-1.5 py-0.5 bg-emerald-600 text-white rounded">সম্পূর্ণ ফ্রি (৳0)</span>
                          <span className="font-bold text-emerald-900 truncate">{n.free_gift_product.title_en}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Scoped Discount Products */}
                  {n.target_products && n.target_products.length > 0 && (
                    <div className="pt-2 border-t border-[#fed7aa] flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="font-semibold text-[#9a3412]">প্রযোজ্য পণ্য:</span>
                      {n.target_products.map((tp) => (
                        <button
                          key={tp.id}
                          type="button"
                          onClick={() => {
                            if (n.coupon_code) sessionStorage.setItem('pending_voucher', n.coupon_code);
                            navigate(`/products/${tp.slug}${n.coupon_code ? `?voucher=${encodeURIComponent(n.coupon_code)}` : ''}`);
                          }}
                          className="px-2 py-0.5 bg-white border border-[#fdba74] hover:border-[#f85606] rounded text-[#0f172a] font-semibold"
                        >
                          {tp.title_en}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {!n.coupon_code && n.link && (
                <button
                  type="button"
                  onClick={() => navigate(n.link!)}
                  className="text-xs font-bold text-[#f85606] hover:underline flex items-center gap-1"
                >
                  বিস্তারিত দেখুন <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
