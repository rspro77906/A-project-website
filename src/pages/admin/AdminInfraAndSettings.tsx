import React, { useEffect, useState } from 'react';
import {
  Database,
  Download,
  HardDrive,
  Mail,
  RefreshCw,
  Shield,
  Truck,
  Upload,
  Users,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import { apiDownloadBlob, apiFetch } from '../../lib/apiClient.ts';

export const AdminInfraView: React.FC = () => {
  const { showToast } = useStore();
  const [storages, setStorages] = useState<
    { id: string; label: string; provider_type: string; public_base_url: string; role: string; usage_limit_mb: number | null; used_mb: string; is_active: boolean }[]
  >([]);
  const [dbState, setDbState] = useState<{
    activePrimary: { mode: string; healthy: boolean; latencyMs: number };
    nodes: { id: string; label: string; role: string; health_status: string; lag_ms: number }[];
    pendingReplication: number;
  } | null>(null);

  const [stForm, setStForm] = useState({
    label: '',
    provider_type: 'imagekit' as 'r2' | 'b2' | 's3' | 'cloudinary' | 'imagekit',
    role: 'overflow' as 'primary' | 'overflow' | 'backup_mirror',
    public_base_url: '',
    usage_limit_mb: '10000',
    credentials: {} as Record<string, string>,
  });
  const [dbForm, setDbForm] = useState({ label: '', connectionUrl: '', role: 'mirror' });
  const [backupRange, setBackupRange] = useState<'all' | '7d' | '30d' | 'custom'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [restoring, setRestoring] = useState(false);

  const load = async () => {
    const [sRes, dRes] = await Promise.all([
      apiFetch<{ providers: typeof storages }>('/admin/storage', { isAdmin: true }),
      apiFetch<typeof dbState>('/admin/databases', { isAdmin: true }),
    ]);
    setStorages(sRes.providers || []);
    setDbState(dRes);
  };

  useEffect(() => {
    load();
  }, []);

  const addStorage = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/admin/storage', {
        method: 'POST',
        isAdmin: true,
        body: JSON.stringify({
          ...stForm,
          usage_limit_mb: stForm.usage_limit_mb ? Number(stForm.usage_limit_mb) : null,
        }),
      });
      showToast('Storage provider added!', 'success');
      setStForm({ label: '', provider_type: 'imagekit', role: 'overflow', public_base_url: '', usage_limit_mb: '10000', credentials: {} });
      load();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const testStorage = async (id: string) => {
    try {
      const r = await apiFetch<{ ok: boolean; latencyMs?: number; error?: string }>(`/admin/storage/${id}/test`, {
        method: 'POST',
        isAdmin: true,
      });
      showToast(r.ok ? `Storage OK (${r.latencyMs}ms)` : `Test failed: ${r.error}`, r.ok ? 'success' : 'error');
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const mirrorSync = async () => {
    try {
      const r = await apiFetch<{ synced: number; failed: number }>('/admin/storage/mirror-sync', { method: 'POST', isAdmin: true });
      showToast(`Mirror sync complete: ${r.synced} synced, ${r.failed} failed`, 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const addDbNode = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/admin/databases', { method: 'POST', isAdmin: true, body: JSON.stringify(dbForm) });
      showToast('PostgreSQL Mirror node connected!', 'success');
      setDbForm({ label: '', connectionUrl: '', role: 'mirror' });
      load();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const exportBackup = async () => {
    try {
      const q = new URLSearchParams({ range: backupRange });
      if (backupRange === 'custom') {
        if (fromDate) q.set('from', fromDate);
        if (toDate) q.set('to', toDate);
      }
      await apiDownloadBlob(`/admin/backup/export?${q.toString()}`, `store-backup-${backupRange}.json.gz`, true);
      showToast('Encrypted-ready backup downloaded!', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const restoreBackup = async (file: File | undefined) => {
    if (!file) return;
    setRestoring(true);
    try {
      const fd = new FormData();
      fd.append('archive', file);
      const res = await apiFetch<{ restoredRows: number }>('/admin/backup/restore', {
        method: 'POST',
        isAdmin: true,
        body: fd,
      });
      showToast(`Restored ${res.restoredRows} database records transactionally!`, 'success');
      load();
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6 text-xs w-full max-w-full min-w-0">
      {/* Multi-Storage Manager */}
      <div className="bg-white border border-[#e2e8f0] rounded-lg p-3.5 sm:p-5 space-y-4 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-[#f85606]" />
            <div>
              <h3 className="text-sm font-bold text-[#0f172a]">Multi-Storage Pool & Auto-Overflow / Backup Mirror</h3>
              <p className="text-[#64748b]">Combine free ImageKit (20GB), Cloudinary (25GB), Cloudflare R2 (10GB), and Backblaze B2 (10GB).</p>
            </div>
          </div>
          <button
            type="button"
            onClick={mirrorSync}
            className="px-3 py-2 bg-[#0f172a] text-white font-semibold rounded flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            1-Click Mirror Sync Backups
          </button>
        </div>

        <form onSubmit={addStorage} className="p-3 bg-[#f8fafc] border border-[#e2e8f0] rounded space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input
              type="text"
              required
              placeholder="Label (e.g. ImageKit Free #1)"
              value={stForm.label}
              onChange={(e) => setStForm({ ...stForm, label: e.target.value })}
              className="px-2.5 py-2 border rounded bg-white"
            />
            <select
              value={stForm.provider_type}
              onChange={(e) => setStForm({ ...stForm, provider_type: e.target.value as typeof stForm.provider_type, credentials: {} })}
              className="px-2.5 py-2 border rounded bg-white"
            >
              <option value="imagekit">ImageKit.io</option>
              <option value="cloudinary">Cloudinary</option>
              <option value="r2">Cloudflare R2</option>
              <option value="b2">Backblaze B2</option>
              <option value="s3">Custom S3 / MinIO</option>
            </select>
            <select
              value={stForm.role}
              onChange={(e) => setStForm({ ...stForm, role: e.target.value as typeof stForm.role })}
              className="px-2.5 py-2 border rounded bg-white"
            >
              <option value="primary">Primary</option>
              <option value="overflow">Overflow</option>
              <option value="backup_mirror">Backup Mirror</option>
            </select>
            <input
              type="number"
              placeholder="Quota Limit (MB)"
              value={stForm.usage_limit_mb}
              onChange={(e) => setStForm({ ...stForm, usage_limit_mb: e.target.value })}
              className="px-2.5 py-2 border rounded bg-white"
            />
          </div>

          {(stForm.provider_type === 'r2' || stForm.provider_type === 'b2' || stForm.provider_type === 's3') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              <input type="text" placeholder="Endpoint URL" onChange={(e) => setStForm({ ...stForm, credentials: { ...stForm.credentials, endpoint: e.target.value } })} className="px-2 py-1.5 border rounded bg-white" />
              <input type="text" placeholder="Bucket" onChange={(e) => setStForm({ ...stForm, credentials: { ...stForm.credentials, bucket: e.target.value } })} className="px-2 py-1.5 border rounded bg-white" />
              <input type="text" placeholder="Access Key" onChange={(e) => setStForm({ ...stForm, credentials: { ...stForm.credentials, accessKeyId: e.target.value } })} className="px-2 py-1.5 border rounded bg-white" />
              <input type="password" placeholder="Secret Key" onChange={(e) => setStForm({ ...stForm, credentials: { ...stForm.credentials, secretAccessKey: e.target.value } })} className="px-2 py-1.5 border rounded bg-white" />
              <input type="text" placeholder="Public CDN URL" value={stForm.public_base_url} onChange={(e) => setStForm({ ...stForm, public_base_url: e.target.value })} className="px-2 py-1.5 border rounded bg-white" />
            </div>
          )}
          {stForm.provider_type === 'cloudinary' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input type="text" placeholder="Cloud Name" onChange={(e) => setStForm({ ...stForm, credentials: { ...stForm.credentials, cloudName: e.target.value } })} className="px-2 py-1.5 border rounded bg-white" />
              <input type="text" placeholder="API Key" onChange={(e) => setStForm({ ...stForm, credentials: { ...stForm.credentials, apiKey: e.target.value } })} className="px-2 py-1.5 border rounded bg-white" />
              <input type="password" placeholder="API Secret" onChange={(e) => setStForm({ ...stForm, credentials: { ...stForm.credentials, apiSecret: e.target.value } })} className="px-2 py-1.5 border rounded bg-white" />
            </div>
          )}
          {stForm.provider_type === 'imagekit' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input type="text" placeholder="Public Key" onChange={(e) => setStForm({ ...stForm, credentials: { ...stForm.credentials, publicKey: e.target.value } })} className="px-2 py-1.5 border rounded bg-white" />
              <input type="password" placeholder="Private Key" onChange={(e) => setStForm({ ...stForm, credentials: { ...stForm.credentials, privateKey: e.target.value } })} className="px-2 py-1.5 border rounded bg-white" />
              <input type="text" placeholder="URL Endpoint" onChange={(e) => { setStForm({ ...stForm, public_base_url: e.target.value, credentials: { ...stForm.credentials, urlEndpoint: e.target.value } }); }} className="px-2 py-1.5 border rounded bg-white" />
            </div>
          )}

          <button type="submit" className="px-4 py-2 bg-[#f85606] text-white font-bold rounded">
            + Add Storage Provider
          </button>
        </form>

        <div className="divide-y">
          {storages.map((s) => (
            <div key={s.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-bold text-[#0f172a]">{s.label}</span> ·{' '}
                <span className="uppercase px-1.5 py-0.5 bg-[#f1f5f9] rounded text-[10px] font-bold">{s.provider_type}</span>{' '}
                <span className="uppercase px-1.5 py-0.5 bg-[#fff7ed] text-[#f85606] rounded text-[10px] font-bold">{s.role}</span>
                <div className="text-[11px] text-[#64748b] tabular-nums">
                  Used: {Number(s.used_mb).toFixed(2)} MB {s.usage_limit_mb ? `/ ${s.usage_limit_mb} MB` : ''}
                </div>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => testStorage(s.id)} className="px-2.5 py-1 border rounded hover:bg-[#f8fafc]">
                  Test
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await apiFetch(`/admin/storage/${s.id}`, { method: 'DELETE', isAdmin: true });
                      showToast('Storage deleted', 'info');
                      load();
                    } catch (err) {
                      showToast((err as Error).message, 'error');
                    }
                  }}
                  className="text-[#b91c1c]"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Multi-DB Failover & Export/Restore */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-[#e2e8f0] rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Database className="w-4 h-4 text-[#00a650]" />
              Multi-PostgreSQL Mirror Nodes
            </h3>
            {dbState && (
              <span className="text-[11px] font-semibold text-[#00a650]">
                Active: {dbState.activePrimary.mode.toUpperCase()} ({dbState.activePrimary.latencyMs}ms)
              </span>
            )}
          </div>
          <form onSubmit={addDbNode} className="space-y-2">
            <input
              type="text"
              required
              placeholder="Node Label (e.g. Neon Free Mirror)"
              value={dbForm.label}
              onChange={(e) => setDbForm({ ...dbForm, label: e.target.value })}
              className="w-full px-2.5 py-2 border rounded"
            />
            <input
              type="text"
              required
              placeholder="postgresql://user:pass@host/db?sslmode=require"
              value={dbForm.connectionUrl}
              onChange={(e) => setDbForm({ ...dbForm, connectionUrl: e.target.value })}
              className="w-full px-2.5 py-2 border rounded font-mono"
            />
            <button type="submit" className="px-4 py-2 bg-[#0f172a] text-white font-bold rounded">
              + Connect Mirror Database
            </button>
          </form>

          <div className="divide-y pt-2">
            {dbState?.nodes.map((n) => (
              <div key={n.id} className="py-2 flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold">{n.label} ({n.role})</div>
                  <div className="text-[11px] text-[#64748b]">Health: {n.health_status} · Lag: {n.lag_ms}ms</div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const r = await apiFetch<{ message: string }>(`/admin/databases/${n.id}/sync-promote`, {
                          method: 'POST',
                          isAdmin: true,
                        });
                        showToast(r.message, 'success');
                        load();
                      } catch (err) {
                        showToast((err as Error).message, 'error');
                      }
                    }}
                    className="px-2.5 py-1 bg-[#00a650] text-white rounded font-semibold"
                  >
                    Sync & Promote
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await apiFetch(`/admin/databases/${n.id}`, { method: 'DELETE', isAdmin: true });
                        showToast('Mirror DB removed', 'info');
                        load();
                      } catch (err) {
                        showToast((err as Error).message, 'error');
                      }
                    }}
                    className="text-[#b91c1c]"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-[#e2e8f0] rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-bold text-[#0f172a]">Date-Range Gzip Export & 1-Click Restore</h3>
          <div className="space-y-2 p-3 bg-[#f8fafc] border rounded">
            <label className="block font-semibold">Export Scope</label>
            <select
              value={backupRange}
              onChange={(e) => setBackupRange(e.target.value as typeof backupRange)}
              className="w-full px-2.5 py-2 border rounded bg-white"
            >
              <option value="all">Full Database Backup (.json.gz)</option>
              <option value="7d">Last 7 Days Records</option>
              <option value="30d">Last 30 Days Records</option>
              <option value="custom">Custom Date Range</option>
            </select>
            {backupRange === 'custom' && (
              <div className="grid grid-cols-2 gap-2">
                <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="px-2 py-1.5 border rounded" />
                <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="px-2 py-1.5 border rounded" />
              </div>
            )}
            <button
              type="button"
              onClick={exportBackup}
              className="w-full py-2.5 bg-[#0f172a] text-white font-bold rounded flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              Download Encrypted-Ready Backup (.json.gz)
            </button>
          </div>

          <div className="p-3 border border-dashed border-[#cbd5e1] rounded space-y-2 text-center">
            <div className="font-semibold">1-Click Transactional Database Restore</div>
            <p className="text-[11px] text-[#64748b]">Upload any `.json.gz` or `.json` archive exported from this platform.</p>
            <label className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#f85606] text-white font-bold rounded cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{restoring ? 'Restoring...' : 'Select Archive & Restore'}</span>
              <input type="file" accept=".gz,.json" className="hidden" onChange={(e) => restoreBackup(e.target.files?.[0])} />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};

const ALL_PERMISSIONS = [
  'products.create',
  'products.edit',
  'categories.manage',
  'brands.manage',
  'orders.read',
  'orders.update',
  'courier.book',
  'returns.manage',
  'customers.read',
  'reviews.moderate',
  'qa.reply',
  'chat.reply',
  'notifications.broadcast',
  'flash_sales.manage',
  'vouchers.manage',
  'branding.manage',
  'cms.banners',
  'infra.manage',
  'settings.manage',
  'team.manage',
  'security.block_user',
];

export const AdminSettingsView: React.FC = () => {
  const { refreshBootstrap, showToast } = useStore();
  const [subTab, setSubTab] = useState<'zones' | 'payments' | 'courier' | 'security' | 'email' | 'team'>('zones');

  // Delivery Zones
  const [zones, setZones] = useState<{ id: string; division: string; district: string; area: string; base_fee: string; per_kg_fee: string; estimated_days: string }[]>([]);
  const [zoneForm, setZoneForm] = useState({ division: 'Dhaka', district: '', area: '', base_fee: '60', per_kg_fee: '20', estimated_days: '2-3 Days' });

  // Settings Groups
  const [payCfg, setPayCfg] = useState<Record<string, unknown>>({});
  const [paySecrets, setPaySecrets] = useState<Record<string, string | boolean>>({});
  const [courierCfg, setCourierCfg] = useState<Record<string, unknown>>({});
  const [courierSecrets, setCourierSecrets] = useState<Record<string, string | boolean>>({});
  const [secCfg, setSecCfg] = useState<Record<string, unknown>>({});
  const [secSecrets, setSecSecrets] = useState<Record<string, string | boolean>>({});
  const [deliveryCfg, setDeliveryCfg] = useState<{ structured_location_enabled: boolean }>({
    structured_location_enabled: true,
  });
  const [configuredSecrets, setConfiguredSecrets] = useState<{
    payment_secrets?: Record<string, boolean>;
    courier_secrets?: Record<string, boolean>;
    oauth_secrets?: Record<string, boolean>;
  }>({});

  // Email Providers & Templates
  const [emailProviders, setEmailProviders] = useState<{ id: string; label: string; provider_type: string; sender_email: string; daily_limit: number; sent_today: number; priority: number }[]>([]);
  const [templates, setTemplates] = useState<{ key: string; subject: string; body_html: string }[]>([]);
  const [emailForm, setEmailForm] = useState({ label: '', provider_type: 'brevo', sender_name: '', sender_email: '', daily_limit: '300', priority: '1', credentials: {} as Record<string, string> });
  const [testTo, setTestTo] = useState('');

  // Team RBAC & Audit Logs
  const [roles, setRoles] = useState<{ id: string; name: string; permissions: string[] }[]>([]);
  const [staff, setStaff] = useState<{ id: string; name: string; email: string; role: string; role_name?: string; two_fa_enabled: boolean }[]>([]);
  const [logs, setLogs] = useState<{ id: string; actor_name?: string; action: string; entity_type: string; ip_address: string; created_at: string }[]>([]);
  const [roleForm, setRoleForm] = useState({ name: '', permissions: [] as string[] });
  const [staffForm, setStaffForm] = useState({ name: '', email: '', phone: '', password: '', admin_role_id: '' });

  const loadAll = async () => {
    const [zRes, sRes, eRes, tRes, lRes] = await Promise.all([
      apiFetch<{ zones: typeof zones }>('/admin/delivery-zones', { isAdmin: true }),
      apiFetch<{
        payment_config: Record<string, unknown>;
        courier_config: Record<string, unknown>;
        auth_security_config: Record<string, unknown>;
        delivery_config?: { structured_location_enabled?: boolean };
        configured_secrets?: {
          payment_secrets?: Record<string, boolean>;
          courier_secrets?: Record<string, boolean>;
          oauth_secrets?: Record<string, boolean>;
        };
      }>('/admin/settings/all', { isAdmin: true }),
      apiFetch<{ providers: typeof emailProviders; templates: typeof templates }>('/admin/email-providers', { isAdmin: true }).catch(() => ({ providers: [], templates: [] })),
      apiFetch<{ roles: typeof roles; staff: typeof staff }>('/admin/team', { isAdmin: true }).catch(() => ({ roles: [], staff: [] })),
      apiFetch<{ logs: typeof logs }>('/admin/audit-logs', { isAdmin: true }).catch(() => ({ logs: [] })),
    ]);
    setZones(zRes.zones || []);
    setPayCfg(sRes.payment_config || {});
    setCourierCfg(sRes.courier_config || {});
    setSecCfg(sRes.auth_security_config || {});
    setDeliveryCfg({ structured_location_enabled: sRes.delivery_config?.structured_location_enabled !== false });
    setConfiguredSecrets(sRes.configured_secrets || {});
    setEmailProviders(eRes.providers || []);
    setTemplates(eRes.templates || []);
    setRoles(tRes.roles || []);
    setStaff(tRes.staff || []);
    setLogs(lRes.logs || []);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const saveGroup = async (
    group: 'payment_config' | 'courier_config' | 'auth_security_config' | 'delivery_config',
    config: Record<string, unknown>,
    secrets: Record<string, string | boolean>
  ) => {
    try {
      let nextConfig = { ...config };
      if (group === 'payment_config') {
        const accounts = [
          nextConfig.manual_bkash_number ? { label: 'bKash', number: String(nextConfig.manual_bkash_number).trim() } : null,
          nextConfig.manual_nagad_number ? { label: 'Nagad', number: String(nextConfig.manual_nagad_number).trim() } : null,
          nextConfig.manual_rocket_number ? { label: 'Rocket', number: String(nextConfig.manual_rocket_number).trim() } : null,
        ].filter((x): x is { label: string; number: string } => Boolean(x && x.number));
        nextConfig = { ...nextConfig, manual_mfs_accounts: accounts };
      }
      await apiFetch(`/admin/settings/${group}`, {
        method: 'PATCH',
        isAdmin: true,
        body: JSON.stringify({ config: nextConfig, secrets: Object.keys(secrets).length > 0 ? secrets : undefined }),
      });
      if (group === 'payment_config') setPaySecrets({});
      if (group === 'courier_config') setCourierSecrets({});
      if (group === 'auth_security_config') setSecSecrets({});
      await Promise.all([refreshBootstrap(), loadAll()]);
      showToast(`${group} saved securely (secrets AES-256 encrypted)!`, 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-white border border-[#e2e8f0] rounded-lg p-2 flex flex-wrap gap-1.5">
        {([
          ['zones', 'Delivery Zones', Truck],
          ['payments', 'Payments & COD', Shield],
          ['courier', 'Courier APIs', Truck],
          ['security', 'Auth, OAuth & Turnstile', Shield],
          ['email', 'Multi-Email & Templates', Mail],
          ['team', 'Team RBAC & Audit Logs', Users],
        ] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubTab(key)}
            className={`px-3 py-2 rounded font-semibold flex items-center gap-1.5 ${
              subTab === key ? 'bg-[#0f172a] text-white' : 'text-[#475569] hover:bg-[#f8fafc]'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {subTab === 'zones' && (
        <div className="space-y-4">
          {/* Structured Bangladesh Location Picker Toggle */}
          <div className="bg-white border border-[#e2e8f0] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#0f172a]">
                Bangladesh Address Selector Mode (Division → District → Upazila / Metro Thana)
              </h3>
              <p className="text-[11px] text-[#64748b] mt-0.5">
                {deliveryCfg.structured_location_enabled
                  ? 'ON: Customers pick from all 8 Divisions, 64 Districts & 596 Upazilas/Metro Thanas.'
                  : 'OFF: Customers manually type their Division, District, Area/Village & full address.'}
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                const nextVal = !deliveryCfg.structured_location_enabled;
                const nextCfg = { structured_location_enabled: nextVal };
                setDeliveryCfg(nextCfg);
                await saveGroup('delivery_config', nextCfg, {});
              }}
              className={`px-4 py-2 rounded font-bold text-xs transition-colors ${
                deliveryCfg.structured_location_enabled
                  ? 'bg-[#00a650] text-white'
                  : 'bg-[#0f172a] text-white'
              }`}
            >
              {deliveryCfg.structured_location_enabled ? 'Location Selector: ON (Click to Turn OFF)' : 'Location Selector: OFF — Manual Mode (Click to Turn ON)'}
            </button>
          </div>

          <div className="bg-white border border-[#e2e8f0] rounded-lg p-5 space-y-4">
            <h3 className="text-sm font-bold">Delivery Zones & Shipping Fee Matrix</h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiFetch('/admin/delivery-zones', { method: 'POST', isAdmin: true, body: JSON.stringify(zoneForm) });
                setZoneForm({ division: 'Dhaka', district: '', area: '', base_fee: '60', per_kg_fee: '20', estimated_days: '2-3 Days' });
                showToast('Delivery zone added!', 'success');
                loadAll();
              } catch (err) {
                showToast((err as Error).message, 'error');
              }
            }}
            className="grid grid-cols-2 sm:grid-cols-6 gap-2"
          >
            <input type="text" required placeholder="Division" value={zoneForm.division} onChange={(e) => setZoneForm({ ...zoneForm, division: e.target.value })} className="px-2.5 py-2 border rounded" />
            <input type="text" required placeholder="District" value={zoneForm.district} onChange={(e) => setZoneForm({ ...zoneForm, district: e.target.value })} className="px-2.5 py-2 border rounded" />
            <input type="text" required placeholder="Area" value={zoneForm.area} onChange={(e) => setZoneForm({ ...zoneForm, area: e.target.value })} className="px-2.5 py-2 border rounded" />
            <input type="number" placeholder="Base Fee" value={zoneForm.base_fee} onChange={(e) => setZoneForm({ ...zoneForm, base_fee: e.target.value })} className="px-2.5 py-2 border rounded" />
            <input type="text" placeholder="Est. Days" value={zoneForm.estimated_days} onChange={(e) => setZoneForm({ ...zoneForm, estimated_days: e.target.value })} className="px-2.5 py-2 border rounded" />
            <button type="submit" className="px-3 py-2 bg-[#f85606] text-white font-bold rounded">+ Add Zone</button>
          </form>
          <div className="divide-y max-h-80 overflow-y-auto">
            {zones.map((z) => (
              <div key={z.id} className="py-2 flex justify-between items-center">
                <div>
                  <strong>{z.division} → {z.district} → {z.area}</strong> · Fee: {z.base_fee} (+{z.per_kg_fee}/kg) · {z.estimated_days}
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await apiFetch(`/admin/delivery-zones/${z.id}`, { method: 'DELETE', isAdmin: true });
                      showToast('Delivery zone deleted', 'info');
                      loadAll();
                    } catch (err) {
                      showToast((err as Error).message, 'error');
                    }
                  }}
                  className="text-[#b91c1c]"
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
          </div>
        </div>
      )}

      {subTab === 'payments' && (
        <div className="bg-white border border-[#e2e8f0] rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-bold">Payment Gateways, Manual MFS & COD Advance</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="flex items-center gap-2 p-2.5 border rounded">
              <input type="checkbox" checked={payCfg.cod_enabled !== false} onChange={(e) => setPayCfg({ ...payCfg, cod_enabled: e.target.checked })} />
              Enable Cash on Delivery (COD)
            </label>
            <label className="flex items-center gap-2 p-2.5 border rounded">
              <input
                type="checkbox"
                checked={Boolean(payCfg.cod_partial_advance_enabled)}
                onChange={(e) => setPayCfg({ ...payCfg, cod_partial_advance_enabled: e.target.checked })}
              />
              Enable COD + Delivery Charge Advance
            </label>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold mb-1">Advance Mode</label>
                <select
                  value={String(payCfg.cod_advance_mode || 'high_risk_only')}
                  onChange={(e) => setPayCfg({ ...payCfg, cod_advance_mode: e.target.value })}
                  className="w-full px-2 py-1.5 border rounded bg-white"
                >
                  <option value="high_risk_only">High Risk Only</option>
                  <option value="all_cod">All COD Orders</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Flat Advance (৳)</label>
                <input
                  type="number"
                  value={Number(payCfg.cod_advance_flat_amount || 100)}
                  onChange={(e) => setPayCfg({ ...payCfg, cod_advance_flat_amount: Number(e.target.value) })}
                  className="w-full px-2 py-1.5 border rounded"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Manual bKash Number</label>
              <input type="text" value={String(payCfg.manual_bkash_number || '')} onChange={(e) => setPayCfg({ ...payCfg, manual_bkash_number: e.target.value })} placeholder="017XXXXXXXX" className="w-full px-2.5 py-2 border rounded" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Manual Nagad Number</label>
              <input type="text" value={String(payCfg.manual_nagad_number || '')} onChange={(e) => setPayCfg({ ...payCfg, manual_nagad_number: e.target.value })} placeholder="018XXXXXXXX" className="w-full px-2.5 py-2 border rounded" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Manual Rocket Number</label>
              <input type="text" value={String(payCfg.manual_rocket_number || '')} onChange={(e) => setPayCfg({ ...payCfg, manual_rocket_number: e.target.value })} placeholder="019XXXXXXXX" className="w-full px-2.5 py-2 border rounded" />
            </div>
          </div>

          <div className="p-3 bg-[#f8fafc] border rounded space-y-4">
            <div className="font-bold">Encrypted API Gateways (SSLCommerz / bKash Tokenized / Nagad Official)</div>

            {/* SSLCommerz */}
            <div className="p-3 bg-white border border-[#e2e8f0] rounded space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 font-bold text-[#0f172a]">
                  <input type="checkbox" checked={Boolean(payCfg.sslcommerz_enabled)} onChange={(e) => setPayCfg({ ...payCfg, sslcommerz_enabled: e.target.checked })} />
                  Enable SSLCommerz (Cards / MFS / NetBanking)
                </label>
                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#475569]">
                  <input
                    type="checkbox"
                    checked={Boolean(paySecrets.ssl_sandbox ?? configuredSecrets.payment_secrets?.ssl_sandbox)}
                    onChange={(e) => setPaySecrets({ ...paySecrets, ssl_sandbox: e.target.checked })}
                  />
                  Sandbox / Test Mode
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#64748b]">
                    <span>Store ID</span>
                    {configuredSecrets.payment_secrets?.ssl_store_id && <span className="text-[#00a650] font-semibold">Saved ✓</span>}
                  </div>
                  <input
                    type="text"
                    placeholder={configuredSecrets.payment_secrets?.ssl_store_id ? 'Saved ✓ (leave blank to keep)' : 'SSLCommerz Store ID'}
                    value={String(paySecrets.ssl_store_id ?? '')}
                    onChange={(e) => setPaySecrets({ ...paySecrets, ssl_store_id: e.target.value })}
                    className="w-full px-2.5 py-1.5 border rounded bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#64748b]">
                    <span>Store Password</span>
                    {(configuredSecrets.payment_secrets?.ssl_store_passwd || configuredSecrets.payment_secrets?.ssl_store_pass) && (
                      <span className="text-[#00a650] font-semibold">Saved ✓</span>
                    )}
                  </div>
                  <input
                    type="password"
                    placeholder={
                      configuredSecrets.payment_secrets?.ssl_store_passwd || configuredSecrets.payment_secrets?.ssl_store_pass
                        ? 'Saved ✓ (leave blank to keep)'
                        : 'SSLCommerz Store Password'
                    }
                    value={String(paySecrets.ssl_store_passwd ?? '')}
                    onChange={(e) => setPaySecrets({ ...paySecrets, ssl_store_passwd: e.target.value })}
                    className="w-full px-2.5 py-1.5 border rounded bg-white"
                  />
                </div>
              </div>
            </div>

            {/* bKash Tokenized */}
            <div className="p-3 bg-white border border-[#e2e8f0] rounded space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 font-bold text-[#0f172a]">
                  <input type="checkbox" checked={Boolean(payCfg.bkash_enabled)} onChange={(e) => setPayCfg({ ...payCfg, bkash_enabled: e.target.checked })} />
                  Enable bKash Tokenized Checkout API
                </label>
                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#475569]">
                  <input
                    type="checkbox"
                    checked={Boolean(paySecrets.bkash_sandbox ?? configuredSecrets.payment_secrets?.bkash_sandbox)}
                    onChange={(e) => setPaySecrets({ ...paySecrets, bkash_sandbox: e.target.checked })}
                  />
                  Sandbox / Test Mode
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <input
                  type="text"
                  placeholder={configuredSecrets.payment_secrets?.bkash_app_key ? 'App Key: Saved ✓' : 'bKash App Key'}
                  value={String(paySecrets.bkash_app_key ?? '')}
                  onChange={(e) => setPaySecrets({ ...paySecrets, bkash_app_key: e.target.value })}
                  className="px-2.5 py-1.5 border rounded bg-white"
                />
                <input
                  type="password"
                  placeholder={configuredSecrets.payment_secrets?.bkash_app_secret ? 'App Secret: Saved ✓' : 'bKash App Secret'}
                  value={String(paySecrets.bkash_app_secret ?? '')}
                  onChange={(e) => setPaySecrets({ ...paySecrets, bkash_app_secret: e.target.value })}
                  className="px-2.5 py-1.5 border rounded bg-white"
                />
                <input
                  type="text"
                  placeholder={configuredSecrets.payment_secrets?.bkash_username ? 'Username: Saved ✓' : 'bKash Merchant Username'}
                  value={String(paySecrets.bkash_username ?? '')}
                  onChange={(e) => setPaySecrets({ ...paySecrets, bkash_username: e.target.value })}
                  className="px-2.5 py-1.5 border rounded bg-white"
                />
                <input
                  type="password"
                  placeholder={configuredSecrets.payment_secrets?.bkash_password ? 'Password: Saved ✓' : 'bKash Merchant Password'}
                  value={String(paySecrets.bkash_password ?? '')}
                  onChange={(e) => setPaySecrets({ ...paySecrets, bkash_password: e.target.value })}
                  className="px-2.5 py-1.5 border rounded bg-white"
                />
              </div>
            </div>

            {/* Nagad Official Checkout */}
            <div className="p-3 bg-white border border-[#e2e8f0] rounded space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 font-bold text-[#0f172a]">
                  <input type="checkbox" checked={Boolean(payCfg.nagad_enabled)} onChange={(e) => setPayCfg({ ...payCfg, nagad_enabled: e.target.checked })} />
                  Enable Nagad Official Checkout API (RSA Signed)
                </label>
                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#475569]">
                  <input
                    type="checkbox"
                    checked={Boolean(paySecrets.nagad_sandbox ?? configuredSecrets.payment_secrets?.nagad_sandbox)}
                    onChange={(e) => setPaySecrets({ ...paySecrets, nagad_sandbox: e.target.checked })}
                  />
                  Sandbox / Test Mode
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  placeholder={configuredSecrets.payment_secrets?.nagad_merchant_id ? 'Merchant ID: Saved ✓' : 'Nagad Merchant ID'}
                  value={String(paySecrets.nagad_merchant_id ?? '')}
                  onChange={(e) => setPaySecrets({ ...paySecrets, nagad_merchant_id: e.target.value })}
                  className="px-2.5 py-1.5 border rounded bg-white"
                />
                <textarea
                  rows={2}
                  placeholder={configuredSecrets.payment_secrets?.nagad_public_key ? 'Nagad PG Public Key: Saved ✓ (leave blank to keep)' : 'Nagad PG Public Key (Base64 / PEM)'}
                  value={String(paySecrets.nagad_public_key ?? '')}
                  onChange={(e) => setPaySecrets({ ...paySecrets, nagad_public_key: e.target.value })}
                  className="px-2.5 py-1.5 border rounded bg-white font-mono text-[11px]"
                />
                <textarea
                  rows={2}
                  placeholder={configuredSecrets.payment_secrets?.nagad_private_key ? 'Merchant Private Key: Saved ✓ (leave blank to keep)' : 'Merchant RSA Private Key (Base64 / PEM)'}
                  value={String(paySecrets.nagad_private_key ?? '')}
                  onChange={(e) => setPaySecrets({ ...paySecrets, nagad_private_key: e.target.value })}
                  className="px-2.5 py-1.5 border rounded bg-white font-mono text-[11px]"
                />
              </div>
            </div>
          </div>

          <button type="button" onClick={() => saveGroup('payment_config', payCfg, paySecrets)} className="px-5 py-2.5 bg-[#00a650] text-white font-bold rounded">
            Save Payment Settings
          </button>
        </div>
      )}

      {subTab === 'courier' && (
        <div className="bg-white border border-[#e2e8f0] rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-bold">Courier Dispatch Credentials (Steadfast / Pathao / RedX / Custom)</h3>

          <div className="p-3 bg-[#f8fafc] border rounded space-y-2">
            <div className="font-bold">Steadfast & RedX & Custom Webhook</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder={configuredSecrets.courier_secrets?.steadfast_api_key ? 'Steadfast API Key: Saved ✓' : 'Steadfast API Key'}
                value={String(courierSecrets.steadfast_api_key ?? '')}
                onChange={(e) => setCourierSecrets({ ...courierSecrets, steadfast_api_key: e.target.value })}
                className="px-3 py-2 border rounded bg-white"
              />
              <input
                type="password"
                placeholder={configuredSecrets.courier_secrets?.steadfast_secret_key ? 'Steadfast Secret Key: Saved ✓' : 'Steadfast Secret Key'}
                value={String(courierSecrets.steadfast_secret_key ?? '')}
                onChange={(e) => setCourierSecrets({ ...courierSecrets, steadfast_secret_key: e.target.value })}
                className="px-3 py-2 border rounded bg-white"
              />
              <input
                type="password"
                placeholder={configuredSecrets.courier_secrets?.redx_token ? 'RedX Bearer Token: Saved ✓' : 'RedX API Bearer Token'}
                value={String(courierSecrets.redx_token ?? '')}
                onChange={(e) => setCourierSecrets({ ...courierSecrets, redx_token: e.target.value })}
                className="px-3 py-2 border rounded bg-white"
              />
              <input
                type="text"
                placeholder={configuredSecrets.courier_secrets?.custom_webhook_url ? 'Custom Webhook URL: Saved ✓' : 'Custom Courier Webhook URL'}
                value={String(courierSecrets.custom_webhook_url ?? '')}
                onChange={(e) => setCourierSecrets({ ...courierSecrets, custom_webhook_url: e.target.value })}
                className="px-3 py-2 border rounded bg-white"
              />
            </div>
          </div>

          <div className="p-3 bg-[#f8fafc] border rounded space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold">Pathao Courier (Aladdin OAuth2 or Static Bearer Token)</div>
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#475569]">
                <input
                  type="checkbox"
                  checked={Boolean(courierSecrets.pathao_sandbox ?? configuredSecrets.courier_secrets?.pathao_sandbox)}
                  onChange={(e) => setCourierSecrets({ ...courierSecrets, pathao_sandbox: e.target.checked })}
                />
                Sandbox / Hermes Test Mode
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <input
                type="text"
                placeholder={configuredSecrets.courier_secrets?.pathao_store_id ? 'Pathao Store ID: Saved ✓' : 'Pathao Store ID (numeric)'}
                value={String(courierSecrets.pathao_store_id ?? '')}
                onChange={(e) => setCourierSecrets({ ...courierSecrets, pathao_store_id: e.target.value })}
                className="px-3 py-2 border rounded bg-white"
              />
              <input
                type="text"
                placeholder={configuredSecrets.courier_secrets?.pathao_client_id ? 'Client ID: Saved ✓' : 'Pathao Client ID'}
                value={String(courierSecrets.pathao_client_id ?? '')}
                onChange={(e) => setCourierSecrets({ ...courierSecrets, pathao_client_id: e.target.value })}
                className="px-3 py-2 border rounded bg-white"
              />
              <input
                type="password"
                placeholder={configuredSecrets.courier_secrets?.pathao_client_secret ? 'Client Secret: Saved ✓' : 'Pathao Client Secret'}
                value={String(courierSecrets.pathao_client_secret ?? '')}
                onChange={(e) => setCourierSecrets({ ...courierSecrets, pathao_client_secret: e.target.value })}
                className="px-3 py-2 border rounded bg-white"
              />
              <input
                type="text"
                placeholder={configuredSecrets.courier_secrets?.pathao_username ? 'Pathao Username/Email: Saved ✓' : 'Pathao Username / Email'}
                value={String(courierSecrets.pathao_username ?? '')}
                onChange={(e) => setCourierSecrets({ ...courierSecrets, pathao_username: e.target.value })}
                className="px-3 py-2 border rounded bg-white"
              />
              <input
                type="password"
                placeholder={configuredSecrets.courier_secrets?.pathao_password ? 'Pathao Password: Saved ✓' : 'Pathao Password'}
                value={String(courierSecrets.pathao_password ?? '')}
                onChange={(e) => setCourierSecrets({ ...courierSecrets, pathao_password: e.target.value })}
                className="px-3 py-2 border rounded bg-white"
              />
              <input
                type="password"
                placeholder={configuredSecrets.courier_secrets?.pathao_token ? 'Direct Token: Saved ✓' : 'Optional Direct Access Token'}
                value={String(courierSecrets.pathao_token ?? '')}
                onChange={(e) => setCourierSecrets({ ...courierSecrets, pathao_token: e.target.value })}
                className="px-3 py-2 border rounded bg-white"
              />
            </div>
          </div>

          <button type="button" onClick={() => saveGroup('courier_config', courierCfg, courierSecrets)} className="px-5 py-2.5 bg-[#00a650] text-white font-bold rounded">
            Save Encrypted Courier Keys
          </button>
        </div>
      )}

      {subTab === 'security' && (
        <div className="bg-white border border-[#e2e8f0] rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-bold">Auth, Google OAuth & Cloudflare Turnstile</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center gap-2 p-2.5 border rounded">
              <input type="checkbox" checked={secCfg.force_admin_2fa !== false} onChange={(e) => setSecCfg({ ...secCfg, force_admin_2fa: e.target.checked })} />
              Enforce Mandatory 2FA for All Admins
            </label>
            <label className="flex items-center gap-2 p-2.5 border rounded">
              <input type="checkbox" checked={secCfg.email_otp_signup_required !== false} onChange={(e) => setSecCfg({ ...secCfg, email_otp_signup_required: e.target.checked })} />
              Require Email OTP on Customer Sign Up
            </label>
            <label className="flex items-center gap-2 p-2.5 border rounded">
              <input type="checkbox" checked={Boolean(secCfg.google_oauth_enabled)} onChange={(e) => setSecCfg({ ...secCfg, google_oauth_enabled: e.target.checked })} />
              Enable Google One-Tap / Sign In
            </label>
            <input type="text" placeholder="Google Client ID" value={String(secCfg.google_client_id || '')} onChange={(e) => setSecCfg({ ...secCfg, google_client_id: e.target.value })} className="px-3 py-2 border rounded" />
            <label className="flex items-center gap-2 p-2.5 border rounded">
              <input type="checkbox" checked={Boolean(secCfg.turnstile_enabled)} onChange={(e) => setSecCfg({ ...secCfg, turnstile_enabled: e.target.checked })} />
              Enable Cloudflare Turnstile CAPTCHA
            </label>
            <input type="text" placeholder="Turnstile Site Key" value={String(secCfg.turnstile_site_key || '')} onChange={(e) => setSecCfg({ ...secCfg, turnstile_site_key: e.target.value })} className="px-3 py-2 border rounded" />
            <input
              type="password"
              placeholder={configuredSecrets.oauth_secrets?.turnstile_secret_key ? 'Turnstile Secret Key: Saved ✓ (leave blank to keep)' : 'Turnstile Secret Key (Server)'}
              value={String(secSecrets.turnstile_secret_key ?? '')}
              onChange={(e) => setSecSecrets({ ...secSecrets, turnstile_secret_key: e.target.value })}
              className="px-3 py-2 border rounded sm:col-span-2"
            />
          </div>
          <button type="button" onClick={() => saveGroup('auth_security_config', secCfg, secSecrets)} className="px-5 py-2.5 bg-[#00a650] text-white font-bold rounded">
            Save Security Settings
          </button>
        </div>
      )}

      {subTab === 'email' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#e2e8f0] rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-bold">Multi-Email Providers (Auto-Rotation)</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch('/admin/email-providers', {
                    method: 'POST',
                    isAdmin: true,
                    body: JSON.stringify({ ...emailForm, daily_limit: Number(emailForm.daily_limit), priority: Number(emailForm.priority) }),
                  });
                  showToast('Email provider added!', 'success');
                  loadAll();
                } catch (err) {
                  showToast((err as Error).message, 'error');
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2"
            >
              <input type="text" required placeholder="Label (e.g. Brevo #1)" value={emailForm.label} onChange={(e) => setEmailForm({ ...emailForm, label: e.target.value })} className="px-2.5 py-2 border rounded" />
              <select value={emailForm.provider_type} onChange={(e) => setEmailForm({ ...emailForm, provider_type: e.target.value })} className="px-2.5 py-2 border rounded bg-white">
                <option value="brevo">Brevo (300/day Free)</option>
                <option value="gmail_smtp">Gmail SMTP</option>
                <option value="resend">Resend API</option>
                <option value="custom_smtp">Custom SMTP</option>
              </select>
              <input type="text" required placeholder="Sender Name" value={emailForm.sender_name} onChange={(e) => setEmailForm({ ...emailForm, sender_name: e.target.value })} className="px-2.5 py-2 border rounded" />
              <input type="email" required placeholder="Sender Email" value={emailForm.sender_email} onChange={(e) => setEmailForm({ ...emailForm, sender_email: e.target.value })} className="px-2.5 py-2 border rounded" />
              <input type="password" placeholder="API Key / App Password" onChange={(e) => setEmailForm({ ...emailForm, credentials: { ...emailForm.credentials, apiKey: e.target.value, pass: e.target.value } })} className="px-2.5 py-2 border rounded" />
              <input type="number" placeholder="Daily Quota" value={emailForm.daily_limit} onChange={(e) => setEmailForm({ ...emailForm, daily_limit: e.target.value })} className="px-2.5 py-2 border rounded" />
              <input type="number" placeholder="Priority (1=first)" value={emailForm.priority} onChange={(e) => setEmailForm({ ...emailForm, priority: e.target.value })} className="px-2.5 py-2 border rounded" />
              <button type="submit" className="px-3 py-2 bg-[#f85606] text-white font-bold rounded">+ Add Email Provider</button>
            </form>

            <div className="flex gap-2 pt-2">
              <input type="email" placeholder="Recipient email for test..." value={testTo} onChange={(e) => setTestTo(e.target.value)} className="px-3 py-1.5 border rounded w-full sm:w-64" />
            </div>

            <div className="divide-y">
              {emailProviders.map((ep) => (
                <div key={ep.id} className="py-2 flex justify-between items-center">
                  <div>
                    <strong>{ep.label}</strong> ({ep.provider_type}) · {ep.sender_email} · Sent today: {ep.sent_today}/{ep.daily_limit}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!testTo) return showToast('Enter a recipient email above first', 'error');
                        try {
                          const r = await apiFetch<{ ok: boolean; error?: string }>(`/admin/email-providers/${ep.id}/test`, {
                            method: 'POST',
                            isAdmin: true,
                            body: JSON.stringify({ to: testTo }),
                          });
                          showToast(r.ok ? 'Test email sent!' : r.error || 'Failed', r.ok ? 'success' : 'error');
                        } catch (err) {
                          showToast((err as Error).message, 'error');
                        }
                      }}
                      className="px-2.5 py-1 border rounded"
                    >
                      Send Test
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await apiFetch(`/admin/email-providers/${ep.id}`, { method: 'DELETE', isAdmin: true });
                          showToast('Email provider deleted', 'info');
                          loadAll();
                        } catch (err) {
                          showToast((err as Error).message, 'error');
                        }
                      }}
                      className="text-[#b91c1c]"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-[#e2e8f0] rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-bold">White-Label Email Templates (Variables: {'{{company_name}}, {{user_name}}, {{otp_code}}, {{order_number}}'})</h3>
            {templates.map((tpl) => (
              <div key={tpl.key} className="p-3 border rounded space-y-2">
                <div className="font-bold uppercase text-[11px] text-[#f85606]">{tpl.key}</div>
                <input
                  type="text"
                  value={tpl.subject}
                  onChange={(e) =>
                    setTemplates(templates.map((t) => (t.key === tpl.key ? { ...t, subject: e.target.value } : t)))
                  }
                  className="w-full px-2.5 py-1.5 border rounded"
                />
                <textarea
                  rows={2}
                  value={tpl.body_html}
                  onChange={(e) =>
                    setTemplates(templates.map((t) => (t.key === tpl.key ? { ...t, body_html: e.target.value } : t)))
                  }
                  className="w-full px-2.5 py-1.5 border rounded font-mono"
                />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await apiFetch(`/admin/email-templates/${tpl.key}`, {
                        method: 'PATCH',
                        isAdmin: true,
                        body: JSON.stringify({ subject: tpl.subject, body_html: tpl.body_html }),
                      });
                      showToast(`Template "${tpl.key}" saved!`, 'success');
                    } catch (err) {
                      showToast((err as Error).message, 'error');
                    }
                  }}
                  className="px-3 py-1 bg-[#0f172a] text-white rounded font-semibold"
                >
                  Save Template
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'team' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-[#e2e8f0] rounded-lg p-5 space-y-3">
              <h3 className="text-sm font-bold">RBAC Roles & Permissions</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await apiFetch('/admin/team/roles', { method: 'POST', isAdmin: true, body: JSON.stringify(roleForm) });
                    setRoleForm({ name: '', permissions: [] });
                    showToast('Role created!', 'success');
                    loadAll();
                  } catch (err) {
                    showToast((err as Error).message, 'error');
                  }
                }}
                className="space-y-2.5"
              >
                <input
                  type="text"
                  required
                  placeholder="Role Name (e.g. Order Manager)"
                  value={roleForm.name}
                  onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
                  className="w-full px-3 py-2 border rounded"
                />
                <div className="grid grid-cols-2 gap-1 max-h-40 overflow-y-auto p-2 border rounded bg-[#f8fafc]">
                  {ALL_PERMISSIONS.map((perm) => (
                    <label key={perm} className="flex items-center gap-1.5 text-[11px]">
                      <input
                        type="checkbox"
                        checked={roleForm.permissions.includes(perm)}
                        onChange={(e) =>
                          setRoleForm({
                            ...roleForm,
                            permissions: e.target.checked
                              ? [...roleForm.permissions, perm]
                              : roleForm.permissions.filter((x) => x !== perm),
                          })
                        }
                      />
                      {perm}
                    </label>
                  ))}
                </div>
                <button type="submit" className="px-4 py-2 bg-[#0f172a] text-white font-bold rounded">+ Create Role</button>
              </form>
              <div className="divide-y pt-2">
                {roles.map((r) => (
                  <div key={r.id} className="py-2 flex justify-between items-center">
                    <div>
                      <strong>{r.name}</strong> ({Array.isArray(r.permissions) ? r.permissions.length : 0} permissions)
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await apiFetch(`/admin/team/roles/${r.id}`, { method: 'DELETE', isAdmin: true });
                          showToast('Role deleted', 'info');
                          loadAll();
                        } catch (err) {
                          showToast((err as Error).message, 'error');
                        }
                      }}
                      className="text-[#b91c1c]"
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-[#e2e8f0] rounded-lg p-5 space-y-3">
              <h3 className="text-sm font-bold">Staff & Sub-Admins</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await apiFetch('/admin/team/users', { method: 'POST', isAdmin: true, body: JSON.stringify(staffForm) });
                    setStaffForm({ name: '', email: '', phone: '', password: '', admin_role_id: '' });
                    showToast('Sub-admin account created!', 'success');
                    loadAll();
                  } catch (err) {
                    showToast((err as Error).message, 'error');
                  }
                }}
                className="grid grid-cols-2 gap-2"
              >
                <input type="text" required placeholder="Full Name" value={staffForm.name} onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })} className="px-2.5 py-2 border rounded" />
                <input type="email" required placeholder="Email" value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} className="px-2.5 py-2 border rounded" />
                <input type="password" required placeholder="Password (min 8)" value={staffForm.password} onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })} className="px-2.5 py-2 border rounded" />
                <select value={staffForm.admin_role_id} onChange={(e) => setStaffForm({ ...staffForm, admin_role_id: e.target.value })} className="px-2.5 py-2 border rounded bg-white">
                  <option value="">Select Role</option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
                <button type="submit" className="col-span-2 py-2 bg-[#f85606] text-white font-bold rounded">+ Add Sub-Admin</button>
              </form>

              <div className="divide-y pt-2">
                {staff.map((st) => (
                  <div key={st.id} className="py-2 flex justify-between items-center">
                    <div>
                      <strong>{st.name}</strong> ({st.email}) ·{' '}
                      <span className="uppercase text-[10px] font-bold px-1.5 py-0.5 bg-[#f1f5f9] rounded">
                        {st.role === 'admin' ? 'Super Admin' : st.role_name || 'Sub-Admin'}
                      </span>
                    </div>
                    {st.role === 'sub_admin' && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiFetch(`/admin/team/users/${st.id}`, { method: 'DELETE', isAdmin: true });
                            showToast('Staff removed', 'info');
                            loadAll();
                          } catch (err) {
                            showToast((err as Error).message, 'error');
                          }
                        }}
                        className="text-[#b91c1c]"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#e2e8f0] rounded-lg p-5">
            <h3 className="text-sm font-bold mb-3">Immutable Admin Audit Logs</h3>
            <div className="max-h-72 overflow-y-auto divide-y">
              {logs.map((l) => (
                <div key={l.id} className="py-2 flex flex-wrap justify-between items-center gap-2">
                  <div className="min-w-0 break-all">
                    <span className="font-mono font-bold text-[#0f172a]">{l.action}</span> on {l.entity_type} by{' '}
                    <strong>{l.actor_name || 'System'}</strong> ({l.ip_address})
                  </div>
                  <span className="text-[#64748b] tabular-nums shrink-0">{new Date(l.created_at).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
