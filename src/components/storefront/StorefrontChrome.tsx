import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Bell,
  ChevronDown,
  ChevronRight,
  Download,
  Facebook,
  Globe,
  Heart,
  HelpCircle,
  Home,
  Instagram,
  LayoutGrid,
  Menu,
  MessageCircle,
  PackageSearch,
  RotateCcw,
  Scale,
  Search,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Store,
  Tag,
  Ticket,
  Truck,
  Twitter,
  User,
  X,
  Youtube,
  Zap,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import { apiFetch } from '../../lib/apiClient.ts';
import { useOnlineStatus, usePWAInstall } from '../../lib/usePWAInstall.ts';
import type { CategoryNode } from '../../types/store.ts';
import { DynamicIcon } from '../shared/DynamicIcon.tsx';
import { PublicNotificationBell } from './NotificationCenter.tsx';

export const StorefrontHeader: React.FC = () => {
  const {
    identity,
    theme,
    categories,
    lang,
    setLang,
    t,
    user,
    cartCount,
    pushSupported,
    pushSubscribed,
    enablePushNotifications,
    openAuthModal,
    openChatWithProduct,
    navigate,
    setPwaModalOpen,
    showToast,
  } = useStore();
  const { isInstallable, install } = usePWAInstall();

  const handleInstallClick = async () => {
    setMobileMenuOpen(false);
    if (isInstallable) {
      const ok = await install();
      if (ok) showToast(lang === 'bn' ? 'অ্যাপ ইনস্টল হয়েছে!' : 'App installed!', 'success');
      return;
    }
    setPwaModalOpen(true);
  };

  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<{ title_en: string; slug: string }[]>([]);
  const [searchFocused, setSearchFocused] = useState(false);
  const [megaOpen, setMegaOpen] = useState(false);
  const [activeL1, setActiveL1] = useState<string | null>(null);
  const [activeL2, setActiveL2] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  const l1Cats = categories.filter((c) => !c.parent_id);
  const getChildren = (pid: string) => categories.filter((c) => c.parent_id === pid);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (!searchFocused) return;
      apiFetch<{ suggestions: { title_en: string; slug: string }[] }>(
        `/search/suggest?q=${encodeURIComponent(query)}`
      )
        .then((r) => setSuggestions(r.suggestions || []))
        .catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [query, searchFocused]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchFocused(false);
    navigate(`/catalog?q=${encodeURIComponent(query.trim())}`);
  };

  const catLabel = (c: CategoryNode) => (lang === 'bn' && c.name_bn ? c.name_bn : c.name_en);

  return (
    <header className="sticky top-0 z-40 bg-[var(--bg-surface)] shadow-sm">
      {/* Main Header */}
      <div className={`max-w-[1188px] mx-auto px-3 ${theme.header_style === 'compact' ? 'py-2' : 'py-2.5 sm:py-3'} flex flex-wrap md:flex-nowrap items-center gap-x-2.5 gap-y-2 sm:gap-5`}>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="md:hidden p-1.5 -ml-1 text-[var(--text-primary)] shrink-0"
          aria-label="Open menu"
        >
          <Menu className="w-6 h-6" />
        </button>

        {/* Logo */}
        <button
          type="button"
          onClick={() => navigate('/')}
          className="flex items-center gap-2 min-w-0 flex-1 md:flex-none md:shrink-0 text-left"
        >
          {identity.logo_url ? (
            <img src={identity.logo_url} alt={identity.site_name} className="h-8 sm:h-10 object-contain max-w-[160px]" />
          ) : (
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded bg-[var(--brand-primary)] flex items-center justify-center text-white shrink-0">
                <Store className="w-5 h-5" />
              </div>
              <span className="text-base sm:text-xl font-extrabold tracking-tight text-[var(--brand-primary)] truncate">
                {identity.site_name}
              </span>
            </div>
          )}
        </button>

        {/* Search Bar: full width Row 2 on mobile, inline flex-1 on md+ */}
        <div ref={searchBoxRef} className="order-last md:order-none basis-full md:basis-auto md:flex-1 relative min-w-0">
          <form onSubmit={submitSearch} className="flex items-center bg-[#eff0f5] rounded-[var(--radius-btn)] overflow-hidden border border-transparent focus-within:border-[var(--brand-primary)]">
            <input
              type="text"
              value={query}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`${t('searchPlaceholder')} ${identity.site_name}`}
              className="w-full min-w-0 bg-transparent px-3 sm:px-4 py-2 sm:py-2.5 text-sm text-[var(--text-primary)] placeholder-[#9e9e9e] focus:outline-none"
            />
            <button
              type="submit"
              className="px-3.5 sm:px-5 py-2 sm:py-2.5 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white flex items-center justify-center shrink-0"
              aria-label="Search"
            >
              <DynamicIcon slotKey="search" defaultIcon="Search" className="w-5 h-5" />
            </button>
          </form>

          {searchFocused && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-[#eff0f5] rounded shadow-lg z-50 py-1.5">
              <div className="px-3 py-1 text-[11px] font-semibold text-[#757575]">
                {query ? 'Suggestions' : 'Popular Products'}
              </div>
              {suggestions.map((s) => (
                <button
                  key={s.slug}
                  type="button"
                  onClick={() => {
                    setSearchFocused(false);
                    navigate(`/products/${s.slug}`);
                  }}
                  className="w-full text-left px-3 py-2 text-xs text-[#212121] hover:bg-[#f5f5f5] flex items-center gap-2"
                >
                  <Search className="w-3.5 h-3.5 text-[#9e9e9e]" />
                  <span className="truncate">{s.title_en}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Actions: Notifications, Wishlist, Cart */}
        <div className="flex items-center gap-1.5 sm:gap-3.5 shrink-0 pr-0.5">
          <PublicNotificationBell />

          <button
            type="button"
            onClick={() => (user ? navigate('/account/wishlist') : openAuthModal('register'))}
            className="hidden sm:flex p-1.5 text-[var(--text-primary)] hover:text-[var(--brand-primary)]"
            aria-label="Wishlist"
          >
            <DynamicIcon slotKey="wishlist" defaultIcon="Heart" className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => (user ? navigate('/cart') : openAuthModal('register', { type: 'cart' }))}
            className="relative p-1.5 mr-0.5 text-[var(--text-primary)] hover:text-[var(--brand-primary)]"
            aria-label="Cart"
          >
            <DynamicIcon slotKey="cart" defaultIcon="ShoppingCart" className="w-6 h-6" />
            {cartCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[var(--brand-primary)] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Sub-Header Category Mega-Menu Bar */}
      <div className="hidden md:block border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="max-w-[1188px] mx-auto px-3 h-9 flex items-center gap-6 text-[13px] relative">
          <div
            className="relative"
            onMouseEnter={() => setMegaOpen(true)}
            onMouseLeave={() => setMegaOpen(false)}
          >
            <button
              type="button"
              onClick={() => navigate('/catalog')}
              className="flex items-center gap-1 font-semibold text-[var(--text-primary)] hover:text-[var(--brand-primary)] py-1.5"
            >
              <span>{t('categories')}</span>
              <ChevronDown className="w-4 h-4" />
            </button>

            {megaOpen && l1Cats.length > 0 && (
              <div className="absolute left-0 top-full bg-white border border-[#eff0f5] shadow-xl flex min-w-[660px] min-h-[340px] z-50">
                <div className="w-56 border-r border-[#eff0f5] py-2">
                  {l1Cats.map((c1) => (
                    <button
                      key={c1.id}
                      type="button"
                      onMouseEnter={() => {
                        setActiveL1(c1.id);
                        setActiveL2(null);
                      }}
                      onClick={() => {
                        setMegaOpen(false);
                        navigate(`/category/${c1.slug}`);
                      }}
                      className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between hover:bg-[#f5f5f5] ${
                        activeL1 === c1.id ? 'text-[var(--brand-primary)] font-semibold bg-[#f5f5f5]' : 'text-[#212121]'
                      }`}
                    >
                      <span className="truncate">{catLabel(c1)}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  ))}
                </div>
                {activeL1 && (
                  <div className="w-56 border-r border-[#eff0f5] py-2">
                    {getChildren(activeL1).map((c2) => (
                      <button
                        key={c2.id}
                        type="button"
                        onMouseEnter={() => setActiveL2(c2.id)}
                        onClick={() => {
                          setMegaOpen(false);
                          navigate(`/category/${c2.slug}`);
                        }}
                        className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between hover:bg-[#f5f5f5] ${
                          activeL2 === c2.id ? 'text-[var(--brand-primary)] font-semibold bg-[#f5f5f5]' : 'text-[#212121]'
                        }`}
                      >
                        <span className="truncate">{catLabel(c2)}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    ))}
                  </div>
                )}
                {activeL2 && (
                  <div className="flex-1 p-3 grid grid-cols-2 gap-2 content-start">
                    {getChildren(activeL2).map((c3) => (
                      <button
                        key={c3.id}
                        type="button"
                        onClick={() => {
                          setMegaOpen(false);
                          navigate(`/category/${c3.slug}`);
                        }}
                        className="text-left text-xs text-[#212121] hover:text-[var(--brand-primary)] py-1 truncate"
                      >
                        {catLabel(c3)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <button type="button" onClick={() => navigate('/flash-sale')} className="hover:text-[var(--brand-primary)] whitespace-nowrap">
            {t('flashSale')}
          </button>
          <button type="button" onClick={() => navigate('/catalog?mall=true')} className="hover:text-[var(--brand-primary)] whitespace-nowrap">
            {t('officialBrands')}
          </button>
          <button type="button" onClick={() => navigate('/catalog?free_delivery=true')} className="hover:text-[var(--brand-primary)] whitespace-nowrap">
            {t('freeDelivery')}
          </button>
          <button type="button" onClick={() => navigate('/compare')} className="hover:text-[var(--brand-primary)] whitespace-nowrap">
            {t('compare')}
          </button>
          <button type="button" onClick={() => navigate('/notifications')} className="hover:text-[var(--brand-primary)] whitespace-nowrap flex items-center gap-1 font-medium text-[#f85606]">
            <Bell className="w-3.5 h-3.5" />
            {lang === 'bn' ? 'অফার ও নোটিফিকেশন' : 'Live Offers & Alerts'}
          </button>
          <button type="button" onClick={() => navigate('/returns')} className="hover:text-[var(--brand-primary)] whitespace-nowrap flex items-center gap-1">
            <RotateCcw className="w-3.5 h-3.5" />
            {lang === 'bn' ? 'পণ্য রিটার্ন করুন' : 'Return Product'}
          </button>
        </div>
      </div>

      {/* Mobile Drawer: Menu & Quick Shortcuts (Categories live in bottom nav & homepage) */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 md:hidden flex">
          <div className="w-72 max-w-[85vw] bg-white h-full overflow-y-auto flex flex-col">
            <div className="px-4 py-3.5 border-b border-[#eff0f5] flex items-center justify-between bg-[#fafafa]">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded bg-[var(--brand-primary)] text-white flex items-center justify-center">
                  <Store className="w-4 h-4" />
                </div>
                <span className="font-bold text-sm text-[#212121]">
                  {lang === 'bn' ? 'মেনু ও শর্টকাট' : 'Menu & Shortcuts'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-[#757575] hover:text-[#212121]"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Account Summary Card */}
            <div className="p-3 border-b border-[#eff0f5] bg-[#fff7f2]">
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    navigate('/account');
                  }}
                  className="w-full flex items-center justify-between text-left"
                >
                  <div>
                    <div className="text-xs font-bold text-[#212121]">{user.name}</div>
                    <div className="text-[11px] text-[var(--brand-primary)] font-semibold">
                      {user.coins_balance} Coins · {lang === 'bn' ? 'অ্যাকাউন্ট দেখুন' : 'View Account'}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#757575]" />
                </button>
              ) : (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      openAuthModal('login');
                    }}
                    className="flex-1 py-2 bg-[var(--brand-primary)] text-white text-xs font-bold rounded"
                  >
                    {t('login')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      openAuthModal('register');
                    }}
                    className="flex-1 py-2 bg-white border border-[var(--brand-primary)] text-[var(--brand-primary)] text-xs font-bold rounded"
                  >
                    {t('signUp')}
                  </button>
                </div>
              )}
            </div>

            <div className="p-3 space-y-4 flex-1 text-xs">
              <div>
                <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#9e9e9e]">
                  {lang === 'bn' ? 'শপ ও অফার' : 'Shop & Deals'}
                </div>
                <div className="space-y-0.5">
                  {[
                    { label: lang === 'bn' ? 'হোমপেজ' : 'Home', icon: Home, path: '/' },
                    { label: lang === 'bn' ? 'সব পণ্য' : 'All Products', icon: LayoutGrid, path: '/catalog' },
                    { label: t('flashSale'), icon: Zap, path: '/flash-sale', accent: true },
                    { label: lang === 'bn' ? 'ডিসকাউন্ট অফার' : 'Discount Deals', icon: Tag, path: '/catalog?discount=true' },
                    { label: t('freeDelivery'), icon: Truck, path: '/catalog?free_delivery=true' },
                    { label: t('officialBrands'), icon: ShieldCheck, path: '/catalog?mall=true' },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.path}
                        type="button"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          navigate(item.path);
                        }}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded hover:bg-[#f5f5f5] text-left ${
                          item.accent ? 'text-[var(--brand-primary)] font-semibold' : 'text-[#212121]'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 border-t border-[#eff0f5]">
                <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#9e9e9e]">
                  {lang === 'bn' ? 'আমার শপিং' : 'My Shopping'}
                </div>
                <div className="space-y-0.5">
                  {[
                    { label: t('myOrders'), icon: ShoppingBag, path: '/account/orders', auth: true },
                    { label: t('myWishlist'), icon: Heart, path: '/account/wishlist', auth: true },
                    { label: lang === 'bn' ? 'ভাউচার ও কুপন' : 'Vouchers & Coupons', icon: Ticket, path: '/account/vouchers', auth: true },
                    { label: lang === 'bn' ? 'লাইভ নোটিফিকেশন ও অফার' : 'Notifications & Offers', icon: Bell, path: '/notifications' },
                    { label: t('compare'), icon: Scale, path: '/compare' },
                    { label: t('trackOrder'), icon: PackageSearch, path: '/track-order' },
                    { label: lang === 'bn' ? 'পণ্য রিটার্ন করুন' : 'Submit a Return', icon: RotateCcw, path: '/returns' },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.path}
                        type="button"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          if (item.auth && !user) openAuthModal('login');
                          else navigate(item.path);
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded hover:bg-[#f5f5f5] text-left text-[#212121]"
                      >
                        <Icon className="w-4 h-4 shrink-0 text-[#757575]" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 border-t border-[#eff0f5]">
                <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#9e9e9e]">
                  {lang === 'bn' ? 'সহায়তা ও সেটিংস' : 'Support & App'}
                </div>
                <div className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      openChatWithProduct(null);
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded hover:bg-[#f5f5f5] text-left text-[#212121]"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0 text-[#003e52]" />
                    <span>{lang === 'bn' ? 'লাইভ সাপোর্ট চ্যাট' : 'Live Support Chat'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigate('/page/help-center');
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded hover:bg-[#f5f5f5] text-left text-[#212121]"
                  >
                    <HelpCircle className="w-4 h-4 shrink-0 text-[#757575]" />
                    <span>{t('helpSupport')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigate('/page/return-policy');
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded hover:bg-[#f5f5f5] text-left text-[#212121]"
                  >
                    <RotateCcw className="w-4 h-4 shrink-0 text-[#757575]" />
                    <span>{lang === 'bn' ? 'রিটার্ন ও রিফান্ড নীতি' : 'Return & Refund Policy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleInstallClick}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded hover:bg-[#f5f5f5] text-left text-[#212121]"
                  >
                    <Download className="w-4 h-4 shrink-0 text-[var(--brand-primary)]" />
                    <span>{t('installApp')} (PWA)</span>
                  </button>
                  {pushSupported && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        enablePushNotifications();
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-2.5 rounded hover:bg-[#f5f5f5] text-left text-[#212121]"
                    >
                      <span className="flex items-center gap-2.5">
                        <Bell className="w-4 h-4 shrink-0 text-[#003e52]" />
                        <span>{lang === 'bn' ? 'পুশ নোটিফিকেশন' : 'Push Notifications'}</span>
                      </span>
                      <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${pushSubscribed ? 'bg-[#dcfce7] text-[#15803d]' : 'bg-[#eff0f5]'}`}>
                        {pushSubscribed ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setLang(lang === 'en' ? 'bn' : 'en')}
                    className="w-full flex items-center justify-between px-2.5 py-2.5 rounded hover:bg-[#f5f5f5] text-left text-[#212121]"
                  >
                    <span className="flex items-center gap-2.5">
                      <Globe className="w-4 h-4 shrink-0 text-[#757575]" />
                      <span>{lang === 'bn' ? 'ভাষা পরিবর্তন' : 'Language'}</span>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#eff0f5] font-bold text-[11px]">
                      {lang === 'en' ? 'বাংলা' : 'EN'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}
    </header>
  );
};

export const StorefrontFooter: React.FC = () => {
  const { identity, footerConfig, navigate, setPwaModalOpen, t, lang, showToast } = useStore();
  const isOnline = useOnlineStatus();
  const { isInstallable, install } = usePWAInstall();

  return (
    <>
      <footer className="bg-[var(--bg-footer)] border-t border-[var(--border-subtle)] mt-10 pt-8 pb-20 md:pb-6 text-[#212121]">
        <div className="max-w-[1188px] mx-auto px-3 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-8">
          <div>
            <h4 className="font-bold text-sm mb-3 text-[#212121]">Customer Care</h4>
            <ul className="space-y-1.5 text-xs text-[#757575]">
              {(footerConfig.customer_care || []).map((l) => (
                <li key={l.url}>
                  <button type="button" onClick={() => navigate(l.url)} className="hover:text-[var(--brand-primary)]">
                    {l.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-bold text-sm mb-3 text-[#212121]">{identity.site_name}</h4>
            <ul className="space-y-1.5 text-xs text-[#757575]">
              {(footerConfig.about_links || []).map((l) => (
                <li key={l.url}>
                  <button type="button" onClick={() => navigate(l.url)} className="hover:text-[var(--brand-primary)]">
                    {l.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-bold text-sm mb-3 text-[#212121]">Payment Methods</h4>
            <div className="flex flex-wrap gap-2">
              {(footerConfig.payment_badges || []).map((pm) => (
                <span
                  key={pm}
                  className="px-2.5 py-1 bg-white border border-[#eff0f5] rounded text-[11px] font-semibold text-[#212121]"
                >
                  {pm}
                </span>
              ))}
            </div>
            {identity.dbid_number && (
              <p className="mt-3 text-[11px] text-[#757575]">DBID: {identity.dbid_number}</p>
            )}
          </div>

          <div>
            <h4 className="font-bold text-sm mb-3 text-[#212121]">App & Social</h4>
            <button
              type="button"
              onClick={async () => {
                if (isInstallable) {
                  const ok = await install();
                  if (ok) showToast(lang === 'bn' ? 'অ্যাপ ইনস্টল হয়েছে!' : 'App installed!', 'success');
                } else {
                  setPwaModalOpen(true);
                }
              }}
              className="mb-3 px-4 py-2 bg-[var(--brand-primary)] text-white text-xs font-semibold rounded flex items-center gap-2 hover:bg-[var(--brand-primary-hover)]"
            >
              <Download className="w-4 h-4" />
              {t('installApp')} (PWA)
            </button>
            <div className="flex items-center gap-3 text-[#757575]">
              {identity.social_links?.facebook && (
                <a href={identity.social_links.facebook} target="_blank" rel="noreferrer" aria-label="Facebook">
                  <Facebook className="w-5 h-5 hover:text-[var(--brand-primary)]" />
                </a>
              )}
              {identity.social_links?.youtube && (
                <a href={identity.social_links.youtube} target="_blank" rel="noreferrer" aria-label="YouTube">
                  <Youtube className="w-5 h-5 hover:text-[var(--brand-primary)]" />
                </a>
              )}
              {identity.social_links?.twitter && (
                <a href={identity.social_links.twitter} target="_blank" rel="noreferrer" aria-label="Twitter">
                  <Twitter className="w-5 h-5 hover:text-[var(--brand-primary)]" />
                </a>
              )}
              {identity.social_links?.instagram && (
                <a href={identity.social_links.instagram} target="_blank" rel="noreferrer" aria-label="Instagram">
                  <Instagram className="w-5 h-5 hover:text-[var(--brand-primary)]" />
                </a>
              )}
            </div>
          </div>
        </div>

        <div className="max-w-[1188px] mx-auto px-3 mt-8 pt-4 border-t border-[#e5e7eb] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#757575]">
          <span>
            © {new Date().getFullYear()} {identity.site_name}. {identity.copyright_text}
          </span>
          <span>
            {identity.support_email && `${identity.support_email} `}
            {identity.support_phone && `· ${identity.support_phone}`}
          </span>
        </div>
      </footer>

      {!isOnline && (
        <div className="fixed bottom-16 md:bottom-4 left-4 z-50 bg-amber-600 text-white text-xs font-medium px-3 py-1.5 rounded shadow-lg">
          Offline Mode — Cached storefront shell active
        </div>
      )}
    </>
  );
};

export const MobileBottomNav: React.FC = () => {
  const { currentPath, navigate, openChatWithProduct, cartCount, lang, user, openAuthModal } = useStore();
  const pathname = currentPath.split('?')[0] || '/';

  // Product Detail Page and Checkout have their own focused sticky bottom bars
  if (pathname.startsWith('/products/') || pathname === '/checkout') {
    return null;
  }

  const isHome = pathname === '/' || pathname === '/flash-sale';
  const isCatalog = pathname === '/catalog' || pathname.startsWith('/category/');
  const isCart = pathname === '/cart';
  const isAccount = pathname === '/account' || pathname.startsWith('/account/');

  const items = [
    {
      key: 'home',
      label: lang === 'bn' ? 'হোম' : 'Home',
      icon: Home,
      active: isHome,
      onClick: () => navigate('/'),
    },
    {
      key: 'categories',
      label: lang === 'bn' ? 'ক্যাটাগরি' : 'Categories',
      icon: LayoutGrid,
      active: isCatalog,
      onClick: () => navigate('/catalog'),
    },
    {
      key: 'messages',
      label: lang === 'bn' ? 'মেসেজ' : 'Messages',
      icon: MessageCircle,
      active: false,
      onClick: () => openChatWithProduct(null),
    },
    {
      key: 'cart',
      label: lang === 'bn' ? 'কার্ট' : 'Cart',
      icon: ShoppingCart,
      active: isCart,
      badge: cartCount,
      onClick: () => (user ? navigate('/cart') : openAuthModal('register', { type: 'cart' })),
    },
    {
      key: 'account',
      label: lang === 'bn' ? 'অ্যাকাউন্ট' : 'Account',
      icon: User,
      active: isAccount,
      onClick: () => navigate('/account'),
    },
  ];

  return (
    <nav
      aria-label="Navigation"
      className="fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-[#eff0f5] shadow-[0_-2px_10px_rgba(0,0,0,0.06)] grid grid-cols-5 no-print"
    >
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.key}
            type="button"
            onClick={item.onClick}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] px-1 transition-colors ${
              item.active ? 'text-[var(--brand-primary)] font-semibold' : 'text-[#616161]'
            }`}
          >
            <div className="relative">
              <Icon className="w-5 h-5" />
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--brand-primary)] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </div>
            <span className="text-[10px] leading-none whitespace-nowrap">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};

export const FloatingWidgetsAndModals: React.FC = () => {
  const {
    openChatWithProduct,
    chatOpen,
    pwaModalOpen,
    setPwaModalOpen,
    identity,
    t,
    toast,
    pushSupported,
    pushSubscribed,
    enablePushNotifications,
  } = useStore();
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();

  return (
    <>
      {!chatOpen && (
        <div className="hidden md:flex fixed bottom-4 right-4 z-40 flex-col items-end gap-2 no-print">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="w-9 h-9 rounded-full bg-white border border-[#eff0f5] shadow flex items-center justify-center text-[#757575] hover:text-[var(--brand-primary)]"
            aria-label="Scroll to top"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => openChatWithProduct(null)}
            className="px-4 py-2.5 rounded-full bg-[#003e52] hover:bg-[#002c3b] text-white text-xs font-semibold shadow-lg flex items-center gap-2"
          >
            <MessageCircle className="w-4 h-4" />
            <span>{t('messages')}</span>
          </button>
        </div>
      )}

      {pwaModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg max-w-sm w-full p-6 shadow-xl relative">
            <button
              type="button"
              onClick={() => setPwaModalOpen(false)}
              className="absolute top-3 right-3 text-[#757575]"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-lg font-bold text-[#212121]">Install {identity.site_name} App</h3>
            <p className="text-xs text-[#757575] mt-1.5">
              Install our lightweight web app for faster browsing, order push notifications, and full-screen shopping.
            </p>
            <div className="mt-4 space-y-2.5">
              {isInstalled ? (
                <div className="p-3 bg-[#dcfce7] text-[#15803d] text-xs font-medium rounded">
                  App is already installed on this device.
                </div>
              ) : isInstallable ? (
                <button
                  type="button"
                  onClick={async () => {
                    await install();
                    setPwaModalOpen(false);
                  }}
                  className="w-full py-2.5 bg-[var(--brand-primary)] text-white text-sm font-semibold rounded"
                >
                  Install Now
                </button>
              ) : isIOS ? (
                <div className="p-3 bg-[#f8fafc] border border-[#e2e8f0] rounded text-xs text-[#212121] space-y-1">
                  <p className="font-semibold">Install on iPhone / iPad:</p>
                  <p>1. Tap the <strong>Share</strong> button in Safari.</p>
                  <p>2. Select <strong>Add to Home Screen</strong>.</p>
                </div>
              ) : isInIframe ? (
                <div className="p-3 bg-[#f8fafc] border border-[#e2e8f0] rounded text-xs text-[#212121] space-y-2">
                  <p className="text-[#757575]">
                    Browser app installation works directly outside embedded previews. Open in a standalone tab to install:
                  </p>
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block w-full text-center py-2 bg-[var(--brand-primary)] text-white font-semibold rounded"
                  >
                    Open in Standalone Tab to Install
                  </a>
                </div>
              ) : (
                <div className="p-3 bg-[#f8fafc] border border-[#e2e8f0] rounded text-xs text-[#757575]">
                  Click the browser menu (⋮) → <strong>Install app</strong> / <strong>Add to Home Screen</strong> to install directly.
                </div>
              )}

              {pushSupported && !pushSubscribed && (
                <button
                  type="button"
                  onClick={() => enablePushNotifications()}
                  className="w-full py-2 border border-[#003e52] text-[#003e52] text-xs font-semibold rounded flex items-center justify-center gap-1.5"
                >
                  <Bell className="w-3.5 h-3.5" />
                  Enable Order & Promo Push Notifications
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`fixed top-16 right-4 z-50 px-4 py-2.5 rounded shadow-lg text-xs font-semibold text-white ${
            toast.type === 'error'
              ? 'bg-[#b91c1c]'
              : toast.type === 'success'
              ? 'bg-[#00a650]'
              : 'bg-[#0f172a]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </>
  );
};
