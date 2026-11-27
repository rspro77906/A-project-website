import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Database,
  HardDrive,
  Palette,
  Save,
  ShieldAlert,
  ShoppingBag,
  TrendingUp,
  Upload,
  Users,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import { apiFetch } from '../../lib/apiClient.ts';
import type { StoreIdentity, ThemeConfig } from '../../types/store.ts';

interface DashboardData {
  kpis: {
    totalRevenue: number;
    todayRevenue: number;
    totalOrders: number;
    pendingOrders: number;
    activeCustomers: number;
    lowStockCount: number;
    blockedCount: number;
  };
  statusBreakdown: { order_status: string; count: number }[];
  topProducts: { id: string; title_en: string; slug: string; sold_count: number; stock_total: number; base_price: string; discount_price: string | null }[];
  revenueTrend: { day: string; revenue: string; orders: number }[];
  lowStockProducts: { id: string; title_en: string; stock_total: number }[];
  infrastructure: {
    primaryDb: { mode: string; healthy: boolean; latencyMs: number };
    mirrors: { id: string; label: string; role: string; health_status: string; lag_ms: number }[];
    storages: { id: string; label: string; provider_type: string; role: string; used_mb: string; usage_limit_mb: string | null; is_active: boolean }[];
  };
}

export const AdminDashboardView: React.FC<{ onNavigateTab: (tab: string) => void }> = ({ onNavigateTab }) => {
  const { identity } = useStore();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<DashboardData>('/admin/dashboard', { isAdmin: true })
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return <div className="p-6 text-xs text-[#64748b]">Loading real-time store telemetry...</div>;
  }

  const maxRev = Math.max(1, ...data.revenueTrend.map((r) => Number(r.revenue || 0)));

  return (
    <div className="space-y-4 sm:space-y-6 w-full max-w-full min-w-0">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-[#e2e8f0] rounded-lg p-3 sm:p-4 min-w-0">
          <div className="flex items-center justify-between gap-1 text-xs text-[#64748b]">
            <span className="truncate">Total Revenue</span>
            <TrendingUp className="w-4 h-4 text-[#00a650] shrink-0" />
          </div>
          <div className="text-lg sm:text-2xl font-extrabold text-[#0f172a] mt-1.5 sm:mt-2 tabular-nums truncate">
            {identity.currency_symbol}
            {data.kpis.totalRevenue.toLocaleString()}
          </div>
          <div className="text-[11px] text-[#64748b] mt-1 tabular-nums truncate">
            Today: {identity.currency_symbol}
            {data.kpis.todayRevenue.toLocaleString()}
          </div>
        </div>

        <div className="bg-white border border-[#e2e8f0] rounded-lg p-3 sm:p-4 min-w-0">
          <div className="flex items-center justify-between gap-1 text-xs text-[#64748b]">
            <span className="truncate">Orders</span>
            <ShoppingBag className="w-4 h-4 text-[#f85606] shrink-0" />
          </div>
          <div className="text-lg sm:text-2xl font-extrabold text-[#0f172a] mt-1.5 sm:mt-2 tabular-nums truncate">
            {data.kpis.totalOrders.toLocaleString()}
          </div>
          <div className="text-[11px] text-[#f85606] font-semibold mt-1 tabular-nums truncate">
            {data.kpis.pendingOrders} Pending Action
          </div>
        </div>

        <div className="bg-white border border-[#e2e8f0] rounded-lg p-3 sm:p-4 min-w-0">
          <div className="flex items-center justify-between gap-1 text-xs text-[#64748b]">
            <span className="truncate">Active Customers</span>
            <Users className="w-4 h-4 text-[#2563eb] shrink-0" />
          </div>
          <div className="text-lg sm:text-2xl font-extrabold text-[#0f172a] mt-1.5 sm:mt-2 tabular-nums truncate">
            {data.kpis.activeCustomers.toLocaleString()}
          </div>
          <div className="text-[11px] text-[#64748b] mt-1 tabular-nums truncate">
            {data.kpis.blockedCount} Security Blocks Active
          </div>
        </div>

        <div className="bg-white border border-[#e2e8f0] rounded-lg p-3 sm:p-4 min-w-0">
          <div className="flex items-center justify-between gap-1 text-xs text-[#64748b]">
            <span className="truncate">Low Stock Alerts</span>
            <AlertTriangle className="w-4 h-4 text-[#d97706] shrink-0" />
          </div>
          <div className="text-lg sm:text-2xl font-extrabold text-[#0f172a] mt-1.5 sm:mt-2 tabular-nums truncate">
            {data.kpis.lowStockCount}
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('products')}
            className="text-[11px] text-[#2563eb] font-semibold mt-1 hover:underline truncate block max-w-full"
          >
            Inspect Inventory →
          </button>
        </div>
      </div>

      {/* Revenue Chart + Order Status */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 min-w-0 bg-white border border-[#e2e8f0] rounded-lg p-3.5 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="text-sm font-bold text-[#0f172a]">14-Day Revenue & Order Trend</h3>
            <span className="text-[11px] text-[#64748b]">Live PostgreSQL Aggregation</span>
          </div>
          {data.revenueTrend.length === 0 ? (
            <div className="h-44 sm:h-48 p-4 flex items-center justify-center text-center text-xs text-[#64748b] border border-dashed border-[#e2e8f0] rounded">
              No completed orders recorded in the last 14 days yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <div className="h-52 flex items-end gap-2 pt-6 min-w-[320px]">
                {data.revenueTrend.map((d) => {
                  const pct = Math.max(6, Math.round((Number(d.revenue) / maxRev) * 100));
                  return (
                    <div key={d.day} className="flex-1 min-w-[18px] flex flex-col items-center gap-1.5 group">
                      <div className="text-[10px] font-semibold text-[#0f172a] opacity-0 group-hover:opacity-100 tabular-nums">
                        {identity.currency_symbol}
                        {Number(d.revenue).toLocaleString()}
                      </div>
                      <div
                        className="w-full max-w-[36px] bg-[#f85606] hover:bg-[#d94802] rounded-t transition-all"
                        style={{ height: `${pct}%` }}
                        title={`${d.day}: ${identity.currency_symbol}${Number(d.revenue).toLocaleString()} (${d.orders} orders)`}
                      />
                      <span className="text-[10px] text-[#64748b] truncate max-w-full">{d.day.slice(5)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 min-w-0 bg-white border border-[#e2e8f0] rounded-lg p-3.5 sm:p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0f172a]">Order Pipeline</h3>
          {data.statusBreakdown.length === 0 ? (
            <div className="text-xs text-[#64748b]">No orders yet.</div>
          ) : (
            <div className="space-y-2">
              {data.statusBreakdown.map((s) => (
                <div key={s.order_status} className="flex items-center justify-between text-xs border-b border-[#f1f5f9] pb-1.5">
                  <span className="uppercase font-semibold text-[#334155]">{s.order_status}</span>
                  <span className="px-2 py-0.5 bg-[#f8fafc] border border-[#e2e8f0] rounded font-bold tabular-nums">
                    {s.count}
                  </span>
                </div>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => onNavigateTab('orders')}
            className="w-full mt-2 py-2 bg-[#0f172a] text-white text-xs font-semibold rounded"
          >
            Manage All Orders
          </button>
        </div>
      </div>

      {/* Top Products + Infrastructure Health */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 min-w-0 bg-white border border-[#e2e8f0] rounded-lg p-3.5 sm:p-5">
          <h3 className="text-sm font-bold text-[#0f172a] mb-3">Top Selling & Low Stock</h3>
          <div className="space-y-2 text-xs">
            {data.topProducts.length === 0 ? (
              <div className="text-[#64748b]">No products published yet.</div>
            ) : (
              data.topProducts.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 py-1.5 border-b border-[#f1f5f9] min-w-0">
                  <span className="font-medium text-[#0f172a] truncate min-w-0 flex-1">{p.title_en}</span>
                  <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                    <span className="text-[#64748b]">Sold: {p.sold_count}</span>
                    <span className={p.stock_total <= 5 ? 'text-[#b91c1c] font-bold' : 'text-[#00a650] font-semibold'}>
                      Stock: {p.stock_total}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-6 min-w-0 bg-white border border-[#e2e8f0] rounded-lg p-3.5 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#0f172a]">Database & Storage Health</h3>
            <button
              type="button"
              onClick={() => onNavigateTab('infra')}
              className="text-xs text-[#2563eb] font-semibold hover:underline"
            >
              Configure →
            </button>
          </div>
          <div className="p-3 bg-[#f8fafc] border border-[#e2e8f0] rounded flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Database className="w-4 h-4 text-[#00a650] shrink-0" />
              <span className="truncate">Primary Engine: <strong>{data.infrastructure.primaryDb.mode.toUpperCase()}</strong></span>
            </div>
            <span className="text-[#00a650] font-semibold flex items-center gap-1 tabular-nums shrink-0">
              <Activity className="w-3.5 h-3.5" />
              {data.infrastructure.primaryDb.healthy ? `${data.infrastructure.primaryDb.latencyMs}ms` : 'Degraded'}
            </span>
          </div>
          <div className="text-xs text-[#64748b]">
            Mirror DB Nodes: <strong>{data.infrastructure.mirrors.length}</strong> · Cloud Storages:{' '}
            <strong>{data.infrastructure.storages.length}</strong>
          </div>
          {data.infrastructure.storages.map((st) => (
            <div key={st.id} className="text-xs flex flex-wrap items-center justify-between gap-2 border-t border-[#f1f5f9] pt-2">
              <div className="flex items-center gap-2 min-w-0">
                <HardDrive className="w-3.5 h-3.5 text-[#64748b] shrink-0" />
                <span className="truncate">{st.label} ({st.provider_type.toUpperCase()} · {st.role})</span>
              </div>
              <span className="tabular-nums text-[#64748b] shrink-0">
                {Number(st.used_mb).toFixed(1)} MB {st.usage_limit_mb ? `/ ${st.usage_limit_mb} MB` : ''}
              </span>
            </div>
          ))}
          {data.kpis.blockedCount > 0 && (
            <div className="text-[11px] text-[#b91c1c] flex items-center gap-1 pt-1">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>{data.kpis.blockedCount} blocked IP/phone/email rules enforced.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const COLOR_PRESETS: { name: string; values: Partial<ThemeConfig> }[] = [
  {
    name: 'Daraz Orange',
    values: {
      color_preset: 'Daraz Orange',
      brand_primary: '#f85606',
      brand_primary_hover: '#d94802',
      brand_secondary: '#2abbe8',
      brand_secondary_hover: '#1da3ce',
    },
  },
  {
    name: 'Emerald Mart',
    values: {
      color_preset: 'Emerald Mart',
      brand_primary: '#059669',
      brand_primary_hover: '#047857',
      brand_secondary: '#0f172a',
      brand_secondary_hover: '#1e293b',
    },
  },
  {
    name: 'Royal Indigo',
    values: {
      color_preset: 'Royal Indigo',
      brand_primary: '#4f46e5',
      brand_primary_hover: '#4338ca',
      brand_secondary: '#ec4899',
      brand_secondary_hover: '#db2777',
    },
  },
  {
    name: 'Crimson Flash',
    values: {
      color_preset: 'Crimson Flash',
      brand_primary: '#dc2626',
      brand_primary_hover: '#b91c1c',
      brand_secondary: '#f59e0b',
      brand_secondary_hover: '#d97706',
    },
  },
  {
    name: 'Slate Minimal',
    values: {
      color_preset: 'Slate Minimal',
      brand_primary: '#0f172a',
      brand_primary_hover: '#1e293b',
      brand_secondary: '#3b82f6',
      brand_secondary_hover: '#2563eb',
    },
  },
];

const ICON_SLOTS = ['search', 'cart', 'wishlist', 'user', 'flash', 'support', 'menu', 'home'];

export const AdminBrandingView: React.FC = () => {
  const { refreshBootstrap, showToast } = useStore();
  const [identity, setIdentity] = useState<StoreIdentity | null>(null);
  const [theme, setTheme] = useState<ThemeConfig | null>(null);
  const [iconOverrides, setIconOverrides] = useState<Record<string, string>>({});
  const [loyalty, setLoyalty] = useState({
    coins_per_100_bdt: 1,
    bdt_per_coin_redeem: 1,
    max_coins_percent_per_order: 20,
  });
  const [saving, setSaving] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{
      store_identity: StoreIdentity;
      theme_config: ThemeConfig;
      icon_overrides: Record<string, string>;
      loyalty_config: {
        coins_per_100_bdt?: number;
        bdt_per_coin_redeem?: number;
        max_coins_percent_per_order?: number;
        coin_value_bdt?: number;
        max_redeem_pct?: number;
      };
    }>('/admin/branding', { isAdmin: true })
      .then((r) => {
        setIdentity(r.store_identity);
        setTheme(r.theme_config);
        setIconOverrides(r.icon_overrides || {});
        if (r.loyalty_config) {
          setLoyalty({
            coins_per_100_bdt: Number(r.loyalty_config.coins_per_100_bdt ?? 1),
            bdt_per_coin_redeem: Number(r.loyalty_config.bdt_per_coin_redeem ?? r.loyalty_config.coin_value_bdt ?? 1),
            max_coins_percent_per_order: Number(
              r.loyalty_config.max_coins_percent_per_order ?? r.loyalty_config.max_redeem_pct ?? 20
            ),
          });
        }
      })
      .catch((err) => showToast((err as Error).message, 'error'));
  }, [showToast]);

  if (!identity || !theme) return <div className="p-6 text-xs text-[#64748b]">Loading branding configuration...</div>;

  const uploadAsset = async (file: File, folder: string, allowSvg = false): Promise<string> => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('folder', folder);
    if (allowSvg) fd.append('allowSvg', 'true');
    const res = await apiFetch<{ primaryUrl: string }>('/admin/upload-media', {
      method: 'POST',
      isAdmin: true,
      body: fd,
    });
    return res.primaryUrl;
  };

  const handleIdentityUpload = async (field: keyof StoreIdentity, file: File | undefined) => {
    if (!file) return;
    setUploadingSlot(String(field));
    try {
      const url = await uploadAsset(file, 'branding', true);
      setIdentity({ ...identity, [field]: url });
      showToast('Asset uploaded!', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleIconUpload = async (slot: string, file: File | undefined) => {
    if (!file) return;
    setUploadingSlot(`icon_${slot}`);
    try {
      const url = await uploadAsset(file, 'icons', true);
      setIconOverrides({ ...iconOverrides, [slot]: url });
      showToast(`Icon "${slot}" uploaded!`, 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setUploadingSlot(null);
    }
  };

  const publishAll = async () => {
    setSaving(true);
    try {
      await apiFetch('/admin/branding', {
        method: 'PATCH',
        isAdmin: true,
        body: JSON.stringify({
          store_identity: identity,
          theme_config: theme,
          icon_overrides: iconOverrides,
          loyalty_config: loyalty,
        }),
      });
      await refreshBootstrap();
      showToast('Branding & Live Theme published across Storefront!', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 w-full max-w-full min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#e2e8f0] rounded-lg p-3.5 sm:p-4">
        <div className="flex items-center gap-2 min-w-0">
          <Palette className="w-5 h-5 text-[#f85606] shrink-0" />
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#0f172a]">White-Label Identity & Live Design Customizer</h2>
            <p className="text-xs text-[#64748b]">All changes apply instantly across Storefront, PWA Manifest, and Invoices.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={publishAll}
          disabled={saving}
          className="px-5 py-2.5 bg-[#00a650] hover:bg-[#008e44] text-white text-xs font-bold rounded flex items-center gap-1.5 disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Publishing...' : 'Publish Live Theme'}
        </button>
      </div>

      {/* Store Identity & Logos */}
      <div className="bg-white border border-[#e2e8f0] rounded-lg p-3.5 sm:p-5 space-y-4 min-w-0">
        <h3 className="text-sm font-bold text-[#0f172a]">Store Identity & PWA Assets</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Store / Brand Name</label>
            <input
              type="text"
              value={identity.site_name}
              onChange={(e) => setIdentity({ ...identity, site_name: e.target.value })}
              className="w-full px-3 py-2 border border-[#e2e8f0] rounded"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Tagline</label>
            <input
              type="text"
              value={identity.tagline}
              onChange={(e) => setIdentity({ ...identity, tagline: e.target.value })}
              className="w-full px-3 py-2 border border-[#e2e8f0] rounded"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Currency Symbol & Code</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={identity.currency_symbol}
                onChange={(e) => setIdentity({ ...identity, currency_symbol: e.target.value })}
                className="w-20 px-3 py-2 border border-[#e2e8f0] rounded"
              />
              <input
                type="text"
                value={identity.currency_code}
                onChange={(e) => setIdentity({ ...identity, currency_code: e.target.value })}
                className="flex-1 px-3 py-2 border border-[#e2e8f0] rounded"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Support Email</label>
            <input
              type="email"
              value={identity.support_email}
              onChange={(e) => setIdentity({ ...identity, support_email: e.target.value })}
              className="w-full px-3 py-2 border border-[#e2e8f0] rounded"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Support Phone</label>
            <input
              type="text"
              value={identity.support_phone}
              onChange={(e) => setIdentity({ ...identity, support_phone: e.target.value })}
              className="w-full px-3 py-2 border border-[#e2e8f0] rounded"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">DBID / Trade License Number</label>
            <input
              type="text"
              value={identity.dbid_number || ''}
              onChange={(e) => setIdentity({ ...identity, dbid_number: e.target.value })}
              className="w-full px-3 py-2 border border-[#e2e8f0] rounded"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 text-xs">
          {([
            ['logo_url', 'Store Logo (Light)'],
            ['favicon_url', 'Favicon (.png/.svg)'],
            ['pwa_icon_192', 'PWA App Icon 192px'],
            ['pwa_icon_512', 'PWA App Icon 512px'],
          ] as [keyof StoreIdentity, string][]).map(([field, label]) => (
            <div key={String(field)} className="p-3 border border-[#e2e8f0] rounded bg-[#f8fafc] space-y-2">
              <div className="font-semibold text-[#0f172a]">{label}</div>
              {identity[field] && (
                <img src={String(identity[field])} alt={label} className="h-10 object-contain bg-white p-1 rounded border" />
              )}
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#cbd5e1] rounded cursor-pointer hover:bg-[#f1f5f9]">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingSlot === String(field) ? 'Uploading...' : 'Upload File'}</span>
                <input
                  type="file"
                  accept="image/*,.svg"
                  className="hidden"
                  onChange={(e) => handleIdentityUpload(field, e.target.files?.[0])}
                />
              </label>
            </div>
          ))}
        </div>
      </div>

      {/* Color Presets & Theme Customizer */}
      <div className="bg-white border border-[#e2e8f0] rounded-lg p-5 space-y-4">
        <h3 className="text-sm font-bold text-[#0f172a]">1-Click Color Presets & Custom Palette</h3>
        <div className="flex flex-wrap gap-2">
          {COLOR_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => setTheme({ ...theme, ...preset.values })}
              className={`px-3 py-2 rounded border text-xs font-semibold flex items-center gap-2 ${
                theme.color_preset === preset.name ? 'border-[#0f172a] bg-[#f8fafc]' : 'border-[#e2e8f0]'
              }`}
            >
              <span
                className="w-3.5 h-3.5 rounded-full"
                style={{ backgroundColor: preset.values.brand_primary }}
              />
              {preset.name}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-2">
          {([
            ['brand_primary', 'Primary Brand'],
            ['brand_primary_hover', 'Primary Hover'],
            ['brand_secondary', 'Secondary Accent'],
            ['bg_canvas', 'Page Canvas BG'],
          ] as [keyof ThemeConfig, string][]).map(([key, label]) => (
            <label key={String(key)} className="flex items-center gap-2 p-2.5 border border-[#e2e8f0] rounded">
              <input
                type="color"
                value={String(theme[key] || '#f85606')}
                onChange={(e) => setTheme({ ...theme, [key]: e.target.value, color_preset: 'Custom' })}
                className="w-7 h-7 border-0 p-0 cursor-pointer"
              />
              <div>
                <div className="font-semibold">{label}</div>
                <div className="font-mono text-[10px] text-[#64748b]">{String(theme[key])}</div>
              </div>
            </label>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs pt-2">
          <div>
            <label className="block font-semibold mb-1">Corner Radius</label>
            <select
              value={theme.border_radius_style}
              onChange={(e) => setTheme({ ...theme, border_radius_style: e.target.value as ThemeConfig['border_radius_style'] })}
              className="w-full px-2.5 py-2 border border-[#e2e8f0] rounded bg-white"
            >
              <option value="sharp">Sharp (0px)</option>
              <option value="classic">Classic (4px)</option>
              <option value="rounded">Rounded (8px)</option>
              <option value="pill">Pill (12px)</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Card Shadow</label>
            <select
              value={theme.card_shadow}
              onChange={(e) => setTheme({ ...theme, card_shadow: e.target.value as ThemeConfig['card_shadow'] })}
              className="w-full px-2.5 py-2 border border-[#e2e8f0] rounded bg-white"
            >
              <option value="none">Flat (None)</option>
              <option value="subtle">Subtle</option>
              <option value="elevated">Elevated</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Header Style</label>
            <select
              value={theme.header_style}
              onChange={(e) => setTheme({ ...theme, header_style: e.target.value as ThemeConfig['header_style'] })}
              className="w-full px-2.5 py-2 border border-[#e2e8f0] rounded bg-white"
            >
              <option value="classic_sticky">Classic Sticky</option>
              <option value="compact">Compact</option>
              <option value="centered_logo">Centered Logo</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Product Card Layout</label>
            <select
              value={theme.product_card_style}
              onChange={(e) => setTheme({ ...theme, product_card_style: e.target.value as ThemeConfig['product_card_style'] })}
              className="w-full px-2.5 py-2 border border-[#e2e8f0] rounded bg-white"
            >
              <option value="daraz_classic">Daraz Classic</option>
              <option value="minimal">Minimal</option>
              <option value="quick_add_button">Quick Add Button</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Desktop Grid Columns</label>
            <select
              value={theme.desktop_grid_cols}
              onChange={(e) => setTheme({ ...theme, desktop_grid_cols: Number(e.target.value) as 4 | 5 | 6 })}
              className="w-full px-2.5 py-2 border border-[#e2e8f0] rounded bg-white"
            >
              <option value={4}>4 Columns</option>
              <option value={5}>5 Columns</option>
              <option value={6}>6 Columns (Daraz)</option>
            </select>
          </div>
        </div>
      </div>

      {/* UI Icon Overrides & Loyalty Coins */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-[#e2e8f0] rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0f172a]">UI Icon Manager (Custom SVG/PNG Overrides)</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            {ICON_SLOTS.map((slot) => (
              <div key={slot} className="p-2.5 border border-[#e2e8f0] rounded bg-[#f8fafc] space-y-1.5">
                <div className="font-semibold capitalize">{slot}</div>
                {iconOverrides[slot] ? (
                  <div className="flex items-center justify-between">
                    <img src={iconOverrides[slot]} alt={slot} className="w-6 h-6 object-contain" />
                    <button
                      type="button"
                      onClick={() => {
                        const copy = { ...iconOverrides };
                        delete copy[slot];
                        setIconOverrides(copy);
                      }}
                      className="text-[10px] text-[#b91c1c] hover:underline"
                    >
                      Reset
                    </button>
                  </div>
                ) : (
                  <div className="text-[10px] text-[#64748b]">Default Lucide</div>
                )}
                <label className="block text-center py-1 bg-white border border-[#cbd5e1] rounded cursor-pointer text-[11px]">
                  {uploadingSlot === `icon_${slot}` ? '...' : 'Upload'}
                  <input
                    type="file"
                    accept="image/*,.svg"
                    className="hidden"
                    onChange={(e) => handleIconUpload(slot, e.target.files?.[0])}
                  />
                </label>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-[#e2e8f0] rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0f172a]">Loyalty Coins & Social Links</h3>
          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div>
              <label className="block font-semibold mb-1">Coins / 100 BDT</label>
              <input
                type="number"
                value={loyalty.coins_per_100_bdt}
                onChange={(e) => setLoyalty({ ...loyalty, coins_per_100_bdt: Number(e.target.value) })}
                className="w-full px-2.5 py-2 border border-[#e2e8f0] rounded"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">1 Coin Value (BDT)</label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                value={loyalty.bdt_per_coin_redeem}
                onChange={(e) => setLoyalty({ ...loyalty, bdt_per_coin_redeem: Number(e.target.value) })}
                className="w-full px-2.5 py-2 border border-[#e2e8f0] rounded"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Max Redeem %</label>
              <input
                type="number"
                min="0"
                max="100"
                value={loyalty.max_coins_percent_per_order}
                onChange={(e) => setLoyalty({ ...loyalty, max_coins_percent_per_order: Number(e.target.value) })}
                className="w-full px-2.5 py-2 border border-[#e2e8f0] rounded"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs pt-2">
            <input
              type="url"
              placeholder="Facebook Page URL"
              value={identity.social_links?.facebook || ''}
              onChange={(e) =>
                setIdentity({ ...identity, social_links: { ...identity.social_links, facebook: e.target.value } })
              }
              className="px-2.5 py-2 border border-[#e2e8f0] rounded"
            />
            <input
              type="url"
              placeholder="YouTube Channel URL"
              value={identity.social_links?.youtube || ''}
              onChange={(e) =>
                setIdentity({ ...identity, social_links: { ...identity.social_links, youtube: e.target.value } })
              }
              className="px-2.5 py-2 border border-[#e2e8f0] rounded"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
