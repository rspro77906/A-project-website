import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BellRing,
  Camera,
  ChevronRight,
  Coins,
  Copy,
  Download,
  Globe,
  Heart,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  MapPin,
  MessageCircle,
  Package,
  RotateCcw,
  Settings,
  Star,
  Ticket,
  Truck,
  User,
  Wallet,
} from 'lucide-react';
import { LocationSelector } from '../../components/shared/LocationSelector.tsx';
import { ProductCard } from '../../components/shared/ProductCard.tsx';
import { SmartImage } from '../../components/shared/SmartImage.tsx';
import { useStore } from '../../context/StoreContext.tsx';
import { apiFetch } from '../../lib/apiClient.ts';
import { usePWAInstall } from '../../lib/usePWAInstall.ts';
import type { ProductSummary } from '../../types/store.ts';

interface ActiveVoucher {
  id: string;
  code: string;
  type: 'percent' | 'fixed' | 'free_shipping';
  value: string;
  min_spend: string;
  max_discount: string | null;
  expires_at: string;
  applicable_product_ids?: string[];
  applicable_products?: { id: string; title_en: string; slug: string }[];
}

type OrderFilterKey = 'all' | 'to_pay' | 'to_ship' | 'to_receive' | 'to_review' | 'returns';

export const AccountPage: React.FC<{ section?: string }> = ({ section = 'overview' }) => {
  const {
    user,
    setUser,
    logoutCustomer,
    identity,
    lang,
    setLang,
    navigate,
    openAuthModal,
    openChatWithProduct,
    recentlyViewed,
    notifications,
    unreadNotifCount,
    refreshNotifications,
    pushSupported,
    pushSubscribed,
    enablePushNotifications,
    setPwaModalOpen,
    showToast,
  } = useStore();
  const { isInstallable, isInstalled, install } = usePWAInstall();

  const handleInstallApp = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) showToast(lang === 'bn' ? 'অ্যাপ ইনস্টল হয়েছে!' : 'App installed!', 'success');
      return;
    }
    setPwaModalOpen(true);
  };

  const [tab, setTab] = useState(section || 'overview');
  const [orderFilter, setOrderFilter] = useState<OrderFilterKey>('all');

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [orders, setOrders] = useState<Record<string, unknown>[]>([]);
  const [orderItems, setOrderItems] = useState<Record<string, unknown>[]>([]);
  const [wishlist, setWishlist] = useState<ProductSummary[]>([]);
  const [addresses, setAddresses] = useState<Record<string, unknown>[]>([]);
  const [vouchers, setVouchers] = useState<ActiveVoucher[]>([]);

  // Return modal
  const [returnOrderId, setReturnOrderId] = useState<string | null>(null);
  const [retReason, setRetReason] = useState('');
  const [retDesc, setRetDesc] = useState('');
  const [retFiles, setRetFiles] = useState<FileList | null>(null);

  // New Address with BD cascading Region -> City -> Area
  const [addrForm, setAddrForm] = useState({
    full_name: user?.name || '',
    phone: user?.phone || '',
    division: 'Dhaka',
    district: 'Dhaka - North',
    area: 'Gulshan',
    street_address: '',
  });

  useEffect(() => {
    setTab(section || 'overview');
  }, [section]);

  useEffect(() => {
    apiFetch<{ vouchers: ActiveVoucher[] }>('/vouchers/active')
      .then((r) => setVouchers(r.vouchers || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return;
    setName(user.name);
    setPhone(user.phone || '');
    setAddrForm((prev) => ({
      ...prev,
      full_name: prev.full_name || user.name,
      phone: prev.phone || user.phone || '',
    }));
    apiFetch<{ orders: Record<string, unknown>[]; items: Record<string, unknown>[] }>('/orders')
      .then((r) => {
        setOrders(r.orders || []);
        setOrderItems(r.items || []);
      })
      .catch(() => {});
    apiFetch<{ items: ProductSummary[] }>('/wishlist')
      .then((r) => setWishlist(r.items || []))
      .catch(() => {});
    apiFetch<{ addresses: Record<string, unknown>[] }>('/account/addresses')
      .then((r) => setAddresses(r.addresses || []))
      .catch(() => {});
  }, [user]);

  const switchTab = (nextTab: string, filter?: OrderFilterKey) => {
    if (filter) setOrderFilter(filter);
    setTab(nextTab);
    navigate(nextTab === 'overview' ? '/account' : `/account/${nextTab}`);
  };

  if (!user) {
    return (
      <div className="max-w-lg mx-auto px-3 py-6 pb-20 md:pb-10 space-y-4">
        <div className="bg-gradient-to-br from-[#fff7f2] via-white to-[#f0f9ff] border border-[#ffeae0] rounded-lg p-6 text-center space-y-3">
          <div className="w-16 h-16 mx-auto rounded-full bg-[#ffeae0] text-[var(--brand-primary)] flex items-center justify-center">
            <User className="w-8 h-8" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#212121]">
              {lang === 'bn' ? 'আপনার অ্যাকাউন্টে স্বাগতম' : `Welcome to ${identity.site_name}`}
            </h1>
            <p className="text-xs text-[#757575] mt-1">
              {lang === 'bn'
                ? 'অর্ডার, উইশলিস্ট, ভাউচার ও লয়্যালটি কয়েন ম্যানেজ করতে সাইন ইন করুন।'
                : 'Sign in or create a free account to track orders, save wishlists, and redeem vouchers.'}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="px-6 py-2.5 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-bold rounded min-h-[40px]"
            >
              {lang === 'bn' ? 'লগইন' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => openAuthModal('register')}
              className="px-6 py-2.5 bg-white border border-[var(--brand-primary)] text-[var(--brand-primary)] text-xs font-bold rounded min-h-[40px]"
            >
              {lang === 'bn' ? 'অ্যাকাউন্ট খুলুন' : 'Create Account'}
            </button>
          </div>
        </div>

        <div className="bg-white border border-[#eff0f5] rounded-lg p-4">
          <h2 className="text-xs font-bold text-[#757575] uppercase mb-3">Quick Services</h2>
          <div className="grid grid-cols-4 gap-2 text-center text-[11px]">
            <button
              type="button"
              onClick={() => navigate('/track-order')}
              className="p-2.5 rounded hover:bg-[#f8fafc] flex flex-col items-center gap-1.5"
            >
              <div className="w-9 h-9 rounded-full bg-[#fff7f2] text-[var(--brand-primary)] flex items-center justify-center">
                <Truck className="w-4 h-4" />
              </div>
              <span className="font-medium text-[#212121] leading-tight">Track Order</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/flash-sale')}
              className="p-2.5 rounded hover:bg-[#f8fafc] flex flex-col items-center gap-1.5"
            >
              <div className="w-9 h-9 rounded-full bg-[#fff1f2] text-[#d0011b] flex items-center justify-center">
                <Ticket className="w-4 h-4" />
              </div>
              <span className="font-medium text-[#212121] leading-tight">Flash Deals</span>
            </button>
            <button
              type="button"
              onClick={() => openChatWithProduct(null)}
              className="p-2.5 rounded hover:bg-[#f8fafc] flex flex-col items-center gap-1.5"
            >
              <div className="w-9 h-9 rounded-full bg-[#f0f9ff] text-[var(--brand-secondary)] flex items-center justify-center">
                <MessageCircle className="w-4 h-4" />
              </div>
              <span className="font-medium text-[#212121] leading-tight">Messages</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/returns')}
              className="p-2.5 rounded hover:bg-[#f8fafc] flex flex-col items-center gap-1.5"
            >
              <div className="w-9 h-9 rounded-full bg-[#fff7f2] text-[#f85606] flex items-center justify-center">
                <RotateCcw className="w-4 h-4" />
              </div>
              <span className="font-medium text-[#212121] leading-tight">Return Portal</span>
            </button>
          </div>
        </div>

        <div className="bg-white border border-[#eff0f5] rounded-lg p-4 space-y-2.5 text-xs">
          <h2 className="text-xs font-bold text-[#757575] uppercase">
            {lang === 'bn' ? 'অ্যাপ ও সেটিংস' : 'App & Settings'}
          </h2>
          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'bn' : 'en')}
            className="w-full flex items-center justify-between p-2.5 rounded border border-[#eff0f5] hover:bg-[#fafafa]"
          >
            <span className="flex items-center gap-2 font-medium text-[#212121]">
              <Globe className="w-4 h-4 text-[var(--brand-secondary)]" />
              {lang === 'bn' ? 'ভাষা (Language)' : 'Language'}
            </span>
            <span className="px-2.5 py-1 rounded bg-[#eff0f5] font-bold text-[11px]">
              {lang === 'en' ? 'বাংলা' : 'English'}
            </span>
          </button>
          <button
            type="button"
            onClick={handleInstallApp}
            className="w-full flex items-center justify-between p-2.5 rounded border border-[#eff0f5] hover:bg-[#fafafa]"
          >
            <span className="flex items-center gap-2 font-medium text-[#212121]">
              <Download className="w-4 h-4 text-[var(--brand-primary)]" />
              {lang === 'bn' ? 'অ্যাপ ইনস্টল / ডাউনলোড (PWA)' : 'Install App (PWA)'}
            </span>
            <span className="text-[11px] font-bold text-[var(--brand-primary)]">
              {isInstalled ? 'Installed ✓' : 'Install'}
            </span>
          </button>
          {pushSupported && (
            <button
              type="button"
              onClick={enablePushNotifications}
              className="w-full flex items-center justify-between p-2.5 rounded border border-[#eff0f5] hover:bg-[#fafafa]"
            >
              <span className="flex items-center gap-2 font-medium text-[#212121]">
                <BellRing className="w-4 h-4 text-[#003e52]" />
                {lang === 'bn' ? 'পুশ নোটিফিকেশন' : 'Push Notifications'}
              </span>
              <span className="text-[11px] font-bold text-[#003e52]">
                {pushSubscribed ? 'Active ✓' : 'Enable'}
              </span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const fd = new FormData();
      fd.append('avatar', file);
      const res = await apiFetch<{ avatarUrl: string }>('/account/avatar', { method: 'POST', body: fd });
      setUser({ ...user, avatar_url: res.avatarUrl });
      showToast('Profile photo updated!', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/account/profile', { method: 'PATCH', body: JSON.stringify({ name, phone }) });
    setUser({ ...user, name, phone });
    showToast('Profile updated!', 'success');
  };

  const addAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/account/addresses', { method: 'POST', body: JSON.stringify({ ...addrForm, is_default: true }) });
    const r = await apiFetch<{ addresses: Record<string, unknown>[] }>('/account/addresses');
    setAddresses(r.addresses || []);
    setAddrForm({
      full_name: user.name,
      phone: user.phone || '',
      division: 'Dhaka',
      district: 'Dhaka - North',
      area: 'Gulshan',
      street_address: '',
    });
    showToast('Address saved!', 'success');
  };

  const cancelOrder = async (id: string) => {
    await apiFetch(`/orders/${id}/cancel`, { method: 'POST' });
    const r = await apiFetch<{ orders: Record<string, unknown>[]; items: Record<string, unknown>[] }>('/orders');
    setOrders(r.orders || []);
    showToast('Order cancelled & stock restored', 'info');
  };

  const submitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnOrderId) return;
    const fd = new FormData();
    fd.append('reason', retReason);
    fd.append('description', retDesc);
    if (retFiles) Array.from(retFiles).forEach((f) => fd.append('evidence', f));
    await apiFetch(`/orders/${returnOrderId}/return`, { method: 'POST', body: fd });
    setReturnOrderId(null);
    setRetReason('');
    setRetDesc('');
    showToast('Return request submitted!', 'success');
  };

  // Real Order Pipeline Counts
  const toPayOrders = orders.filter(
    (o) =>
      String(o.payment_status) === 'unpaid' &&
      String(o.payment_method) !== 'cod' &&
      !['cancelled', 'returned'].includes(String(o.order_status))
  );
  const toShipOrders = orders.filter((o) => ['pending', 'confirmed', 'processing'].includes(String(o.order_status)));
  const toReceiveOrders = orders.filter((o) => String(o.order_status) === 'shipped');
  const toReviewOrders = orders.filter((o) => String(o.order_status) === 'delivered');
  const returnCancelOrders = orders.filter((o) => ['cancelled', 'returned'].includes(String(o.order_status)));

  const filteredOrders =
    orderFilter === 'to_pay'
      ? toPayOrders
      : orderFilter === 'to_ship'
      ? toShipOrders
      : orderFilter === 'to_receive'
      ? toReceiveOrders
      : orderFilter === 'to_review'
      ? toReviewOrders
      : orderFilter === 'returns'
      ? returnCancelOrders
      : orders;

  const navTabs = [
    { key: 'overview', label: 'Account Hub', icon: LayoutDashboard },
    { key: 'orders', label: 'My Orders', icon: Package },
    { key: 'wishlist', label: 'My Wishlist', icon: Heart },
    { key: 'addresses', label: 'Address Book', icon: MapPin },
    { key: 'vouchers', label: 'Vouchers & Promos', icon: Ticket },
    { key: 'coins', label: 'Loyalty Coins', icon: Coins },
    { key: 'notifications', label: 'Notifications', icon: Bell },
    { key: 'profile', label: 'Profile & Settings', icon: Settings },
  ];

  const userInitials = (user.name || 'U')
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="max-w-[1188px] mx-auto px-3 py-4 pb-20 md:pb-8 grid grid-cols-1 md:grid-cols-12 gap-4">
      {/* Desktop Sidebar */}
      <aside className="hidden md:block md:col-span-3 bg-white border border-[#eff0f5] rounded-lg p-3 h-fit space-y-1">
        <div className="px-2 py-2 border-b border-[#eff0f5] mb-2 flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-full bg-[#ffeae0] text-[var(--brand-primary)] font-bold text-xs flex items-center justify-center overflow-hidden shrink-0">
            {user.avatar_url ? (
              <img src={user.avatar_url} alt={user.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
            ) : (
              userInitials
            )}
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-[#212121] truncate">{user.name}</div>
            <div className="text-[11px] text-[#757575] truncate">{user.email || user.phone}</div>
          </div>
        </div>
        {navTabs.map((nt) => {
          const Icon = nt.icon;
          return (
            <button
              key={nt.key}
              type="button"
              onClick={() => switchTab(nt.key, 'all')}
              className={`w-full text-left px-3 py-2 rounded text-xs font-medium flex items-center gap-2 ${
                tab === nt.key ? 'bg-[#fff7f2] text-[var(--brand-primary)] font-bold' : 'text-[#212121] hover:bg-[#f5f5f5]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{nt.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={logoutCustomer}
          className="w-full text-left px-3 py-2 rounded text-xs font-semibold text-[#b91c1c] hover:bg-[#fff1f2] flex items-center gap-2 mt-2 border-t border-[#eff0f5] pt-2.5"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Logout</span>
        </button>
      </aside>

      {/* Main Content */}
      <main className="md:col-span-9 min-w-0 space-y-3.5">
        {tab !== 'overview' && (
          <div className="md:hidden">
            <button
              type="button"
              onClick={() => switchTab('overview')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#212121] bg-white border border-[#eff0f5] px-3 py-1.5 rounded-full"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Account
            </button>
          </div>
        )}

        {tab === 'overview' && (
          <div className="space-y-3.5">
            {/* Daraz-Style Top Profile Header Card */}
            <div className="bg-gradient-to-br from-[#fff7f2] via-white to-[#f0f9ff] border border-[#ffeae0] rounded-lg p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="relative shrink-0">
                    <div className="w-16 h-16 rounded-full bg-white border-2 border-[var(--brand-primary)]/20 flex items-center justify-center overflow-hidden shadow-sm">
                      {user.avatar_url ? (
                        <img
                          src={user.avatar_url}
                          alt={user.name}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span className="text-lg font-extrabold text-[var(--brand-primary)]">{userInitials}</span>
                      )}
                    </div>
                    <label
                      title="Upload profile photo"
                      className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-white border border-[#e2e8f0] shadow flex items-center justify-center cursor-pointer hover:bg-[#f8fafc]"
                    >
                      <Camera className="w-3.5 h-3.5 text-[#475569]" />
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingAvatar}
                        className="hidden"
                        onChange={(e) => handleAvatarUpload(e.target.files?.[0])}
                      />
                    </label>
                  </div>

                  <div className="min-w-0">
                    <h1 className="text-base sm:text-lg font-extrabold text-[#212121] truncate">{user.name}</h1>
                    <div className="text-[11px] text-[#757575] truncate">{user.email || user.phone}</div>
                    <div className="mt-1.5 flex items-center flex-wrap gap-x-3 gap-y-1 text-xs">
                      <button
                        type="button"
                        onClick={() => switchTab('wishlist')}
                        className="hover:text-[var(--brand-primary)] tabular-nums"
                      >
                        <strong className="text-[#212121]">{wishlist.length}</strong>{' '}
                        <span className="text-[#757575]">Wishlist</span>
                      </button>
                      <span className="text-[#dadada]">•</span>
                      <button
                        type="button"
                        onClick={() => switchTab('orders', 'all')}
                        className="hover:text-[var(--brand-primary)] tabular-nums"
                      >
                        <strong className="text-[#212121]">{orders.length}</strong>{' '}
                        <span className="text-[#757575]">Orders</span>
                      </button>
                      <span className="text-[#dadada]">•</span>
                      <button
                        type="button"
                        onClick={() => switchTab('vouchers')}
                        className="hover:text-[var(--brand-primary)] tabular-nums"
                      >
                        <strong className="text-[#212121]">{vouchers.length}</strong>{' '}
                        <span className="text-[#757575]">Vouchers</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => switchTab('profile')}
                    aria-label="Account Settings"
                    className="p-2 rounded-full hover:bg-white/80 text-[#475569]"
                  >
                    <Settings className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={logoutCustomer}
                    aria-label="Logout"
                    className="md:hidden p-2 rounded-full hover:bg-[#fff1f2] text-[#b91c1c]"
                  >
                    <LogOut className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Coins & Vouchers Strip */}
              <div className="grid grid-cols-2 gap-2.5 mt-4">
                <button
                  type="button"
                  onClick={() => switchTab('coins')}
                  className="bg-white/95 border border-[#ffeae0] rounded-lg p-3 text-left flex items-center justify-between gap-2 hover:border-[var(--brand-primary)] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-[#757575] flex items-center gap-1">
                      <Coins className="w-3.5 h-3.5 text-[#f59e0b]" />
                      Loyalty Coins
                    </div>
                    <div className="text-sm sm:text-base font-extrabold text-[#212121] tabular-nums mt-0.5">
                      {user.coins_balance} Coins
                    </div>
                    <div className="text-[10px] font-semibold text-[var(--brand-primary)] mt-0.5">
                      Redeem at Checkout →
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#9e9e9e] shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => switchTab('vouchers')}
                  className="bg-white/95 border border-[#e0f2fe] rounded-lg p-3 text-left flex items-center justify-between gap-2 hover:border-[var(--brand-secondary)] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-[#757575] flex items-center gap-1">
                      <Ticket className="w-3.5 h-3.5 text-[var(--brand-secondary)]" />
                      Store Vouchers
                    </div>
                    <div className="text-sm sm:text-base font-extrabold text-[#212121] tabular-nums mt-0.5">
                      {vouchers.length} Available
                    </div>
                    <div className="text-[10px] font-semibold text-[var(--brand-secondary)] truncate mt-0.5">
                      {vouchers[0] ? `Code: ${vouchers[0].code}` : 'View Offers →'}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#9e9e9e] shrink-0" />
                </button>
              </div>
            </div>

            {/* My Orders 5-Status Pipeline */}
            <div className="bg-white border border-[#eff0f5] rounded-lg p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-[#212121]">My Orders</h2>
                <button
                  type="button"
                  onClick={() => switchTab('orders', 'all')}
                  className="text-xs font-medium text-[#757575] hover:text-[var(--brand-primary)] flex items-center gap-0.5"
                >
                  View All Orders
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-5 gap-1 text-center">
                {[
                  { key: 'to_pay' as const, label: 'To Pay', icon: Wallet, count: toPayOrders.length },
                  { key: 'to_ship' as const, label: 'To Ship', icon: Package, count: toShipOrders.length },
                  { key: 'to_receive' as const, label: 'To Receive', icon: Truck, count: toReceiveOrders.length },
                  { key: 'to_review' as const, label: 'To Review', icon: Star, count: toReviewOrders.length },
                  { key: 'returns' as const, label: 'Returns & Cancel', icon: RotateCcw, count: returnCancelOrders.length },
                ].map((st) => {
                  const Icon = st.icon;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => switchTab('orders', st.key)}
                      className="py-2 px-1 rounded hover:bg-[#fff7f2] flex flex-col items-center gap-1.5 min-h-[44px]"
                    >
                      <div className="relative">
                        <Icon className="w-5 h-5 text-[var(--brand-primary)]" />
                        {st.count > 0 && (
                          <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[var(--brand-primary)] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                            {st.count}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] sm:text-[11px] font-medium text-[#212121] leading-tight">
                        {st.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Recently Viewed (Real Live History) */}
            <div className="bg-white border border-[#eff0f5] rounded-lg p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-[#212121]">Recently Viewed</h2>
                <button
                  type="button"
                  onClick={() => navigate('/catalog')}
                  className="text-xs font-medium text-[#757575] hover:text-[var(--brand-primary)] flex items-center gap-0.5"
                >
                  View More
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {recentlyViewed.length === 0 ? (
                <div className="flex items-center justify-between gap-3 py-2">
                  <p className="text-xs text-[#757575]">Rediscover items you browse across {identity.site_name}.</p>
                  <button
                    type="button"
                    onClick={() => navigate('/catalog')}
                    className="px-4 py-1.5 bg-[var(--brand-primary)] text-white text-xs font-bold rounded shrink-0"
                  >
                    Explore Store
                  </button>
                </div>
              ) : (
                <div className="flex gap-2.5 overflow-x-auto pb-1">
                  {recentlyViewed.slice(0, 10).map((p) => {
                    const price = Number(p.discount_price || p.base_price);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => navigate(`/products/${p.slug}`)}
                        className="w-24 sm:w-28 shrink-0 text-left border border-[#eff0f5] rounded overflow-hidden hover:border-[var(--brand-primary)] bg-white"
                      >
                        <div className="aspect-square bg-[#fafafa] relative">
                          <SmartImage primaryUrl={p.primary_image} backupUrl={p.backup_image} alt={p.title_en} />
                          {p.discount_pct > 0 && (
                            <span className="absolute top-1 left-1 px-1 py-0.5 bg-[#ff330c] text-white text-[9px] font-bold rounded-[2px]">
                              -{p.discount_pct}%
                            </span>
                          )}
                        </div>
                        <div className="p-1.5">
                          <div className="text-[11px] font-medium text-[#212121] line-clamp-1">{p.title_en}</div>
                          <div className="text-xs font-bold text-[var(--brand-primary)] tabular-nums">
                            {identity.currency_symbol}
                            {price.toLocaleString()}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Real Services & Tools Grid (Zero Fake/Demo Links) */}
            <div className="bg-white border border-[#eff0f5] rounded-lg p-4">
              <h2 className="text-sm font-bold text-[#212121] mb-3">Account Services</h2>
              <div className="grid grid-cols-4 gap-2 text-center text-[11px]">
                {[
                  { label: 'Address Book', icon: MapPin, bg: 'bg-[#fff7f2] text-[#f85606]', action: () => switchTab('addresses') },
                  { label: 'My Wishlist', icon: Heart, bg: 'bg-[#fff1f2] text-[#e11d48]', action: () => switchTab('wishlist') },
                  { label: 'Vouchers', icon: Ticket, bg: 'bg-[#fefce8] text-[#d97706]', action: () => switchTab('vouchers') },
                  { label: 'Track Order', icon: Truck, bg: 'bg-[#ecfdf5] text-[#059669]', action: () => navigate('/track-order') },
                  { label: 'Return Order', icon: RotateCcw, bg: 'bg-[#fff7f2] text-[#f85606]', action: () => navigate('/returns') },
                  { label: 'Messages', icon: MessageCircle, bg: 'bg-[#f0f9ff] text-[#0284c7]', action: () => openChatWithProduct(null) },
                  {
                    label: 'Notifications',
                    icon: Bell,
                    bg: 'bg-[#f5f3ff] text-[#7c3aed]',
                    badge: unreadNotifCount,
                    action: () => navigate('/notifications'),
                  },
                  { label: 'Help Center', icon: HelpCircle, bg: 'bg-[#f8fafc] text-[#475569]', action: () => navigate('/page/help-center') },
                  { label: 'Profile Settings', icon: Settings, bg: 'bg-[#f1f5f9] text-[#334155]', action: () => switchTab('profile') },
                  { label: isInstalled ? 'App Installed' : 'Install App', icon: Download, bg: 'bg-[#fff7f2] text-[#f85606]', action: handleInstallApp },
                  { label: pushSubscribed ? 'Push ON' : 'Push Alerts', icon: BellRing, bg: 'bg-[#ecfdf5] text-[#00a650]', action: enablePushNotifications },
                  { label: lang === 'en' ? 'বাংলা ভাষা' : 'English', icon: Globe, bg: 'bg-[#f0f9ff] text-[#0284c7]', action: () => setLang(lang === 'en' ? 'bn' : 'en') },
                ].map((srv) => {
                  const Icon = srv.icon;
                  return (
                    <button
                      key={srv.label}
                      type="button"
                      onClick={srv.action}
                      className="p-2 rounded hover:bg-[#fafafa] flex flex-col items-center gap-1.5 min-h-[44px]"
                    >
                      <div className={`relative w-10 h-10 rounded-xl ${srv.bg} flex items-center justify-center`}>
                        <Icon className="w-5 h-5" />
                        {typeof srv.badge === 'number' && srv.badge > 0 && (
                          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#ff330c] text-white text-[9px] font-bold flex items-center justify-center">
                            {srv.badge}
                          </span>
                        )}
                      </div>
                      <span className="font-medium text-[#212121] leading-tight">{srv.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === 'profile' && (
          <div className="bg-white border border-[#eff0f5] rounded-lg p-5 space-y-5">
            <h2 className="text-base font-bold">Manage My Profile</h2>
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-full bg-[#ffeae0] text-[var(--brand-primary)] font-bold flex items-center justify-center overflow-hidden border">
                {user.avatar_url ? (
                  <img src={user.avatar_url} alt={user.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                ) : (
                  userInitials
                )}
              </div>
              <label className="px-3.5 py-2 border border-[#e2e8f0] rounded text-xs font-semibold cursor-pointer hover:bg-[#f8fafc] inline-flex items-center gap-1.5">
                <Camera className="w-4 h-4" />
                {uploadingAvatar ? 'Uploading...' : 'Change Photo'}
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingAvatar}
                  className="hidden"
                  onChange={(e) => handleAvatarUpload(e.target.files?.[0])}
                />
              </label>
            </div>

            <form onSubmit={saveProfile} className="max-w-md space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Full Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#eff0f5] rounded"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Phone</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#eff0f5] rounded"
                />
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button type="submit" className="px-5 py-2 bg-[var(--brand-primary)] text-white text-xs font-bold rounded">
                  Save Changes
                </button>
                <button
                  type="button"
                  onClick={logoutCustomer}
                  className="px-4 py-2 border border-[#fecaca] text-[#b91c1c] text-xs font-semibold rounded hover:bg-[#fff1f2]"
                >
                  Logout
                </button>
              </div>
            </form>

            <div className="pt-4 border-t border-[#eff0f5] space-y-2.5 max-w-md text-xs">
              <h3 className="text-xs font-bold text-[#757575] uppercase">
                {lang === 'bn' ? 'অ্যাপ ও নোটিফিকেশন সেটিংস' : 'App & Preferences'}
              </h3>
              <div className="flex items-center justify-between p-2.5 border border-[#eff0f5] rounded">
                <span className="flex items-center gap-2 font-medium">
                  <Globe className="w-4 h-4 text-[var(--brand-secondary)]" />
                  {lang === 'bn' ? 'ভাষা (Language)' : 'Store Language'}
                </span>
                <button
                  type="button"
                  onClick={() => setLang(lang === 'en' ? 'bn' : 'en')}
                  className="px-3 py-1 bg-[#eff0f5] rounded font-bold"
                >
                  {lang === 'en' ? 'Switch to বাংলা' : 'Switch to English'}
                </button>
              </div>
              <div className="flex items-center justify-between p-2.5 border border-[#eff0f5] rounded">
                <span className="flex items-center gap-2 font-medium">
                  <Download className="w-4 h-4 text-[var(--brand-primary)]" />
                  {lang === 'bn' ? 'অ্যাপ ইনস্টল (PWA)' : 'Mobile / Desktop App (PWA)'}
                </span>
                <button
                  type="button"
                  onClick={handleInstallApp}
                  className="px-3 py-1 bg-[var(--brand-primary)] text-white rounded font-bold"
                >
                  {isInstalled ? 'Installed ✓' : 'Install App'}
                </button>
              </div>
              {pushSupported && (
                <div className="flex items-center justify-between p-2.5 border border-[#eff0f5] rounded">
                  <span className="flex items-center gap-2 font-medium">
                    <BellRing className="w-4 h-4 text-[#00a650]" />
                    {lang === 'bn' ? 'পুশ নোটিফিকেশন' : 'Push Notifications'}
                  </span>
                  <button
                    type="button"
                    onClick={enablePushNotifications}
                    className={`px-3 py-1 rounded font-bold ${
                      pushSubscribed ? 'bg-[#dcfce7] text-[#15803d]' : 'bg-[#003e52] text-white'
                    }`}
                  >
                    {pushSubscribed ? 'Enabled ✓' : 'Enable Push'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'orders' && (
          <div className="bg-white border border-[#eff0f5] rounded-lg p-4 sm:p-5 space-y-3">
            <h2 className="text-base font-bold">My Orders ({filteredOrders.length})</h2>
            <div className="flex flex-wrap gap-1.5 pb-1">
              {(
                [
                  ['all', 'All'],
                  ['to_pay', 'To Pay'],
                  ['to_ship', 'To Ship'],
                  ['to_receive', 'To Receive'],
                  ['to_review', 'To Review'],
                  ['returns', 'Returns & Cancel'],
                ] as [OrderFilterKey, string][]
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setOrderFilter(k)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-semibold border ${
                    orderFilter === k
                      ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                      : 'bg-[#fafafa] text-[#616161] border-[#eff0f5]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {filteredOrders.length === 0 ? (
              <p className="text-xs text-[#757575] py-6 text-center">No orders in this status.</p>
            ) : (
              filteredOrders.map((o) => {
                const oid = String(o.id);
                const myItems = orderItems.filter((i) => i.order_id === oid);
                const st = String(o.order_status);
                return (
                  <div key={oid} className="border border-[#eff0f5] rounded p-3.5 text-xs space-y-2">
                    <div className="flex flex-wrap justify-between items-center gap-2 border-b border-[#eff0f5] pb-2">
                      <div>
                        <span className="font-mono font-bold text-[#212121]">{String(o.order_number)}</span>
                        <span className="ml-2 text-[#757575]">{new Date(String(o.created_at)).toLocaleDateString()}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-[#f5f5f5] font-bold uppercase text-[11px]">{st}</span>
                        <button
                          type="button"
                          onClick={() => navigate(`/order-success/${o.order_number}`)}
                          className="text-[var(--brand-secondary)] font-semibold hover:underline"
                        >
                          Invoice
                        </button>
                      </div>
                    </div>
                    {myItems.map((it, idx) => {
                      const isGift = Boolean(it.is_free_gift) || (Number(it.unit_price) === 0 && String(it.title_snapshot || '').includes('[FREE GIFT]'));
                      return (
                        <div key={idx} className={`flex items-center justify-between gap-2 ${isGift ? 'bg-emerald-50/70 px-2 py-1 rounded' : ''}`}>
                          <span className="truncate flex items-center gap-1.5">
                            {isGift && (
                              <span className="px-1.5 py-0.5 bg-emerald-600 text-white text-[9px] font-extrabold rounded shrink-0">
                                FREE GIFT
                              </span>
                            )}
                            <span>
                              {String(it.title_snapshot)} × {String(it.quantity)}
                            </span>
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            {st === 'delivered' && Boolean(it.product_id) && !isGift && (
                              <button
                                type="button"
                                onClick={() => navigate(`/products/${String(it.product_slug || it.product_id)}`)}
                                className="text-[11px] font-semibold text-[var(--brand-primary)] hover:underline"
                              >
                                Write Review
                              </button>
                            )}
                            <span className={`font-semibold tabular-nums ${isGift ? 'text-emerald-700' : ''}`}>
                              {isGift ? 'FREE (৳0)' : `${identity.currency_symbol}${Number(it.unit_price).toLocaleString()}`}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                    <div className="flex flex-wrap justify-between items-center gap-2 pt-2 border-t border-[#eff0f5]">
                      <div className="font-bold text-sm tabular-nums">
                        Total: {identity.currency_symbol}
                        {Number(o.total_amount).toLocaleString()}
                      </div>
                      <div className="flex gap-2">
                        {(st === 'pending' || st === 'confirmed') && (
                          <button
                            type="button"
                            onClick={() => cancelOrder(oid)}
                            className="px-3 py-1 border border-[#b91c1c] text-[#b91c1c] rounded text-[11px] font-semibold"
                          >
                            Cancel Order
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const contactVal = user.phone || user.email || '';
                            if (contactVal) {
                              navigate(
                                `/returns?orderNumber=${encodeURIComponent(String(o.order_number))}&contact=${encodeURIComponent(String(contactVal))}`
                              );
                            } else {
                              setReturnOrderId(oid);
                            }
                          }}
                          className="px-3 py-1 border border-[var(--brand-primary)] text-[var(--brand-primary)] rounded text-[11px] font-semibold"
                        >
                          Request Return
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'wishlist' && (
          <div className="bg-white border border-[#eff0f5] rounded-lg p-5">
            <h2 className="text-base font-bold mb-3">My Wishlist ({wishlist.length})</h2>
            {wishlist.length === 0 ? (
              <p className="text-xs text-[#757575]">No saved items in wishlist.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                {wishlist.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'addresses' && (
          <div className="bg-white border border-[#eff0f5] rounded-lg p-5 space-y-4">
            <h2 className="text-base font-bold">Saved Delivery Addresses</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {addresses.map((a) => (
                <div key={String(a.id)} className="border border-[#eff0f5] rounded p-3 text-xs flex justify-between gap-2">
                  <div>
                    <div className="font-bold">
                      {String(a.full_name)} · {String(a.phone)}
                    </div>
                    <div className="text-[#757575]">
                      {String(a.street_address)}, {String(a.area)}, {String(a.district)}, {String(a.division)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/account/addresses/${a.id}`, { method: 'DELETE' });
                      setAddresses((prev) => prev.filter((x) => x.id !== a.id));
                    }}
                    className="text-[#b91c1c] text-[11px] shrink-0"
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
            <form onSubmit={addAddress} className="space-y-3 pt-3 border-t border-[#eff0f5] text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  required
                  placeholder="Receiver Full Name"
                  value={addrForm.full_name}
                  onChange={(e) => setAddrForm({ ...addrForm, full_name: e.target.value })}
                  className="px-3 py-2 border border-[#eff0f5] rounded"
                />
                <input
                  required
                  placeholder="Phone (01XXXXXXXXX)"
                  value={addrForm.phone}
                  onChange={(e) => setAddrForm({ ...addrForm, phone: e.target.value })}
                  className="px-3 py-2 border border-[#eff0f5] rounded"
                />
              </div>

              <LocationSelector
                division={addrForm.division}
                district={addrForm.district}
                area={addrForm.area}
                lang={lang}
                onChange={(next) =>
                  setAddrForm({ ...addrForm, division: next.division, district: next.district, area: next.area })
                }
              />

              <input
                required
                placeholder="House, Road, Flat details"
                value={addrForm.street_address}
                onChange={(e) => setAddrForm({ ...addrForm, street_address: e.target.value })}
                className="w-full px-3 py-2 border border-[#eff0f5] rounded"
              />
              <button type="submit" className="w-full sm:w-auto px-6 py-2.5 bg-[var(--brand-primary)] text-white font-bold rounded">
                Save Address
              </button>
            </form>
          </div>
        )}

        {tab === 'vouchers' && (
          <div className="bg-white border border-[#eff0f5] rounded-lg p-5 space-y-3">
            <h2 className="text-base font-bold">Available Store Vouchers ({vouchers.length})</h2>
            {vouchers.length === 0 ? (
              <p className="text-xs text-[#757575]">No active vouchers right now.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {vouchers.map((v) => (
                  <div
                    key={v.id}
                    className="p-3.5 rounded border border-dashed border-[var(--brand-primary)] bg-[#fff7f2] flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-extrabold text-sm text-[var(--brand-primary)]">
                        {v.type === 'percent'
                          ? `${v.value}% OFF`
                          : v.type === 'free_shipping'
                          ? 'FREE SHIPPING'
                          : `${identity.currency_symbol}${Number(v.value).toLocaleString()} OFF`}
                      </div>
                      <div className="font-mono font-bold text-[#212121] mt-0.5">{v.code}</div>
                      <div className="text-[11px] text-[#757575]">
                        Min spend {identity.currency_symbol}
                        {Number(v.min_spend).toLocaleString()} · Expires {new Date(v.expires_at).toLocaleDateString()}
                      </div>
                      {Array.isArray(v.applicable_products) && v.applicable_products.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {v.applicable_products.map((ap) => (
                            <button
                              key={ap.id}
                              type="button"
                              onClick={() => navigate(`/products/${ap.slug}`)}
                              className="px-1.5 py-0.5 bg-white border border-[#ffeae0] rounded text-[10px] font-semibold text-[#003e52] hover:underline"
                            >
                              For: {ap.title_en}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(v.code);
                        showToast(`Voucher ${v.code} copied! Apply at Cart.`, 'success');
                      }}
                      className="px-3 py-1.5 bg-[var(--brand-primary)] text-white font-bold rounded flex items-center gap-1 shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'coins' && (
          <div className="bg-white border border-[#eff0f5] rounded-lg p-5 space-y-3">
            <h2 className="text-base font-bold">My Loyalty Coins</h2>
            <div className="p-4 bg-[#fff7f2] border border-[#ffeae0] rounded text-sm flex items-center justify-between">
              <div>
                Available Balance:{' '}
                <strong className="text-[var(--brand-primary)] text-lg tabular-nums">{user.coins_balance} Coins</strong>
              </div>
              <button
                type="button"
                onClick={() => navigate('/cart')}
                className="px-4 py-2 bg-[var(--brand-primary)] text-white text-xs font-bold rounded"
              >
                Use at Checkout
              </button>
            </div>
            <p className="text-xs text-[#757575]">
              Earn coins automatically when orders are delivered and redeem them directly inside Checkout.
            </p>
          </div>
        )}

        {tab === 'notifications' && (
          <div className="bg-white border border-[#eff0f5] rounded-lg p-5 space-y-2">
            <h2 className="text-base font-bold">Notifications</h2>
            {notifications.length === 0 ? (
              <p className="text-xs text-[#757575]">No notifications yet.</p>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={async () => {
                    await apiFetch(`/notifications/${n.id}/read`, { method: 'PATCH' });
                    refreshNotifications();
                  }}
                  className={`p-3 border rounded text-xs cursor-pointer ${
                    !n.is_read ? 'bg-[#fff7f2] border-[#ffeae0]' : 'border-[#eff0f5]'
                  }`}
                >
                  <div className="font-bold">{n.title}</div>
                  <div className="text-[#757575]">{n.body}</div>
                </div>
              ))
            )}
          </div>
        )}
      </main>

      {returnOrderId && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={submitReturn} className="bg-white rounded p-5 max-w-md w-full space-y-3 text-xs">
            <h3 className="text-sm font-bold">Request Return / Refund</h3>
            <input
              required
              placeholder="Reason (e.g. Damaged item, Wrong size)"
              value={retReason}
              onChange={(e) => setRetReason(e.target.value)}
              className="w-full px-3 py-2 border rounded"
            />
            <textarea
              rows={3}
              placeholder="Details"
              value={retDesc}
              onChange={(e) => setRetDesc(e.target.value)}
              className="w-full px-3 py-2 border rounded"
            />
            <input type="file" multiple accept="image/*" onChange={(e) => setRetFiles(e.target.files)} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReturnOrderId(null)} className="px-3 py-1.5 border rounded">
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 bg-[var(--brand-primary)] text-white font-bold rounded">
                Submit
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
