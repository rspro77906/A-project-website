import React, { useEffect, useState } from 'react';
import { AuthModal } from './components/storefront/AuthModal.tsx';
import { LiveChatDrawer } from './components/storefront/LiveChatDrawer.tsx';
import { StoreNotificationsPage } from './components/storefront/NotificationCenter.tsx';
import { PopupOfferManager } from './components/storefront/PopupOfferManager.tsx';
import {
  FloatingWidgetsAndModals,
  MobileBottomNav,
  StorefrontFooter,
  StorefrontHeader,
} from './components/storefront/StorefrontChrome.tsx';
import { StoreProvider, useStore } from './context/StoreContext.tsx';
import { apiFetch } from './lib/apiClient.ts';
import { SetupWizard } from './pages/SetupWizard.tsx';
import { AdminLayout } from './pages/admin/AdminLayout.tsx';
import { AccountPage } from './pages/storefront/AccountPage.tsx';
import { CartPage, CheckoutPage, OrderSuccessPage } from './pages/storefront/CartAndCheckout.tsx';
import { CatalogPage } from './pages/storefront/CatalogPage.tsx';
import { HomePage } from './pages/storefront/HomePage.tsx';
import { ProductDetailPage } from './pages/storefront/ProductDetailPage.tsx';
import { ReturnRequestPage } from './pages/storefront/ReturnRequestPage.tsx';
import { CmsPage, ComparePage, FlashSalePage, TrackOrderPage } from './pages/storefront/SecondaryStorePages.tsx';

interface RuntimeConfig {
  appMode: 'unified' | 'storefront' | 'admin';
  enableAdminRoutes: boolean;
  adminPortalPath: string;
}

const AppRouter: React.FC = () => {
  const { initialized, loadingBootstrap, currentPath, navigate, openAuthModal } = useStore();
  const [runtimeCfg, setRuntimeCfg] = useState<RuntimeConfig>({
    appMode: 'unified',
    enableAdminRoutes: true,
    adminPortalPath: '/admin',
  });

  useEffect(() => {
    apiFetch<RuntimeConfig>('/runtime-config')
      .then((cfg) => setRuntimeCfg(cfg))
      .catch(() => {});
  }, []);

  const pathname = currentPath.split('?')[0] || '/';
  const adminPrefix = runtimeCfg.adminPortalPath || '/admin';
  const isAdminRoute =
    runtimeCfg.enableAdminRoutes &&
    runtimeCfg.appMode !== 'storefront' &&
    (pathname === adminPrefix || pathname.startsWith(`${adminPrefix}/`));

  useEffect(() => {
    if (pathname === '/login') openAuthModal('login');
    else if (pathname === '/register') openAuthModal('register');
    else if (pathname === '/forgot-password') openAuthModal('forgot');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  if (loadingBootstrap || initialized === null) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center text-xs text-[#64748b]">
        Loading platform...
      </div>
    );
  }

  // First-Run Setup Wizard gate
  if (!initialized) {
    if (pathname !== '/setup') {
      return <SetupWizard />;
    }
    return <SetupWizard />;
  }

  if (pathname === '/setup' && initialized) {
    return (
      <div className="min-h-screen bg-[#f8fafc] flex items-center justify-center p-4">
        <div className="bg-white border border-[#e2e8f0] rounded-lg p-6 max-w-md text-center space-y-3">
          <h1 className="text-base font-bold text-[#0f172a]">Setup Wizard Locked</h1>
          <p className="text-xs text-[#64748b]">
            This platform has already been initialized and the First-Run Setup Wizard is permanently locked.
          </p>
          <div className="flex gap-2 justify-center pt-2">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="px-4 py-2 bg-[#f85606] text-white text-xs font-bold rounded"
            >
              Go to Storefront
            </button>
            {runtimeCfg.enableAdminRoutes && (
              <button
                type="button"
                onClick={() => navigate(adminPrefix)}
                className="px-4 py-2 bg-[#0f172a] text-white text-xs font-bold rounded"
              >
                Open Admin Portal
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Isolated Admin Mode or Admin Portal Route
  if (runtimeCfg.appMode === 'admin' || isAdminRoute) {
    return <AdminLayout />;
  }

  // Storefront Route Resolution
  const renderStorefrontPage = () => {
    if (pathname === '/' || pathname === '/login' || pathname === '/register' || pathname === '/forgot-password') {
      return <HomePage />;
    }
    if (pathname === '/catalog') {
      return <CatalogPage />;
    }
    if (pathname.startsWith('/category/')) {
      const slug = decodeURIComponent(pathname.replace('/category/', '').split('/')[0]);
      return <CatalogPage categorySlug={slug} />;
    }
    if (pathname.startsWith('/products/')) {
      const slug = decodeURIComponent(pathname.replace('/products/', '').split('/')[0]);
      return <ProductDetailPage slug={slug} />;
    }
    if (pathname === '/flash-sale') return <FlashSalePage />;
    if (pathname === '/compare') return <ComparePage />;
    if (pathname === '/track-order') return <TrackOrderPage />;
    if (pathname === '/notifications') return <StoreNotificationsPage />;
    if (pathname === '/returns') return <ReturnRequestPage />;
    if (pathname.startsWith('/page/')) {
      const slug = decodeURIComponent(pathname.replace('/page/', '').split('/')[0]);
      return <CmsPage slug={slug} />;
    }
    if (pathname === '/cart') return <CartPage />;
    if (pathname === '/checkout') return <CheckoutPage />;
    if (pathname.startsWith('/order-success/')) {
      const orderNumber = decodeURIComponent(pathname.replace('/order-success/', '').split('/')[0]);
      return <OrderSuccessPage orderNumber={orderNumber} />;
    }
    if (pathname === '/account' || pathname.startsWith('/account/')) {
      const sec = pathname.replace('/account', '').replace(/^\//, '') || 'overview';
      return <AccountPage section={sec} />;
    }

    return <HomePage />;
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <StorefrontHeader />
      <main className="flex-1 min-w-0 w-full">{renderStorefrontPage()}</main>
      <StorefrontFooter />
      <MobileBottomNav />
      <AuthModal />
      <LiveChatDrawer />
      <PopupOfferManager />
      <FloatingWidgetsAndModals />
    </div>
  );
};

export default function App() {
  return (
    <StoreProvider>
      <AppRouter />
    </StoreProvider>
  );
}
