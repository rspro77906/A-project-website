import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, getCustomerToken, setCustomerToken } from '../lib/apiClient.ts';
import { dictionary, type DictKey, type LangCode } from '../lib/i18n.ts';
import type {
  BrandItem,
  CartLine,
  CategoryNode,
  CustomerUser,
  DeliveryZone,
  ProductSummary,
  StoreIdentity,
  ThemeConfig,
} from '../types/store.ts';

interface PendingAction {
  type: 'wishlist' | 'buy_now' | 'checkout' | 'add_to_cart' | 'cart';
  payload?: { productId: string; variantId?: string | null; quantity?: number };
}

interface RealtimeNotification {
  id: string;
  title: string;
  body: string;
  link?: string;
  is_read?: boolean;
  created_at?: string;
}

interface LoyaltyConfig {
  coins_per_100_bdt: number;
  bdt_per_coin_redeem: number;
  max_coins_percent_per_order: number;
}

interface StoreContextValue {
  initialized: boolean | null;
  loadingBootstrap: boolean;
  identity: StoreIdentity;
  theme: ThemeConfig;
  iconOverrides: Record<string, string>;
  homepageSections: { key: string; label: string; enabled: boolean }[];
  footerConfig: {
    customer_care: { label: string; url: string }[];
    about_links: { label: string; url: string }[];
    payment_badges: string[];
  };
  paymentConfig: Record<string, unknown>;
  loyaltyConfig: LoyaltyConfig;
  authSecurityConfig: {
    google_oauth_enabled: boolean;
    google_client_id: string;
    email_otp_signup_required: boolean;
    turnstile_enabled: boolean;
    turnstile_site_key: string;
  };
  deliveryConfig: {
    structured_location_enabled: boolean;
  };
  categories: CategoryNode[];
  brands: BrandItem[];
  lang: LangCode;
  setLang: (lang: LangCode) => void;
  t: (key: DictKey) => string;
  user: CustomerUser | null;
  setUser: (u: CustomerUser | null) => void;
  logoutCustomer: () => Promise<void>;
  cart: CartLine[];
  cartCount: number;
  refreshCart: () => Promise<void>;
  addToCart: (product: ProductSummary, variantId?: string | null, quantity?: number) => Promise<void>;
  wishlistIds: string[];
  toggleWishlist: (productId: string) => Promise<void>;
  compareList: ProductSummary[];
  toggleCompare: (product: ProductSummary) => void;
  recentlyViewed: ProductSummary[];
  recordViewed: (product: ProductSummary) => void;
  selectedZone: DeliveryZone | null;
  setSelectedZone: (z: DeliveryZone) => void;
  notifications: RealtimeNotification[];
  unreadNotifCount: number;
  refreshNotifications: () => Promise<void>;
  pushSupported: boolean;
  pushPermission: NotificationPermission | 'unsupported';
  pushSubscribed: boolean;
  enablePushNotifications: () => Promise<boolean>;
  authModalOpen: boolean;
  authModalMode: 'login' | 'register' | 'forgot';
  openAuthModal: (mode?: 'login' | 'register' | 'forgot', pending?: PendingAction) => void;
  closeAuthModal: () => void;
  handleAuthSuccess: (user: CustomerUser, token?: string) => Promise<void>;
  chatOpen: boolean;
  setChatOpen: (open: boolean) => void;
  chatProductAttach: ProductSummary | null;
  openChatWithProduct: (p?: ProductSummary | null) => void;
  pwaModalOpen: boolean;
  setPwaModalOpen: (open: boolean) => void;
  refreshBootstrap: () => Promise<void>;
  navigate: (path: string) => void;
  currentPath: string;
  toast: { message: string; type: 'success' | 'error' | 'info' } | null;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const defaultIdentity: StoreIdentity = {
  site_name: 'My Store',
  tagline: 'Trusted Online Marketplace',
  currency_symbol: '৳',
  currency_code: 'BDT',
  default_language: 'en',
  support_email: '',
  support_phone: '',
  logo_url: '',
  logo_dark_url: '',
  favicon_url: '/icon.svg',
  pwa_icon_192: '/pwa-192x192.png',
  pwa_icon_512: '/pwa-512x512.png',
  dbid_number: '',
  copyright_text: 'All Rights Reserved.',
  social_links: {},
};

const defaultTheme: ThemeConfig = {
  color_preset: 'Daraz Orange',
  brand_primary: '#f85606',
  brand_primary_hover: '#d94802',
  brand_secondary: '#2abbe8',
  brand_secondary_hover: '#1da3ce',
  bg_canvas: '#f5f5f5',
  bg_surface: '#ffffff',
  bg_footer: '#f4f4f6',
  admin_sidebar_bg: '#0f172a',
  border_radius_style: 'classic',
  card_shadow: 'subtle',
  header_style: 'classic_sticky',
  product_card_style: 'daraz_classic',
  desktop_grid_cols: 6,
  font_family: 'Plus Jakarta Sans',
};

const defaultLoyalty: LoyaltyConfig = {
  coins_per_100_bdt: 1,
  bdt_per_coin_redeem: 1,
  max_coins_percent_per_order: 20,
};

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentPath, setCurrentPath] = useState<string>(() => window.location.pathname + window.location.search);
  const [initialized, setInitialized] = useState<boolean | null>(null);
  const [loadingBootstrap, setLoadingBootstrap] = useState(true);
  const [identity, setIdentity] = useState<StoreIdentity>(defaultIdentity);
  const [theme, setTheme] = useState<ThemeConfig>(defaultTheme);
  const [iconOverrides, setIconOverrides] = useState<Record<string, string>>({});
  const [homepageSections, setHomepageSections] = useState<{ key: string; label: string; enabled: boolean }[]>([]);
  const [footerConfig, setFooterConfig] = useState<StoreContextValue['footerConfig']>({
    customer_care: [],
    about_links: [],
    payment_badges: ['COD', 'bKash', 'Nagad', 'Rocket', 'Visa', 'Mastercard'],
  });
  const [paymentConfig, setPaymentConfig] = useState<Record<string, unknown>>({});
  const [loyaltyConfig, setLoyaltyConfig] = useState<LoyaltyConfig>(defaultLoyalty);
  const [vapidPublicKey, setVapidPublicKey] = useState('');
  const [authSecurityConfig, setAuthSecurityConfig] = useState<StoreContextValue['authSecurityConfig']>({
    google_oauth_enabled: false,
    google_client_id: '',
    email_otp_signup_required: true,
    turnstile_enabled: false,
    turnstile_site_key: '',
  });
  const [deliveryConfig, setDeliveryConfig] = useState<StoreContextValue['deliveryConfig']>({
    structured_location_enabled: true,
  });
  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [brands, setBrands] = useState<BrandItem[]>([]);
  const [lang, setLangState] = useState<LangCode>(() => {
    const saved = localStorage.getItem('store_lang');
    return saved === 'bn' ? 'bn' : 'en';
  });

  const [user, setUser] = useState<CustomerUser | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [compareList, setCompareList] = useState<ProductSummary[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('compare_list') || '[]');
    } catch {
      return [];
    }
  });
  const [recentlyViewed, setRecentlyViewed] = useState<ProductSummary[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('recently_viewed') || '[]');
    } catch {
      return [];
    }
  });
  const [selectedZone, setSelectedZoneState] = useState<DeliveryZone | null>(() => {
    try {
      return JSON.parse(localStorage.getItem('selected_zone') || 'null');
    } catch {
      return null;
    }
  });

  const [notifications, setNotifications] = useState<RealtimeNotification[]>([]);
  const pushSupported =
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window;
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [pushSubscribed, setPushSubscribed] = useState(false);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | 'forgot'>('register');
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatProductAttach, setChatProductAttach] = useState<ProductSummary | null>(null);
  const [pwaModalOpen, setPwaModalOpen] = useState(false);
  const [toast, setToast] = useState<StoreContextValue['toast']>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3600);
  }, []);

  const navigate = useCallback((path: string) => {
    window.history.pushState({}, '', path);
    setCurrentPath(window.location.pathname + window.location.search);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    // Remove any legacy guest cart storage so cart is strictly account-gated
    localStorage.removeItem('guest_cart');
    const onPop = () => setCurrentPath(window.location.pathname + window.location.search);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const applyThemeTokens = useCallback((tc: ThemeConfig, idn: StoreIdentity) => {
    const root = document.documentElement;
    root.style.setProperty('--brand-primary', tc.brand_primary || '#f85606');
    root.style.setProperty('--brand-primary-hover', tc.brand_primary_hover || '#d94802');
    root.style.setProperty('--brand-secondary', tc.brand_secondary || '#2abbe8');
    root.style.setProperty('--brand-secondary-hover', tc.brand_secondary_hover || '#1da3ce');
    root.style.setProperty('--bg-canvas', tc.bg_canvas || '#f5f5f5');
    root.style.setProperty('--bg-surface', tc.bg_surface || '#ffffff');
    root.style.setProperty('--bg-footer', tc.bg_footer || '#f4f4f6');
    root.style.setProperty('--admin-sidebar-bg', tc.admin_sidebar_bg || '#0f172a');

    const radiusMap = { sharp: '0px', classic: '4px', rounded: '8px', pill: '12px' };
    const shadowMap = {
      none: 'none',
      subtle: '0 1px 2px rgba(0,0,0,0.06)',
      elevated: '0 4px 12px rgba(0,0,0,0.1)',
    };
    root.style.setProperty('--radius-card', radiusMap[tc.border_radius_style] || '4px');
    root.style.setProperty('--radius-btn', radiusMap[tc.border_radius_style] || '4px');
    root.style.setProperty('--shadow-card', shadowMap[tc.card_shadow] || '0 1px 2px rgba(0,0,0,0.06)');
    root.style.setProperty(
      '--font-store',
      `'${tc.font_family || 'Plus Jakarta Sans'}', 'Hind Siliguri', sans-serif`
    );

    if (idn.site_name) document.title = idn.site_name;
  }, []);

  const refreshBootstrap = useCallback(async () => {
    try {
      const [setupStatus, boot] = await Promise.all([
        apiFetch<{ initialized: boolean }>('/setup/status'),
        apiFetch<{
          settings: Record<string, unknown>;
          categories: CategoryNode[];
          brands: BrandItem[];
          vapidPublicKey?: string;
        }>('/bootstrap'),
      ]);
      setInitialized(setupStatus.initialized);
      const idn = { ...defaultIdentity, ...((boot.settings.store_identity as Partial<StoreIdentity>) || {}) };
      const tc = { ...defaultTheme, ...((boot.settings.theme_config as Partial<ThemeConfig>) || {}) };
      setIdentity(idn);
      setTheme(tc);
      applyThemeTokens(tc, idn);
      setIconOverrides((boot.settings.icon_overrides as Record<string, string>) || {});
      setHomepageSections((boot.settings.homepage_sections as { key: string; label: string; enabled: boolean }[]) || []);
      if (boot.settings.footer_config) {
        setFooterConfig(boot.settings.footer_config as StoreContextValue['footerConfig']);
      }
      setPaymentConfig((boot.settings.payment_config as Record<string, unknown>) || {});
      if (boot.settings.loyalty_config) {
        const lc = boot.settings.loyalty_config as Partial<LoyaltyConfig & { coin_value_bdt?: number; max_redeem_pct?: number }>;
        setLoyaltyConfig({
          coins_per_100_bdt: Number(lc.coins_per_100_bdt ?? 1),
          bdt_per_coin_redeem: Number(lc.bdt_per_coin_redeem ?? lc.coin_value_bdt ?? 1),
          max_coins_percent_per_order: Number(lc.max_coins_percent_per_order ?? lc.max_redeem_pct ?? 20),
        });
      }
      if (boot.settings.auth_security_config) {
        setAuthSecurityConfig(boot.settings.auth_security_config as StoreContextValue['authSecurityConfig']);
      }
      if (boot.settings.delivery_config) {
        const dc = boot.settings.delivery_config as { structured_location_enabled?: boolean };
        setDeliveryConfig({ structured_location_enabled: dc.structured_location_enabled !== false });
      }
      if (boot.vapidPublicKey) setVapidPublicKey(boot.vapidPublicKey);
      setCategories(boot.categories || []);
      setBrands(boot.brands || []);

      // Validate localStorage recently_viewed and compare_list against live published products
      apiFetch<{ ids: string[] }>('/products/active-ids')
        .then((res) => {
          const liveSet = new Set(res.ids || []);
          setRecentlyViewed((prev) => {
            const filtered = prev.filter((p) => liveSet.has(p.id));
            if (filtered.length !== prev.length) {
              localStorage.setItem('recently_viewed', JSON.stringify(filtered));
            }
            return filtered;
          });
          setCompareList((prev) => {
            const filtered = prev.filter((p) => liveSet.has(p.id));
            if (filtered.length !== prev.length) {
              localStorage.setItem('compare_list', JSON.stringify(filtered));
            }
            return filtered;
          });
        })
        .catch(() => {});
    } catch {
      // Ignore boot errors before init
    } finally {
      setLoadingBootstrap(false);
    }
  }, [applyThemeTokens]);

  const refreshCart = useCallback(async () => {
    try {
      const res = await apiFetch<{ items: CartLine[] }>('/cart');
      setCart(res.items || []);
    } catch {
      setCart([]);
    }
  }, []);

  const refreshWishlist = useCallback(async () => {
    try {
      const res = await apiFetch<{ items: { id: string }[] }>('/wishlist');
      setWishlistIds((res.items || []).map((i) => i.id));
    } catch {
      setWishlistIds([]);
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await apiFetch<{ notifications: RealtimeNotification[] }>('/notifications');
      setNotifications(res.notifications || []);
    } catch {
      setNotifications([]);
    }
  }, []);

  const syncExistingPushSubscription = useCallback(async () => {
    if (!pushSupported) return;
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      setPushSubscribed(Boolean(sub));
      if (sub && user) {
        await apiFetch('/notifications/push-subscribe', {
          method: 'POST',
          body: JSON.stringify({ endpoint: sub.endpoint, keys: sub.toJSON().keys }),
        }).catch(() => {});
      }
    } catch {
      // ignore service worker check error
    }
  }, [pushSupported, user]);

  useEffect(() => {
    refreshBootstrap();
    apiFetch<{ user: CustomerUser }>('/auth/me')
      .then((res) => {
        setUser(res.user);
        refreshCart();
        refreshWishlist();
        refreshNotifications();
      })
      .catch(() => {
        setUser(null);
      });
  }, [refreshBootstrap, refreshCart, refreshWishlist, refreshNotifications]);

  useEffect(() => {
    if (pushSupported && Notification.permission === 'granted') {
      syncExistingPushSubscription();
    }
  }, [pushSupported, user, syncExistingPushSubscription]);

  // Real-time WebSocket connection with automatic reconnect
  useEffect(() => {
    let closedByCleanup = false;
    let ws: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const connect = () => {
      if (closedByCleanup) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const token = getCustomerToken() || '';
      ws = new WebSocket(`${proto}//${window.location.host}/ws?mode=customer&token=${encodeURIComponent(token)}`);
      ws.onopen = () => {
        attempt = 0;
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data) as { event: string; payload: RealtimeNotification };
          if (msg.event === 'notification:new') {
            setNotifications((prev) =>
              prev.some((x) => x.id === msg.payload.id) ? prev : [msg.payload, ...prev]
            );
            showToast(msg.payload.title, 'info');
          } else if (msg.event === 'notification:broadcast') {
            window.dispatchEvent(new CustomEvent('store:broadcast_received', { detail: msg.payload }));
            showToast(`🔔 ${msg.payload.title}`, 'info');
          } else if (msg.event === 'order:status_changed') {
            refreshNotifications();
          }
        } catch {
          // Ignore malformed WS message
        }
      };
      ws.onclose = () => {
        if (closedByCleanup) return;
        const delay = Math.min(15000, 1500 * Math.pow(2, attempt));
        attempt += 1;
        retryTimer = setTimeout(connect, delay);
      };
    };

    connect();
    return () => {
      closedByCleanup = true;
      if (retryTimer) clearTimeout(retryTimer);
      ws?.close();
    };
  }, [user, refreshNotifications, showToast]);

  const setLang = (next: LangCode) => {
    setLangState(next);
    localStorage.setItem('store_lang', next);
  };

  const t = useCallback((key: DictKey) => dictionary[lang][key] || dictionary.en[key], [lang]);

  const logoutCustomer = async () => {
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
    setCustomerToken(null);
    setUser(null);
    setCart([]);
    setWishlistIds([]);
    setNotifications([]);
    showToast(lang === 'bn' ? 'সফলভাবে লগআউট হয়েছে' : 'Logged out successfully', 'info');
  };

  const openAuthModal = useCallback((mode: 'login' | 'register' | 'forgot' = 'register', pending?: PendingAction) => {
    setAuthModalMode(mode);
    setPendingAction(pending || null);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = () => {
    setAuthModalOpen(false);
    setPendingAction(null);
  };

  const enablePushNotifications = async (): Promise<boolean> => {
    if (!pushSupported) {
      showToast(lang === 'bn' ? 'এই ব্রাউজারে পুশ নোটিফিকেশন সাপোর্ট করে না' : 'Push notifications are not supported in this browser', 'error');
      return false;
    }
    if (!user) {
      openAuthModal('register');
      showToast(lang === 'bn' ? 'নোটিফিকেশন চালু করতে অ্যাকাউন্ট খুলুন' : 'Create an account to receive push alerts', 'info');
      return false;
    }
    const perm = await Notification.requestPermission();
    setPushPermission(perm);
    if (perm !== 'granted') {
      showToast(lang === 'bn' ? 'নোটিফিকেশন অনুমতি দেওয়া হয়নি' : 'Notification permission was denied', 'error');
      return false;
    }
    try {
      let pubKey = vapidPublicKey;
      if (!pubKey) {
        const keyRes = await apiFetch<{ publicKey: string }>('/notifications/vapid-public-key');
        pubKey = keyRes.publicKey;
        setVapidPublicKey(pubKey);
      }
      if (!pubKey) throw new Error('VAPID public key unavailable');

      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(pubKey) as unknown as BufferSource,
        });
      }
      await apiFetch('/notifications/push-subscribe', {
        method: 'POST',
        body: JSON.stringify({ endpoint: sub.endpoint, keys: sub.toJSON().keys }),
      });
      setPushSubscribed(true);
      showToast(lang === 'bn' ? 'পুশ নোটিফিকেশন চালু হয়েছে!' : 'Push notifications enabled!', 'success');
      return true;
    } catch (err) {
      showToast((err as Error).message || 'Could not enable push notifications', 'error');
      return false;
    }
  };

  const handleAuthSuccess = async (loggedUser: CustomerUser, token?: string) => {
    if (token) setCustomerToken(token);
    setUser(loggedUser);
    setAuthModalOpen(false);
    localStorage.removeItem('guest_cart');

    await Promise.all([refreshCart(), refreshWishlist(), refreshNotifications()]);
    showToast(`Welcome, ${loggedUser.name}!`, 'success');

    if (pendingAction) {
      const act = pendingAction;
      setPendingAction(null);
      if (act.type === 'wishlist' && act.payload?.productId) {
        await apiFetch(`/wishlist/${act.payload.productId}`, { method: 'POST' }).catch(() => {});
        await refreshWishlist();
      } else if (act.type === 'add_to_cart' && act.payload?.productId) {
        await apiFetch('/cart/items', {
          method: 'POST',
          body: JSON.stringify({
            productId: act.payload.productId,
            variantId: act.payload.variantId || null,
            quantity: act.payload.quantity || 1,
          }),
        });
        await refreshCart();
        showToast(lang === 'bn' ? 'কার্টে যোগ হয়েছে' : 'Added to cart', 'success');
      } else if (act.type === 'buy_now' && act.payload?.productId) {
        await apiFetch('/cart/items', {
          method: 'POST',
          body: JSON.stringify({
            productId: act.payload.productId,
            variantId: act.payload.variantId || null,
            quantity: act.payload.quantity || 1,
          }),
        });
        await refreshCart();
        navigate('/checkout');
      } else if (act.type === 'cart') {
        navigate('/cart');
      } else if (act.type === 'checkout') {
        navigate('/checkout');
      }
    }
  };

  const addToCart = async (product: ProductSummary, variantId?: string | null, quantity = 1) => {
    if (!user) {
      openAuthModal('register', {
        type: 'add_to_cart',
        payload: { productId: product.id, variantId: variantId || null, quantity },
      });
      showToast(
        lang === 'bn'
          ? 'কার্টে পণ্য যোগ করতে আগে অ্যাকাউন্ট খুলুন'
          : 'Please create an account first to add items to cart',
        'info'
      );
      return;
    }

    await apiFetch('/cart/items', {
      method: 'POST',
      body: JSON.stringify({ productId: product.id, variantId: variantId || null, quantity }),
    });
    await refreshCart();
    showToast(lang === 'bn' ? 'কার্টে যোগ হয়েছে' : 'Added to cart', 'success');
  };

  const toggleWishlist = async (productId: string) => {
    if (!user) {
      openAuthModal('register', { type: 'wishlist', payload: { productId } });
      return;
    }
    const res = await apiFetch<{ wished: boolean }>(`/wishlist/${productId}`, { method: 'POST' });
    setWishlistIds((prev) => (res.wished ? [...prev, productId] : prev.filter((id) => id !== productId)));
    showToast(res.wished ? 'Saved to Wishlist' : 'Removed from Wishlist', 'info');
  };

  const toggleCompare = (product: ProductSummary) => {
    setCompareList((prev) => {
      const exists = prev.some((p) => p.id === product.id);
      const next = exists ? prev.filter((p) => p.id !== product.id) : [...prev, product].slice(0, 4);
      localStorage.setItem('compare_list', JSON.stringify(next));
      showToast(exists ? 'Removed from Compare' : `Added to Compare (${next.length}/4)`, 'info');
      return next;
    });
  };

  const recordViewed = useCallback((product: ProductSummary) => {
    setRecentlyViewed((prev) => {
      const next = [product, ...prev.filter((p) => p.id !== product.id)].slice(0, 12);
      localStorage.setItem('recently_viewed', JSON.stringify(next));
      return next;
    });
  }, []);

  const setSelectedZone = (z: DeliveryZone) => {
    setSelectedZoneState(z);
    localStorage.setItem('selected_zone', JSON.stringify(z));
  };

  const openChatWithProduct = (p?: ProductSummary | null) => {
    if (!user) {
      openAuthModal('login');
      return;
    }
    setChatProductAttach(p || null);
    setChatOpen(true);
  };

  const cartCount = user ? cart.reduce((acc, i) => acc + i.quantity, 0) : 0;
  const unreadNotifCount = notifications.filter((n) => !n.is_read).length;

  return (
    <StoreContext.Provider
      value={{
        initialized,
        loadingBootstrap,
        identity,
        theme,
        iconOverrides,
        homepageSections,
        footerConfig,
        paymentConfig,
        loyaltyConfig,
        authSecurityConfig,
        deliveryConfig,
        categories,
        brands,
        lang,
        setLang,
        t,
        user,
        setUser,
        logoutCustomer,
        cart,
        cartCount,
        refreshCart,
        addToCart,
        wishlistIds,
        toggleWishlist,
        compareList,
        toggleCompare,
        recentlyViewed,
        recordViewed,
        selectedZone,
        setSelectedZone,
        notifications,
        unreadNotifCount,
        refreshNotifications,
        pushSupported,
        pushPermission,
        pushSubscribed,
        enablePushNotifications,
        authModalOpen,
        authModalMode,
        openAuthModal,
        closeAuthModal,
        handleAuthSuccess,
        chatOpen,
        setChatOpen,
        chatProductAttach,
        openChatWithProduct,
        pwaModalOpen,
        setPwaModalOpen,
        refreshBootstrap,
        navigate,
        currentPath,
        toast,
        showToast,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
