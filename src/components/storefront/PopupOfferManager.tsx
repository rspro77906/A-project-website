import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Clock, Flame, Gift, Mail, Sparkles, Tag, X } from 'lucide-react';
import { SmartImage } from '../shared/SmartImage.tsx';
import { useStore } from '../../context/StoreContext.tsx';
import { apiFetch } from '../../lib/apiClient.ts';

export interface PopupProduct {
  id: string;
  title_en: string;
  title_bn?: string;
  slug: string;
  base_price: string;
  discount_price: string | null;
  stock_total: number;
  primary_image?: string | null;
  backup_image?: string | null;
}

export interface StorePopup {
  id: string;
  title: string;
  subtitle: string;
  badge_text: string;
  cta_text: string;
  image_url: string;
  backup_url?: string | null;
  visual_style: 'offer_card' | 'editorial_split' | 'flash_dark' | 'minimal_clean' | 'neon_cyber' | 'festive_celebration' | string;
  popup_shape?: 'card' | 'circle' | 'mini_corner' | 'pill' | 'square' | 'wide_strip' | string;
  size: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | string;
  position: 'center' | 'top_left' | 'top_right' | 'bottom_left' | 'bottom_right' | 'top_banner' | 'bottom_banner' | string;
  display_page: 'all' | 'home' | 'catalog' | 'product' | 'cart_checkout' | string;
  is_live_style: boolean;
  show_email_input: boolean;
  contact_email: string;
  discount_type: 'none' | 'percent' | 'fixed' | string;
  discount_value: number;
  auto_voucher_code: string;
  trigger_delay_sec: number;
  display_duration_sec?: number;
  animation_style?: 'slide_bounce' | 'flip_card_3d' | 'pulse_glow' | 'zoom_fade' | 'zoom_pulse' | 'live_stream' | string;
  frequency_cap?: 'every_load' | 'once_per_session' | 'once_per_day' | 'max_2_times' | 'until_closed' | string;
  primary_product_id?: string | null;
  primary_product?: PopupProduct | null;
  products: PopupProduct[];
}

function checkFrequencyCapAllowed(popup: StorePopup): boolean {
  const cap = popup.frequency_cap || 'every_load';
  const id = popup.id;

  try {
    if (cap === 'until_closed') {
      if (localStorage.getItem(`popup_closed_perm_${id}`) === '1') return false;
    }
    if (cap === 'once_per_session') {
      if (sessionStorage.getItem(`popup_session_seen_${id}`) === '1') return false;
    }
    if (cap === 'once_per_day') {
      const lastSeen = Number(localStorage.getItem(`popup_day_seen_${id}`) || '0');
      if (Date.now() - lastSeen < 24 * 3600 * 1000) return false;
    }
    if (cap === 'max_2_times') {
      const count = Number(localStorage.getItem(`popup_count_${id}`) || '0');
      if (count >= 2) return false;
    }
  } catch {
    // fallback gracefully on browser storage restrictions
  }
  return true;
}

function recordPopupImpression(popup: StorePopup) {
  const cap = popup.frequency_cap || 'every_load';
  const id = popup.id;
  try {
    if (cap === 'once_per_session') {
      sessionStorage.setItem(`popup_session_seen_${id}`, '1');
    }
    if (cap === 'once_per_day') {
      localStorage.setItem(`popup_day_seen_${id}`, String(Date.now()));
    }
    if (cap === 'max_2_times') {
      const count = Number(localStorage.getItem(`popup_count_${id}`) || '0');
      localStorage.setItem(`popup_count_${id}`, String(count + 1));
    }
  } catch {
    // ignore
  }
}

function recordPopupDismissed(popup: StorePopup) {
  const id = popup.id;
  try {
    sessionStorage.setItem(`popup_dismissed_${id}`, '1');
    if (popup.frequency_cap === 'until_closed') {
      localStorage.setItem(`popup_closed_perm_${id}`, '1');
    }
  } catch {
    // ignore
  }
}

function matchesPage(displayPage: string, pathname: string): boolean {
  if (!displayPage || displayPage === 'all') return true;
  if (displayPage === 'home') return pathname === '/';
  if (displayPage === 'catalog') {
    return pathname === '/catalog' || pathname.startsWith('/category/') || pathname === '/flash-sale';
  }
  if (displayPage === 'product') return pathname.startsWith('/products/');
  if (displayPage === 'cart_checkout') return pathname === '/cart' || pathname === '/checkout';
  return true;
}

export const PopupOfferManager: React.FC = () => {
  const { currentPath, navigate, showToast } = useStore();
  const [popups, setPopups] = useState<StorePopup[]>([]);
  const [sessionDismissed, setSessionDismissed] = useState<string[]>([]);
  const [visiblePopupId, setVisiblePopupId] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const [submittingEmail, setSubmittingEmail] = useState(false);
  const [unlockedCode, setUnlockedCode] = useState('');

  const pathname = currentPath.split('?')[0] || '/';

  useEffect(() => {
    apiFetch<{ popups: StorePopup[] }>('/popups')
      .then((res) => setPopups(res.popups || []))
      .catch(() => {});
  }, [pathname]);

  const candidatePopup = useMemo(() => {
    return (
      popups.find((p) => {
        if (sessionDismissed.includes(p.id)) return false;
        try {
          if (sessionStorage.getItem(`popup_dismissed_${p.id}`) === '1') return false;
        } catch {
          // ignore
        }
        if (!checkFrequencyCapAllowed(p)) return false;
        return matchesPage(p.display_page, pathname);
      }) || null
    );
  }, [popups, sessionDismissed, pathname]);

  const dismissPopup = useCallback((popupObj: StorePopup) => {
    recordPopupDismissed(popupObj);
    setSessionDismissed((prev) => (prev.includes(popupObj.id) ? prev : [...prev, popupObj.id]));
    setVisiblePopupId(null);
    setRemainingSec(null);
  }, []);

  useEffect(() => {
    setVisiblePopupId(null);
    setRemainingSec(null);
    setUnlockedCode('');
    setEmailInput('');
    if (!candidatePopup) return;
    const delayMs = Math.max(0, Number(candidatePopup.trigger_delay_sec ?? 2)) * 1000;
    const timer = window.setTimeout(() => {
      setVisiblePopupId(candidatePopup.id);
      recordPopupImpression(candidatePopup);
      const dur = Math.max(0, Number(candidatePopup.display_duration_sec || 0));
      setRemainingSec(dur > 0 ? dur : null);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [candidatePopup]);

  const activePopup = candidatePopup && visiblePopupId === candidatePopup.id ? candidatePopup : null;

  useEffect(() => {
    if (!activePopup) return;
    const dur = Math.max(0, Number(activePopup.display_duration_sec || 0));
    if (dur <= 0) return;

    const interval = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          window.clearInterval(interval);
          dismissPopup(activePopup);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [activePopup, dismissPopup]);

  if (!activePopup) return null;

  const dismiss = () => dismissPopup(activePopup);

  const computeOfferPrice = (p: PopupProduct) => {
    const base = Number(p.discount_price || p.base_price);
    if (activePopup.discount_type === 'percent' && activePopup.discount_value > 0) {
      return Math.max(0, Math.round(base * (1 - activePopup.discount_value / 100)));
    }
    if (activePopup.discount_type === 'fixed' && activePopup.discount_value > 0) {
      return Math.max(0, Math.round(base - activePopup.discount_value));
    }
    return base;
  };

  const applyOfferAndNavigate = (targetSlug?: string) => {
    const code = unlockedCode || activePopup.auto_voucher_code;
    if (code) {
      try {
        sessionStorage.setItem('pending_voucher', code);
      } catch {
        // ignore
      }
      showToast(`কুপন কোড ${code} যুক্ত হয়েছে! এটি চেকআউটে স্বয়ংক্রিয়ভাবে প্রযোজ্য হবে।`, 'success');
    }
    dismiss();
    if (targetSlug) {
      navigate(`/products/${targetSlug}${code ? `?voucher=${encodeURIComponent(code)}` : ''}`);
    } else if (activePopup.primary_product) {
      navigate(`/products/${activePopup.primary_product.slug}${code ? `?voucher=${encodeURIComponent(code)}` : ''}`);
    } else if (activePopup.products && activePopup.products.length > 0) {
      const first = activePopup.products[0];
      navigate(`/products/${first.slug}${code ? `?voucher=${encodeURIComponent(code)}` : ''}`);
    } else {
      navigate('/catalog');
    }
  };

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailInput.trim()) return;
    setSubmittingEmail(true);
    try {
      const res = await apiFetch<{ ok: boolean; voucherCode?: string }>(
        `/popups/${activePopup.id}/subscribe`,
        {
          method: 'POST',
          body: JSON.stringify({ email: emailInput.trim() }),
        }
      );
      const code = res.voucherCode || activePopup.auto_voucher_code || '';
      setUnlockedCode(code);
      if (code) {
        try {
          sessionStorage.setItem('pending_voucher', code);
        } catch {
          // ignore
        }
      }
      showToast(code ? `অফার আনলক হয়েছে! কুপন: ${code}` : 'ইমেইল সফলভাবে নিবন্ধিত হয়েছে!', 'success');
    } catch (err) {
      showToast((err as Error).message || 'অনুগ্রহ করে সঠিক ইমেইল প্রদান করুন', 'error');
    } finally {
      setSubmittingEmail(false);
    }
  };

  const shape = activePopup.popup_shape || 'card';
  const effectiveShape =
    activePopup.position === 'top_banner' || activePopup.position === 'bottom_banner'
      ? 'wide_strip'
      : shape;

  const isDark = activePopup.visual_style === 'flash_dark';
  const isMinimal = activePopup.visual_style === 'minimal_clean';
  const isNeon = activePopup.visual_style === 'neon_cyber';
  const isFestive = activePopup.visual_style === 'festive_celebration';
  const isSplit =
    activePopup.visual_style === 'editorial_split' &&
    effectiveShape === 'card' &&
    activePopup.position === 'center';

  const cardThemeClass = isNeon
    ? 'bg-slate-950 text-cyan-300 border-2 border-cyan-400 shadow-[0_0_32px_rgba(6,182,212,0.45)]'
    : isFestive
    ? 'bg-gradient-to-br from-amber-500 via-rose-600 to-purple-800 text-white border-2 border-amber-300 shadow-2xl'
    : isDark
    ? 'bg-[#0f172a] text-white border-[#334155]'
    : isMinimal
    ? 'bg-white text-[#0f172a] border-[#e2e8f0]'
    : 'bg-gradient-to-br from-[#fff7f2] via-white to-[#fffaf5] text-[#0f172a] border-[#fed7aa]';

  const animationClass =
    activePopup.animation_style === 'flip_card_3d'
      ? 'animate-flip-3d'
      : activePopup.animation_style === 'pulse_glow'
      ? 'animate-pulse-glow'
      : activePopup.animation_style === 'zoom_fade'
      ? 'animate-zoom-bounce'
      : activePopup.animation_style === 'zoom_pulse'
      ? 'animate-zoom-pulse'
      : activePopup.animation_style === 'live_stream'
      ? 'animate-zoom-pulse'
      : 'animate-slide-bounce';

  const discountLabel =
    activePopup.discount_type === 'percent' && activePopup.discount_value > 0
      ? `${activePopup.discount_value}% OFF`
      : activePopup.discount_type === 'fixed' && activePopup.discount_value > 0
      ? `৳${activePopup.discount_value} OFF`
      : '';

  const primaryProduct = activePopup.primary_product || (activePopup.products && activePopup.products[0]) || null;
  const displayImg = activePopup.image_url || primaryProduct?.primary_image || '';
  const displayBackupImg = activePopup.backup_url || primaryProduct?.backup_image || undefined;

  const containerPositionClass =
    activePopup.position === 'top_left'
      ? 'fixed top-16 sm:top-4 left-3 sm:left-4 z-[70] pointer-events-auto max-w-[calc(100vw-1.5rem)]'
      : activePopup.position === 'top_right'
      ? 'fixed top-16 sm:top-4 right-3 sm:right-4 z-[70] pointer-events-auto max-w-[calc(100vw-1.5rem)]'
      : activePopup.position === 'bottom_left'
      ? 'fixed bottom-16 lg:bottom-4 left-3 sm:left-4 z-[70] pointer-events-auto max-w-[calc(100vw-1.5rem)]'
      : activePopup.position === 'bottom_right'
      ? 'fixed bottom-16 lg:bottom-4 right-3 sm:right-4 z-[70] pointer-events-auto max-w-[calc(100vw-1.5rem)]'
      : activePopup.position === 'top_banner'
      ? 'fixed top-2 left-1/2 -translate-x-1/2 z-[70] px-3 w-full flex justify-center pointer-events-auto'
      : activePopup.position === 'bottom_banner'
      ? 'fixed bottom-16 lg:bottom-3 left-1/2 -translate-x-1/2 z-[70] px-3 w-full flex justify-center pointer-events-auto'
      : 'fixed inset-0 z-[70] bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4';

  const sizeWidthClass =
    effectiveShape === 'wide_strip'
      ? 'w-full max-w-[1188px]'
      : effectiveShape === 'mini_corner'
      ? activePopup.size === 'xs'
        ? 'w-[205px]'
        : activePopup.size === 'sm'
        ? 'w-[240px]'
        : activePopup.size === 'lg'
        ? 'w-[310px]'
        : activePopup.size === 'xl'
        ? 'w-[350px]'
        : 'w-[270px]'
      : effectiveShape === 'square'
      ? activePopup.size === 'xs'
        ? 'w-[210px]'
        : activePopup.size === 'sm'
        ? 'w-[250px]'
        : activePopup.size === 'lg'
        ? 'w-[340px]'
        : activePopup.size === 'xl'
        ? 'w-[390px]'
        : 'w-[290px]'
      : activePopup.size === 'xs'
      ? 'w-[250px]'
      : activePopup.size === 'sm'
      ? 'w-full max-w-xs sm:max-w-sm'
      : activePopup.size === 'lg'
      ? 'w-full max-w-lg sm:max-w-xl'
      : activePopup.size === 'xl'
      ? 'w-full max-w-2xl sm:max-w-3xl'
      : 'w-full max-w-md';

  const circleSizeClass =
    activePopup.size === 'xs'
      ? 'w-32 h-32'
      : activePopup.size === 'sm'
      ? 'w-36 h-36 sm:w-40 sm:h-40'
      : activePopup.size === 'lg'
      ? 'w-48 h-48 sm:w-52 sm:h-52'
      : activePopup.size === 'xl'
      ? 'w-56 h-56 sm:w-60 sm:h-60'
      : 'w-44 h-44';

  const closeBtnClass = `w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center transition-colors shadow-md ${
    isDark || isNeon || isFestive
      ? 'bg-slate-900/90 hover:bg-slate-800 text-white border border-white/25'
      : 'bg-black/75 hover:bg-black text-white'
  }`;

  const timerPill =
    remainingSec !== null && remainingSec > 0 ? (
      <span className="px-1.5 py-0.5 rounded-full bg-black/75 text-white text-[10px] font-bold tabular-nums flex items-center gap-0.5 shadow">
        <Clock className="w-2.5 h-2.5" />
        {remainingSec}s
      </span>
    ) : null;

  // 1. CIRCULAR / ROUND FLOATING BADGE SHAPE
  if (effectiveShape === 'circle') {
    return (
      <div className={containerPositionClass}>
        <div className={`relative ${circleSizeClass} ${animationClass}`}>
          {timerPill && <div className="absolute -top-1 -left-1 z-30">{timerPill}</div>}
          <button
            type="button"
            aria-label="Close offer popup"
            onClick={dismiss}
            className={`absolute -top-1 -right-1 z-30 ${closeBtnClass}`}
          >
            <X className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => applyOfferAndNavigate(primaryProduct?.slug)}
            className={`w-full h-full rounded-full overflow-hidden border-2 relative group cursor-pointer shadow-2xl flex flex-col items-center justify-end p-3 text-center ${
              isNeon
                ? 'border-cyan-400 bg-slate-950 shadow-[0_0_28px_rgba(6,182,212,0.55)]'
                : isFestive
                ? 'border-amber-300 bg-rose-700'
                : isDark
                ? 'border-slate-600 bg-slate-900'
                : 'border-[#f85606] bg-[#0f172a]'
            }`}
          >
            {displayImg && (
              <SmartImage
                primaryUrl={displayImg}
                backupUrl={displayBackupImg}
                alt={activePopup.title}
                className={`absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-110 ${
                  activePopup.is_live_style ? 'animate-ken-burns' : ''
                }`}
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/15" />
            {activePopup.is_live_style && <div className="animate-live-shimmer" />}

            <div className="relative z-10 flex flex-col items-center gap-1 px-1">
              {discountLabel && (
                <span className="px-2 py-0.5 bg-[#f85606] text-white text-[10px] font-black rounded-full shadow">
                  {discountLabel}
                </span>
              )}
              <span className="text-white font-extrabold text-[11px] sm:text-xs leading-tight line-clamp-2 drop-shadow">
                {activePopup.title}
              </span>
              {primaryProduct && (
                <span className="text-[11px] font-black text-amber-300 tabular-nums">
                  ৳{computeOfferPrice(primaryProduct).toLocaleString()}
                </span>
              )}
              <span className="mt-0.5 px-2.5 py-0.5 bg-white text-[#0f172a] text-[10px] font-extrabold rounded-full flex items-center gap-0.5 group-hover:bg-[#f85606] group-hover:text-white transition-colors">
                {activePopup.cta_text || 'Claim'}
                <ArrowRight className="w-2.5 h-2.5" />
              </span>
            </div>
          </button>
        </div>
      </div>
    );
  }

  // 2. COMPACT FLOATING PILL CAPSULE SHAPE
  if (effectiveShape === 'pill') {
    return (
      <div className={containerPositionClass}>
        <div
          className={`${cardThemeClass} ${animationClass} rounded-full border shadow-2xl px-2.5 py-2 pr-9 flex items-center gap-2.5 max-w-[92vw] sm:max-w-md relative`}
        >
          {timerPill && <div className="absolute -top-2.5 left-4 z-30">{timerPill}</div>}
          <button
            type="button"
            aria-label="Close offer popup"
            onClick={dismiss}
            className={`absolute top-1/2 -translate-y-1/2 right-2 z-30 ${closeBtnClass}`}
          >
            <X className="w-3.5 h-3.5" />
          </button>

          {displayImg && (
            <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 border border-white/30 bg-slate-900">
              <SmartImage
                primaryUrl={displayImg}
                backupUrl={displayBackupImg}
                alt={activePopup.title}
                className={`w-full h-full object-cover transition-transform duration-500 hover:scale-110 ${
                  activePopup.is_live_style ? 'animate-ken-burns' : ''
                }`}
              />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              {discountLabel && (
                <span className="px-1.5 py-0.5 bg-[#f85606] text-white text-[9px] font-black rounded-full shrink-0">
                  {discountLabel}
                </span>
              )}
              <span className="text-xs font-extrabold truncate">{activePopup.title}</span>
            </div>
            {primaryProduct ? (
              <div className="text-[10px] opacity-85 truncate tabular-nums">
                {primaryProduct.title_en} · <strong className="text-[#f85606]">৳{computeOfferPrice(primaryProduct).toLocaleString()}</strong>
              </div>
            ) : activePopup.subtitle ? (
              <div className="text-[10px] opacity-80 truncate">{activePopup.subtitle}</div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => applyOfferAndNavigate(primaryProduct?.slug)}
            className="px-3 py-1.5 bg-[#f85606] hover:bg-[#d94802] text-white text-[11px] font-extrabold rounded-full shrink-0 flex items-center gap-1 shadow"
          >
            {activePopup.cta_text || 'Claim'}
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  }

  // 3. MINI CORNER WIDGET SHAPE (Compact, non-intrusive corner box)
  if (effectiveShape === 'mini_corner') {
    return (
      <div className={containerPositionClass}>
        <div className={`${sizeWidthClass} ${cardThemeClass} ${animationClass} border rounded-xl shadow-2xl overflow-hidden relative group`}>
          <div className="absolute top-1.5 right-1.5 z-30 flex items-center gap-1">
            {timerPill}
            <button type="button" aria-label="Close offer popup" onClick={dismiss} className={closeBtnClass}>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {displayImg && (
            <div className="relative h-24 overflow-hidden bg-slate-900">
              <SmartImage
                primaryUrl={displayImg}
                backupUrl={displayBackupImg}
                alt={activePopup.title}
                className={`w-full h-full object-cover transition-transform duration-500 group-hover:scale-110 ${
                  activePopup.is_live_style ? 'animate-ken-burns' : ''
                }`}
              />
              {activePopup.is_live_style && <div className="animate-live-shimmer" />}
              {discountLabel && (
                <span className="absolute bottom-1.5 left-2 px-2 py-0.5 bg-[#f85606] text-white text-[10px] font-black rounded shadow">
                  {discountLabel}
                </span>
              )}
            </div>
          )}

          <div className="p-2.5 space-y-1.5">
            {activePopup.badge_text && (
              <div className={`text-[9px] font-extrabold uppercase tracking-wider ${isNeon ? 'text-cyan-400' : isFestive ? 'text-amber-200' : 'text-[#f85606]'}`}>
                {activePopup.badge_text}
              </div>
            )}
            <div className="text-xs font-extrabold leading-tight line-clamp-2 pr-4">{activePopup.title}</div>
            {primaryProduct && (
              <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                <span className="truncate opacity-80">{primaryProduct.title_en}</span>
                <span className="font-black text-[#f85606] shrink-0">
                  ৳{computeOfferPrice(primaryProduct).toLocaleString()}
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={() => applyOfferAndNavigate(primaryProduct?.slug)}
              className="w-full py-1.5 px-2.5 bg-[#f85606] hover:bg-[#d94802] text-white text-[11px] font-extrabold rounded-lg flex items-center justify-center gap-1"
            >
              {activePopup.cta_text || 'Claim Offer'}
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 4. SQUARE BOX SHAPE
  if (effectiveShape === 'square') {
    return (
      <div className={containerPositionClass}>
        <div
          className={`${sizeWidthClass} aspect-square ${cardThemeClass} ${animationClass} border rounded-2xl shadow-2xl overflow-hidden relative flex flex-col justify-between group`}
        >
          <div className="absolute top-2 right-2 z-30 flex items-center gap-1">
            {timerPill}
            <button type="button" aria-label="Close offer popup" onClick={dismiss} className={closeBtnClass}>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="relative h-[52%] overflow-hidden bg-slate-900 shrink-0">
            {displayImg ? (
              <SmartImage
                primaryUrl={displayImg}
                backupUrl={displayBackupImg}
                alt={activePopup.title}
                className={`w-full h-full object-cover transition-transform duration-500 group-hover:scale-110 ${
                  activePopup.is_live_style ? 'animate-ken-burns' : ''
                }`}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#f85606] to-[#0f172a] text-white font-black text-xl">
                {discountLabel || 'DEAL'}
              </div>
            )}
            {activePopup.is_live_style && <div className="animate-live-shimmer" />}
            {discountLabel && (
              <span className="absolute bottom-2 left-2 px-2.5 py-0.5 bg-[#f85606] text-white text-[10px] font-black rounded shadow">
                {discountLabel}
              </span>
            )}
          </div>

          <div className="p-3 flex-1 flex flex-col justify-between gap-1.5">
            <div>
              <div className="text-xs sm:text-sm font-extrabold leading-tight line-clamp-2">{activePopup.title}</div>
              {primaryProduct && (
                <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-sm font-black text-[#f85606]">
                    ৳{computeOfferPrice(primaryProduct).toLocaleString()}
                  </span>
                  <span className="text-[11px] line-through opacity-60">
                    ৳{Number(primaryProduct.discount_price || primaryProduct.base_price).toLocaleString()}
                  </span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => applyOfferAndNavigate(primaryProduct?.slug)}
              className="w-full py-2 bg-[#f85606] hover:bg-[#d94802] text-white text-xs font-extrabold rounded-xl flex items-center justify-center gap-1 shadow"
            >
              {activePopup.cta_text || 'Claim Offer'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 5 & 6. WIDE HORIZONTAL STRIP & STANDARD CARD SHAPE
  const innerCard = (
    <div
      className={`${sizeWidthClass} ${cardThemeClass} ${animationClass} border rounded-2xl shadow-2xl overflow-hidden relative group ${
        isSplit ? 'grid grid-cols-1 md:grid-cols-12' : ''
      }`}
    >
      <div className="absolute top-2.5 right-2.5 z-30 flex items-center gap-1.5">
        {timerPill}
        <button
          type="button"
          aria-label="Close offer popup"
          onClick={dismiss}
          className={closeBtnClass}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {effectiveShape === 'wide_strip' ? (
        <div className="p-3 sm:px-5 flex flex-wrap items-center justify-between gap-3 pr-14">
          <div className="flex items-center gap-3 min-w-0">
            {displayImg && (
              <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 relative">
                <SmartImage
                  primaryUrl={displayImg}
                  backupUrl={displayBackupImg}
                  alt={activePopup.title}
                  className={`w-full h-full object-cover transition-transform duration-500 group-hover:scale-110 ${
                    activePopup.is_live_style ? 'animate-ken-burns' : ''
                  }`}
                />
                {activePopup.is_live_style && <div className="animate-live-shimmer" />}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                {activePopup.is_live_style && (
                  <span className="px-1.5 py-0.5 bg-[#dc2626] text-white text-[10px] font-bold rounded flex items-center gap-1">
                    <span className="flex items-end gap-0.5 h-2.5">
                      <span className="w-0.5 h-2.5 bg-white animate-live-eq-1" />
                      <span className="w-0.5 h-2.5 bg-white animate-live-eq-2" />
                      <span className="w-0.5 h-2.5 bg-white animate-live-eq-3" />
                    </span>
                    LIVE
                  </span>
                )}
                {discountLabel && (
                  <span className="px-2 py-0.5 bg-[#f85606] text-white text-[10px] font-bold rounded">
                    {discountLabel}
                  </span>
                )}
                <span className="font-bold text-xs sm:text-sm truncate">{activePopup.title}</span>
              </div>
              {activePopup.subtitle && (
                <p className="text-[11px] opacity-80 truncate">{activePopup.subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activePopup.show_email_input && !unlockedCode && (
              <form onSubmit={handleSubscribe} className="flex gap-1.5">
                <input
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="Your email..."
                  className="px-2.5 py-1.5 border rounded text-xs bg-white text-[#0f172a] w-40"
                />
                <button
                  type="submit"
                  disabled={submittingEmail}
                  className="px-3 py-1.5 bg-[#0f172a] text-white text-xs font-bold rounded"
                >
                  {submittingEmail ? '...' : 'Send'}
                </button>
              </form>
            )}
            <button
              type="button"
              onClick={() => applyOfferAndNavigate(primaryProduct?.slug)}
              className="px-4 py-1.5 bg-[#f85606] hover:bg-[#d94802] text-white text-xs font-bold rounded-lg flex items-center gap-1 shadow-sm"
            >
              {activePopup.cta_text || 'Claim Offer'} <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <>
          {(activePopup.image_url || activePopup.is_live_style || isNeon || isFestive) && (
            <div
              className={`relative overflow-hidden bg-[#0f172a] ${
                isSplit
                  ? 'md:col-span-5 min-h-[190px] md:min-h-full'
                  : activePopup.size === 'xs'
                  ? 'h-28'
                  : activePopup.size === 'sm'
                  ? 'h-32'
                  : activePopup.size === 'lg' || activePopup.size === 'xl'
                  ? 'h-52'
                  : 'h-40'
              }`}
            >
              {activePopup.image_url ? (
                <SmartImage
                  primaryUrl={activePopup.image_url}
                  backupUrl={activePopup.backup_url || undefined}
                  alt={activePopup.title}
                  className={`w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 ${
                    activePopup.is_live_style ? 'animate-ken-burns' : ''
                  }`}
                />
              ) : (
                <div
                  className={`w-full h-full flex flex-col items-center justify-center p-4 text-center ${
                    isNeon
                      ? 'bg-gradient-to-br from-slate-950 via-cyan-950 to-slate-900 text-cyan-400'
                      : isFestive
                      ? 'bg-gradient-to-br from-amber-600 via-rose-600 to-purple-900 text-white'
                      : 'bg-gradient-to-br from-[#f85606] via-[#ea580c] to-[#0f172a] text-white'
                  } ${activePopup.is_live_style ? 'animate-ken-burns' : ''}`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider mb-1 opacity-90">
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    {activePopup.badge_text || 'SPECIAL OFFER'}
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                    {discountLabel || 'EXCLUSIVE DEAL'}
                  </div>
                  <div className="text-[11px] opacity-90 mt-1">ক্লিক করলেই কুপন ডিসকাউন্ট সক্রিয় হবে</div>
                </div>
              )}

              {activePopup.is_live_style && (
                <>
                  <div className="animate-live-shimmer" />
                  <div className="absolute top-3 left-3 px-2.5 py-1 bg-[#dc2626] text-white text-[10px] font-bold rounded flex items-center gap-1.5 shadow">
                    <span className="flex items-end gap-0.5 h-3">
                      <span className="w-0.5 h-3 bg-white animate-live-eq-1" />
                      <span className="w-0.5 h-3 bg-white animate-live-eq-2" />
                      <span className="w-0.5 h-3 bg-white animate-live-eq-3" />
                    </span>
                    LIVE OFFER
                  </div>
                </>
              )}

              {discountLabel && (
                <div className="absolute bottom-3 left-3 px-3 py-1 bg-[#f85606] text-white text-xs font-black rounded-lg shadow-lg flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5" />
                  {discountLabel}
                </div>
              )}
            </div>
          )}

          <div className={`${isSplit ? 'md:col-span-7' : ''} p-4 sm:p-5 space-y-3`}>
            <div className="space-y-1 pr-10">
              {activePopup.badge_text && (
                <div className={`text-[10px] font-extrabold uppercase tracking-wider ${isNeon ? 'text-cyan-400' : isFestive ? 'text-amber-200' : 'text-[#f85606]'}`}>
                  {activePopup.badge_text}
                </div>
              )}
              <h3 className="text-base sm:text-lg font-extrabold leading-snug">{activePopup.title}</h3>
              {activePopup.subtitle && (
                <p className={`text-xs ${isDark ? 'text-slate-300' : isNeon ? 'text-cyan-200/80' : isFestive ? 'text-white/85' : 'text-[#475569]'}`}>
                  {activePopup.subtitle}
                </p>
              )}
            </div>

            {(unlockedCode || activePopup.auto_voucher_code) && !activePopup.show_email_input && (
              <div
                className={`px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                  isNeon
                    ? 'bg-cyan-950/40 border-cyan-700/50 text-cyan-300'
                    : isFestive
                    ? 'bg-white/15 border-white/30 text-white'
                    : isDark
                    ? 'bg-white/10 border-white/20'
                    : 'bg-[#fff7f2] border-[#fed7aa]'
                }`}
              >
                <span className="flex items-center gap-1.5 font-semibold">
                  <Tag className="w-3.5 h-3.5 text-[#f85606]" />
                  কুপন কোড (অটো সক্রিয় হবে):
                </span>
                <span className="font-mono font-black text-sm text-[#f85606]">
                  {unlockedCode || activePopup.auto_voucher_code}
                </span>
              </div>
            )}

            {primaryProduct && (
              <div
                className={`p-3 rounded-xl border transition-all ${
                  isNeon
                    ? 'bg-slate-900/90 border-cyan-500/50'
                    : isFestive
                    ? 'bg-white/20 border-white/35 backdrop-blur-sm'
                    : isDark
                    ? 'bg-slate-800/80 border-slate-700'
                    : 'bg-white border-[#f1f5f9] shadow-sm'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-16 h-16 rounded-lg overflow-hidden bg-slate-100 shrink-0 border border-slate-200">
                    <SmartImage
                      primaryUrl={primaryProduct.primary_image}
                      backupUrl={primaryProduct.backup_image || undefined}
                      alt={primaryProduct.title_en}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#f85606] flex items-center gap-1">
                      <Gift className="w-3 h-3" /> বিশেষ অফার পণ্য
                    </div>
                    <div className="text-xs sm:text-sm font-bold truncate leading-tight mt-0.5">
                      {primaryProduct.title_en}
                    </div>
                    <div className="mt-1 flex items-baseline gap-2 tabular-nums">
                      <span className="text-base font-extrabold text-[#f85606]">
                        ৳{computeOfferPrice(primaryProduct).toLocaleString()}
                      </span>
                      <span className="text-xs line-through opacity-60">
                        ৳{Number(primaryProduct.discount_price || primaryProduct.base_price).toLocaleString()}
                      </span>
                      {discountLabel && (
                        <span className="text-[10px] font-bold px-1.5 py-0.2 bg-red-100 text-red-600 rounded">
                          {discountLabel}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-2 pt-2 border-t border-dashed border-slate-200/50 text-[10px] text-slate-500 flex items-center justify-between gap-1">
                  <span className="truncate">
                    * এই বিশেষ ছাড়টি কেবল এই কুপনের মাধ্যমেই প্রযোজ্য। সরাসরি ব্রাউজ করলে মূল দাম প্রযোজ্য হবে।
                  </span>
                </div>
              </div>
            )}

            {activePopup.products && activePopup.products.length > 1 && (
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
                <div className="text-[10px] font-bold text-slate-400 uppercase">আরও সংশ্লিষ্ট পণ্য:</div>
                {activePopup.products
                  .filter((p) => !primaryProduct || p.id !== primaryProduct.id)
                  .slice(0, 3)
                  .map((prod) => {
                    const orig = Number(prod.discount_price || prod.base_price);
                    const finalP = computeOfferPrice(prod);
                    return (
                      <button
                        key={prod.id}
                        type="button"
                        onClick={() => applyOfferAndNavigate(prod.slug)}
                        className={`w-full text-left p-2 rounded-lg border flex items-center justify-between gap-2.5 transition-colors ${
                          isDark
                            ? 'bg-white/5 border-white/15 hover:bg-white/10'
                            : 'bg-white border-[#e2e8f0] hover:border-[#f85606]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded overflow-hidden bg-[#f8fafc] shrink-0">
                            <SmartImage
                              primaryUrl={prod.primary_image}
                              backupUrl={prod.backup_image || undefined}
                              alt={prod.title_en}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">{prod.title_en}</div>
                            <div className="text-[11px] tabular-nums flex items-center gap-1.5">
                              <span className="font-extrabold text-[#f85606]">৳{finalP.toLocaleString()}</span>
                              {finalP < orig && <span className="line-through opacity-60">৳{orig.toLocaleString()}</span>}
                            </div>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 bg-[#f85606] text-white text-[10px] font-bold rounded shrink-0">
                          কিনুন
                        </span>
                      </button>
                    );
                  })}
              </div>
            )}

            {activePopup.show_email_input && (
              unlockedCode ? (
                <div className="p-2.5 rounded bg-[#dcfce7] text-[#166534] border border-[#86efac] text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    অফার সক্রিয় হয়েছে! কুপন: <strong className="font-mono">{unlockedCode}</strong>
                  </span>
                </div>
              ) : (
                <form onSubmit={handleSubscribe} className="flex gap-2">
                  <input
                    type="email"
                    required
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="ডিসকাউন্ট পেতে আপনার ইমেইল দিন..."
                    className="flex-1 px-3 py-2 border rounded-lg text-xs bg-white text-[#0f172a]"
                  />
                  <button
                    type="submit"
                    disabled={submittingEmail}
                    className="px-4 py-2 bg-[#0f172a] hover:bg-[#1e293b] text-white text-xs font-bold rounded-lg shrink-0"
                  >
                    {submittingEmail ? '...' : 'আনলক করুন'}
                  </button>
                </form>
              )
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => applyOfferAndNavigate(primaryProduct?.slug)}
                className="flex-1 min-w-[160px] py-2.5 px-4 bg-[#f85606] hover:bg-[#d94802] text-white text-xs font-extrabold rounded-xl flex items-center justify-center gap-1.5 shadow-md transition-all transform active:scale-95"
              >
                {activePopup.cta_text || (primaryProduct ? 'অফার মূল্যে কিনুন' : 'অফার নিন')}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              {activePopup.contact_email && (
                <a
                  href={`mailto:${activePopup.contact_email}`}
                  className={`text-[11px] flex items-center gap-1 hover:underline ${
                    isDark || isNeon || isFestive ? 'text-slate-200' : 'text-[#64748b]'
                  }`}
                >
                  <Mail className="w-3 h-3" />
                  {activePopup.contact_email}
                </a>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );

  return <div className={containerPositionClass}>{innerCard}</div>;
};
