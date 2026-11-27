import React, { useEffect, useState } from 'react';
import {
  Bell,
  ExternalLink,
  FolderTree,
  HardDrive,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  Palette,
  RotateCcw,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import { apiFetch, setAdminToken } from '../../lib/apiClient.ts';
import type { AdminUser } from '../../types/store.ts';
import { AdminAuthPage } from './AdminAuthPage.tsx';
import { AdminCategoriesAndBrandsView, AdminCmsView, AdminMarketingView, AdminProductsView } from './AdminCatalogAndCms.tsx';
import { AdminBrandingView, AdminDashboardView } from './AdminDashboardAndBranding.tsx';
import { AdminInfraView, AdminSettingsView } from './AdminInfraAndSettings.tsx';
import {
  AdminBroadcastView,
  AdminChatView,
  AdminCustomersView,
  AdminOrdersView,
  AdminReturnsView,
  AdminReviewsView,
} from './AdminOrdersAndCustomers.tsx';

interface NavItem {
  key: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  permission?: string;
}

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Executive Dashboard', icon: LayoutDashboard },
  { key: 'orders', label: 'Orders & Courier', icon: ShoppingBag, permission: 'orders.read' },
  { key: 'returns', label: 'Returns & Refunds', icon: RotateCcw, permission: 'returns.manage' },
  { key: 'products', label: 'Products & Inventory', icon: Package, permission: 'products.edit' },
  { key: 'categories', label: 'Categories & Brands', icon: FolderTree, permission: 'categories.manage' },
  { key: 'marketing', label: 'Flash Sales & Vouchers', icon: Zap, permission: 'flash_sales.manage' },
  { key: 'cms', label: 'Homepage & CMS Pages', icon: Sparkles, permission: 'cms.banners' },
  { key: 'branding', label: 'Branding & Theme UI', icon: Palette, permission: 'branding.manage' },
  { key: 'customers', label: 'Customers & Blocklist', icon: Users, permission: 'customers.read' },
  { key: 'chat', label: 'Live Support Inbox', icon: MessageSquare, permission: 'chat.reply' },
  { key: 'reviews', label: 'Reviews & Q&A', icon: Star, permission: 'reviews.moderate' },
  { key: 'broadcast', label: 'Notifications & Broadcast', icon: Bell, permission: 'notifications.broadcast' },
  { key: 'infra', label: 'Multi-Storage & Multi-DB', icon: HardDrive, permission: 'infra.manage' },
  { key: 'settings', label: 'Settings, Email & RBAC', icon: Settings, permission: 'settings.manage' },
];

export const AdminLayout: React.FC = () => {
  const { identity, navigate, toast } = useStore();
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    apiFetch<{ admin: AdminUser }>('/admin-auth/me', { isAdmin: true })
      .then((res) => setAdmin(res.admin))
      .catch(() => setAdmin(null))
      .finally(() => setCheckingAuth(false));
  }, []);

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#0f172a] text-white flex items-center justify-center text-xs">
        Verifying Administrator Session...
      </div>
    );
  }

  if (!admin) {
    return <AdminAuthPage onAuthenticated={(a) => setAdmin(a)} />;
  }

  const hasPermission = (perm?: string) => {
    if (!perm || admin.isSuperAdmin || admin.role === 'admin' || admin.permissions.includes('*')) return true;
    return admin.permissions.includes(perm);
  };

  const visibleNav = NAV_ITEMS.filter((item) => hasPermission(item.permission));

  const logout = async () => {
    await apiFetch('/admin-auth/logout', { method: 'POST', isAdmin: true }).catch(() => {});
    setAdminToken(null);
    setAdmin(null);
  };

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return <AdminDashboardView onNavigateTab={setActiveTab} />;
      case 'branding':
        return <AdminBrandingView />;
      case 'products':
        return <AdminProductsView />;
      case 'categories':
        return <AdminCategoriesAndBrandsView />;
      case 'cms':
        return <AdminCmsView />;
      case 'marketing':
        return <AdminMarketingView />;
      case 'orders':
        return <AdminOrdersView />;
      case 'returns':
        return <AdminReturnsView />;
      case 'customers':
        return <AdminCustomersView />;
      case 'reviews':
        return <AdminReviewsView />;
      case 'chat':
        return <AdminChatView />;
      case 'broadcast':
        return <AdminBroadcastView />;
      case 'infra':
        return <AdminInfraView />;
      case 'settings':
        return <AdminSettingsView />;
      default:
        return <AdminDashboardView onNavigateTab={setActiveTab} />;
    }
  };

  const activeNavObj = visibleNav.find((n) => n.key === activeTab) || visibleNav[0];

  const SidebarBody = () => (
    <div className="flex flex-col h-full bg-[var(--admin-sidebar-bg)] text-slate-200">
      <div className="px-4 py-4 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#f85606]" />
          <div>
            <div className="font-bold text-sm text-white truncate max-w-[150px]">{identity.site_name}</div>
            <div className="text-[10px] text-slate-400">Unified Admin Console</div>
          </div>
        </div>
        <button type="button" onClick={() => setSidebarOpen(false)} className="lg:hidden text-slate-400">
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-0.5">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setActiveTab(item.key);
                setSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded text-xs font-medium transition-colors ${
                active ? 'bg-[#f85606] text-white font-semibold' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-800 space-y-2 text-xs">
        <div className="px-2">
          <div className="font-semibold text-white truncate">{admin.name}</div>
          <div className="text-[10px] text-slate-400 truncate">{admin.email}</div>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex-1 py-1.5 px-2 bg-slate-800 hover:bg-slate-700 rounded text-[11px] flex items-center justify-center gap-1"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Storefront
          </button>
          <button
            type="button"
            onClick={logout}
            className="py-1.5 px-2.5 bg-red-900/50 hover:bg-red-800 text-red-100 rounded text-[11px] flex items-center gap-1"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#f8fafc] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">
        <SidebarBody />
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full">
            <SidebarBody />
          </div>
          <div className="flex-1 bg-black/50" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 w-full flex flex-col">
        <header className="sticky top-0 z-30 bg-white border-b border-[#e2e8f0] px-3 sm:px-6 h-14 flex items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <button type="button" onClick={() => setSidebarOpen(true)} className="lg:hidden p-1.5 text-[#0f172a] shrink-0">
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm sm:text-base font-bold text-[#0f172a] truncate">{activeNavObj?.label}</h1>
          </div>
          <div className="flex items-center gap-2 text-xs shrink-0">
            <span className="hidden sm:inline px-2.5 py-1 bg-[#f1f5f9] rounded font-semibold text-[#334155]">
              {admin.isSuperAdmin ? 'Super Admin' : 'Sub-Admin'}
            </span>
          </div>
        </header>

        <main className="flex-1 min-w-0 w-full p-3 sm:p-6 overflow-x-hidden">{renderContent()}</main>
      </div>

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
    </div>
  );
};
