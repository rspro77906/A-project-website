import React, { useState } from 'react';
import { CheckCircle2, Database, HardDrive, ShieldCheck, Store } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { apiFetch } from '../lib/apiClient.ts';

export const SetupWizard: React.FC = () => {
  const { refreshBootstrap, navigate, showToast } = useStore();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  // Step 1: DB
  const [useExternalDb, setUseExternalDb] = useState(false);
  const [databaseUrl, setDatabaseUrl] = useState('');
  const [dbTestResult, setDbTestResult] = useState<{ ok?: boolean; version?: string; latencyMs?: number; error?: string } | null>(null);

  // Step 2: Super Admin + 2FA
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPhone, setAdminPhone] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [enable2fa, setEnable2fa] = useState(true);
  const [totpSecret, setTotpSecret] = useState('');
  const [otpAuthUri, setOtpAuthUri] = useState('');
  const [totpCode, setTotpCode] = useState('');

  // Step 3: Store Identity
  const [siteName, setSiteName] = useState('');
  const [tagline, setTagline] = useState('Trusted Online Marketplace');
  const [currencySymbol, setCurrencySymbol] = useState('৳');
  const [defaultLang, setDefaultLang] = useState<'en' | 'bn'>('en');
  const [supportPhone, setSupportPhone] = useState('');

  // Step 4: Storage
  const [configureStorage, setConfigureStorage] = useState(false);
  const [storageLabel, setStorageLabel] = useState('Primary Cloud Storage');
  const [providerType, setProviderType] = useState<'r2' | 'b2' | 's3' | 'cloudinary' | 'imagekit'>('imagekit');
  const [publicBaseUrl, setPublicBaseUrl] = useState('');
  const [usageLimitMb, setUsageLimitMb] = useState('10000');
  const [creds, setCreds] = useState<Record<string, string>>({});
  const [storageTest, setStorageTest] = useState<{ ok?: boolean; latencyMs?: number; error?: string } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const testDb = async () => {
    setError('');
    setDbTestResult(null);
    const res = await apiFetch<{ ok: boolean; version?: string; latencyMs?: number; error?: string }>('/setup/test-db', {
      method: 'POST',
      body: JSON.stringify({ connectionUrl: databaseUrl }),
    });
    setDbTestResult(res);
  };

  const generateTotp = async () => {
    const res = await apiFetch<{ secret: string; otpAuthUri: string }>('/setup/generate-totp', {
      method: 'POST',
      body: JSON.stringify({ email: adminEmail || 'admin@store.local', siteName: siteName || 'Store' }),
    });
    setTotpSecret(res.secret);
    setOtpAuthUri(res.otpAuthUri);
  };

  const testStorage = async () => {
    setError('');
    setStorageTest(null);
    const res = await apiFetch<{ ok: boolean; latencyMs?: number; error?: string }>('/setup/test-storage', {
      method: 'POST',
      body: JSON.stringify({
        label: storageLabel,
        provider_type: providerType,
        public_base_url: publicBaseUrl,
        credentials: creds,
      }),
    });
    setStorageTest(res);
  };

  const finishSetup = async () => {
    setSubmitting(true);
    setError('');
    try {
      await apiFetch('/setup/initialize', {
        method: 'POST',
        body: JSON.stringify({
          databaseUrl: useExternalDb && databaseUrl ? databaseUrl : undefined,
          admin: {
            name: adminName,
            email: adminEmail,
            phone: adminPhone || undefined,
            password: adminPassword,
            enable2fa,
            totpSecret: enable2fa ? totpSecret : undefined,
            totpCode: enable2fa ? totpCode : undefined,
          },
          store: {
            site_name: siteName,
            tagline,
            currency_symbol: currencySymbol,
            default_language: defaultLang,
            support_email: adminEmail,
            support_phone: supportPhone || adminPhone,
          },
          storage: configureStorage
            ? {
                label: storageLabel,
                provider_type: providerType,
                public_base_url: publicBaseUrl,
                usage_limit_mb: usageLimitMb ? Number(usageLimitMb) : null,
                credentials: creds,
              }
            : undefined,
        }),
      });
      await refreshBootstrap();
      showToast('Store initialized! Setup wizard is now permanently locked.', 'success');
      navigate('/admin');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const steps = [
    { num: 1, title: 'Database', icon: Database },
    { num: 2, title: 'Super Admin', icon: ShieldCheck },
    { num: 3, title: 'Store Identity', icon: Store },
    { num: 4, title: 'Cloud Storage', icon: HardDrive },
  ] as const;

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-white border border-[#e2e8f0] rounded-lg shadow-sm overflow-hidden">
        <div className="bg-[#0f172a] text-white px-6 py-5">
          <h1 className="text-xl font-bold">First-Run Platform Setup Wizard</h1>
          <p className="text-xs text-slate-300 mt-1">
            Configure your PostgreSQL database, Super Admin security, branding, and cloud storage. Locks permanently once completed.
          </p>
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-4 border-b border-[#e2e8f0] bg-[#f8fafc]">
          {steps.map((s) => {
            const Icon = s.icon;
            const active = step === s.num;
            const done = step > s.num;
            return (
              <div
                key={s.num}
                className={`px-3 py-3 flex items-center gap-2 text-xs font-semibold border-b-2 ${
                  active
                    ? 'border-[#f85606] text-[#0f172a] bg-white'
                    : done
                    ? 'border-[#00a650] text-[#00a650]'
                    : 'border-transparent text-[#64748b]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{s.num}. {s.title}</span>
              </div>
            );
          })}
        </div>

        <div className="p-6">
          {error && (
            <div className="mb-4 p-3 rounded bg-[#fee2e2] text-[#b91c1c] text-xs font-medium">{error}</div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <h2 className="text-base font-bold text-[#0f172a]">Step 1 — PostgreSQL Database Check</h2>
              <div className="space-y-2">
                <label className="flex items-center gap-2.5 p-3 border rounded cursor-pointer hover:bg-[#f8fafc]">
                  <input
                    type="radio"
                    checked={!useExternalDb}
                    onChange={() => setUseExternalDb(false)}
                  />
                  <div>
                    <div className="text-sm font-semibold text-[#0f172a]">Built-in Persistent PostgreSQL 16</div>
                    <div className="text-xs text-[#64748b]">Ready immediately with zero external setup. You can add Neon/Aiven/VPS mirrors anytime in Admin Panel.</div>
                  </div>
                </label>

                <label className="flex items-center gap-2.5 p-3 border rounded cursor-pointer hover:bg-[#f8fafc]">
                  <input
                    type="radio"
                    checked={useExternalDb}
                    onChange={() => setUseExternalDb(true)}
                  />
                  <div>
                    <div className="text-sm font-semibold text-[#0f172a]">Connect External PostgreSQL (Neon / Aiven / Supabase / VPS)</div>
                    <div className="text-xs text-[#64748b]">Paste your `postgresql://...` connection string and test it live.</div>
                  </div>
                </label>
              </div>

              {useExternalDb && (
                <div className="space-y-2 pt-2">
                  <input
                    type="text"
                    value={databaseUrl}
                    onChange={(e) => setDatabaseUrl(e.target.value)}
                    placeholder="postgresql://user:password@host:5432/dbname?sslmode=require"
                    className="w-full px-3 py-2 text-xs font-mono border border-[#e2e8f0] rounded"
                  />
                  <button
                    type="button"
                    onClick={testDb}
                    className="px-4 py-2 text-xs font-semibold bg-[#0f172a] text-white rounded"
                  >
                    Test PostgreSQL Connection
                  </button>
                  {dbTestResult && (
                    <div className={`p-2.5 rounded text-xs ${dbTestResult.ok ? 'bg-[#dcfce7] text-[#15803d]' : 'bg-[#fee2e2] text-[#b91c1c]'}`}>
                      {dbTestResult.ok
                        ? `Connected (${dbTestResult.latencyMs}ms): ${dbTestResult.version}`
                        : `Failed: ${dbTestResult.error}`}
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end pt-3">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-5 py-2.5 text-xs font-semibold bg-[#f85606] text-white rounded hover:bg-[#d94802]"
                >
                  Continue to Super Admin →
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3.5">
              <h2 className="text-base font-bold text-[#0f172a]">Step 2 — Super Admin Account & 2FA</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#0f172a] mb-1">Owner Full Name</label>
                  <input
                    type="text"
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="Store Owner"
                    className="w-full px-3 py-2 text-sm border border-[#e2e8f0] rounded"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0f172a] mb-1">Admin Email</label>
                  <input
                    type="email"
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="owner@yourdomain.com"
                    className="w-full px-3 py-2 text-sm border border-[#e2e8f0] rounded"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0f172a] mb-1">Phone Number</label>
                  <input
                    type="tel"
                    value={adminPhone}
                    onChange={(e) => setAdminPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="w-full px-3 py-2 text-sm border border-[#e2e8f0] rounded"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0f172a] mb-1">Strong Password (min 8 chars)</label>
                  <input
                    type="password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 text-sm border border-[#e2e8f0] rounded"
                  />
                </div>
              </div>

              <div className="p-3.5 border border-[#e2e8f0] rounded bg-[#f8fafc] space-y-2.5">
                <label className="flex items-center gap-2 text-xs font-semibold text-[#0f172a]">
                  <input type="checkbox" checked={enable2fa} onChange={(e) => setEnable2fa(e.target.checked)} />
                  Enable Mandatory Authenticator 2FA (Google Authenticator / Authy)
                </label>

                {enable2fa && (
                  <div className="space-y-2">
                    {!totpSecret ? (
                      <button
                        type="button"
                        onClick={generateTotp}
                        className="px-3 py-1.5 text-xs font-semibold bg-[#0f172a] text-white rounded"
                      >
                        Generate 2FA Secret Key
                      </button>
                    ) : (
                      <div className="space-y-2">
                        <div className="text-xs text-[#0f172a]">
                          Add this Setup Key to Google Authenticator / Authy:
                        </div>
                        <div className="p-2 bg-white border border-[#e2e8f0] rounded font-mono text-xs select-all break-all">
                          {totpSecret}
                        </div>
                        <div className="text-[11px] text-[#64748b] break-all">URI: {otpAuthUri}</div>
                        <div>
                          <label className="block text-xs font-medium text-[#0f172a] mb-1">
                            Enter 6-Digit Code from Authenticator App to Verify
                          </label>
                          <input
                            type="text"
                            maxLength={6}
                            value={totpCode}
                            onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                            placeholder="000000"
                            className="w-40 px-3 py-2 text-center font-mono tracking-widest border border-[#e2e8f0] rounded bg-white"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex justify-between pt-2">
                <button type="button" onClick={() => setStep(1)} className="px-4 py-2 text-xs font-semibold border rounded">
                  ← Back
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!adminName || !adminEmail || adminPassword.length < 8) {
                      setError('Fill in name, email, and at least 8-char password');
                      return;
                    }
                    if (enable2fa && (!totpSecret || totpCode.length !== 6)) {
                      setError('Generate and enter the 6-digit Authenticator verification code');
                      return;
                    }
                    setError('');
                    setStep(3);
                  }}
                  className="px-5 py-2.5 text-xs font-semibold bg-[#f85606] text-white rounded"
                >
                  Continue to Store Identity →
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3.5">
              <h2 className="text-base font-bold text-[#0f172a]">Step 3 — White-Label Store Identity</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Store / Brand Name</label>
                  <input
                    type="text"
                    value={siteName}
                    onChange={(e) => setSiteName(e.target.value)}
                    placeholder="e.g. DeshiMart"
                    className="w-full px-3 py-2 text-sm border border-[#e2e8f0] rounded"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Tagline</label>
                  <input
                    type="text"
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#e2e8f0] rounded"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Currency Symbol</label>
                  <input
                    type="text"
                    value={currencySymbol}
                    onChange={(e) => setCurrencySymbol(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#e2e8f0] rounded"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Default Language</label>
                  <select
                    value={defaultLang}
                    onChange={(e) => setDefaultLang(e.target.value as 'en' | 'bn')}
                    className="w-full px-3 py-2 text-sm border border-[#e2e8f0] rounded bg-white"
                  >
                    <option value="en">English (EN)</option>
                    <option value="bn">বাংলা (BN)</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Support Phone</label>
                  <input
                    type="text"
                    value={supportPhone}
                    onChange={(e) => setSupportPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="w-full px-3 py-2 text-sm border border-[#e2e8f0] rounded"
                  />
                </div>
              </div>
              <div className="flex justify-between pt-2">
                <button type="button" onClick={() => setStep(2)} className="px-4 py-2 text-xs font-semibold border rounded">
                  ← Back
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!siteName.trim()) {
                      setError('Store name is required');
                      return;
                    }
                    setError('');
                    setStep(4);
                  }}
                  className="px-5 py-2.5 text-xs font-semibold bg-[#f85606] text-white rounded"
                >
                  Continue to Storage →
                </button>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <h2 className="text-base font-bold text-[#0f172a]">Step 4 — Cloud Image Storage (Optional Now)</h2>
              <label className="flex items-center gap-2 text-xs font-semibold text-[#0f172a]">
                <input
                  type="checkbox"
                  checked={configureStorage}
                  onChange={(e) => setConfigureStorage(e.target.checked)}
                />
                Connect Primary Cloud Storage Now (Cloudflare R2 / ImageKit / Cloudinary / Backblaze B2)
              </label>

              {!configureStorage ? (
                <div className="p-3.5 bg-[#f8fafc] border border-[#e2e8f0] rounded text-xs text-[#64748b]">
                  You can skip this step and add multiple free Storage Providers (ImageKit, Cloudinary, R2, B2) anytime from <strong>Admin Panel → Infrastructure → Storage Manager</strong>.
                </div>
              ) : (
                <div className="space-y-3 border border-[#e2e8f0] rounded p-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium mb-1">Provider Type</label>
                      <select
                        value={providerType}
                        onChange={(e) => {
                          setProviderType(e.target.value as typeof providerType);
                          setCreds({});
                        }}
                        className="w-full px-3 py-2 text-sm border rounded bg-white"
                      >
                        <option value="imagekit">ImageKit.io (20GB Free, No Card)</option>
                        <option value="cloudinary">Cloudinary (25GB Free, No Card)</option>
                        <option value="r2">Cloudflare R2 (10GB Free, 0 Egress)</option>
                        <option value="b2">Backblaze B2 (10GB Free)</option>
                        <option value="s3">Custom S3 / MinIO</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Account Label</label>
                      <input
                        type="text"
                        value={storageLabel}
                        onChange={(e) => setStorageLabel(e.target.value)}
                        className="w-full px-3 py-2 text-sm border rounded"
                      />
                    </div>
                  </div>

                  {(providerType === 'r2' || providerType === 'b2' || providerType === 's3') && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        placeholder="Endpoint URL (https://...r2.cloudflarestorage.com)"
                        onChange={(e) => setCreds({ ...creds, endpoint: e.target.value })}
                        className="px-3 py-2 text-xs border rounded"
                      />
                      <input
                        type="text"
                        placeholder="Bucket Name"
                        onChange={(e) => setCreds({ ...creds, bucket: e.target.value })}
                        className="px-3 py-2 text-xs border rounded"
                      />
                      <input
                        type="text"
                        placeholder="Access Key ID"
                        onChange={(e) => setCreds({ ...creds, accessKeyId: e.target.value })}
                        className="px-3 py-2 text-xs border rounded"
                      />
                      <input
                        type="password"
                        placeholder="Secret Access Key"
                        onChange={(e) => setCreds({ ...creds, secretAccessKey: e.target.value })}
                        className="px-3 py-2 text-xs border rounded"
                      />
                      <input
                        type="text"
                        placeholder="Public CDN Domain (https://pub-xxx.r2.dev)"
                        value={publicBaseUrl}
                        onChange={(e) => setPublicBaseUrl(e.target.value)}
                        className="sm:col-span-2 px-3 py-2 text-xs border rounded"
                      />
                    </div>
                  )}

                  {providerType === 'cloudinary' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        placeholder="Cloud Name"
                        onChange={(e) => setCreds({ ...creds, cloudName: e.target.value })}
                        className="px-3 py-2 text-xs border rounded"
                      />
                      <input
                        type="text"
                        placeholder="API Key"
                        onChange={(e) => setCreds({ ...creds, apiKey: e.target.value })}
                        className="px-3 py-2 text-xs border rounded"
                      />
                      <input
                        type="password"
                        placeholder="API Secret"
                        onChange={(e) => setCreds({ ...creds, apiSecret: e.target.value })}
                        className="px-3 py-2 text-xs border rounded"
                      />
                    </div>
                  )}

                  {providerType === 'imagekit' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        placeholder="Public Key"
                        onChange={(e) => setCreds({ ...creds, publicKey: e.target.value })}
                        className="px-3 py-2 text-xs border rounded"
                      />
                      <input
                        type="password"
                        placeholder="Private Key"
                        onChange={(e) => setCreds({ ...creds, privateKey: e.target.value })}
                        className="px-3 py-2 text-xs border rounded"
                      />
                      <input
                        type="text"
                        placeholder="URL Endpoint (https://ik.imagekit.io/yourid)"
                        onChange={(e) => {
                          setCreds({ ...creds, urlEndpoint: e.target.value });
                          setPublicBaseUrl(e.target.value);
                        }}
                        className="sm:col-span-2 px-3 py-2 text-xs border rounded"
                      />
                    </div>
                  )}

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={testStorage}
                      className="px-3 py-1.5 text-xs font-semibold bg-[#0f172a] text-white rounded"
                    >
                      Test Connection
                    </button>
                    <input
                      type="number"
                      placeholder="Limit MB"
                      value={usageLimitMb}
                      onChange={(e) => setUsageLimitMb(e.target.value)}
                      className="w-28 px-2 py-1 text-xs border rounded"
                    />
                  </div>
                  {storageTest && (
                    <div className={`p-2 rounded text-xs ${storageTest.ok ? 'bg-[#dcfce7] text-[#15803d]' : 'bg-[#fee2e2] text-[#b91c1c]'}`}>
                      {storageTest.ok ? `Upload & Public Read OK (${storageTest.latencyMs}ms)` : storageTest.error}
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-between pt-3">
                <button type="button" onClick={() => setStep(3)} className="px-4 py-2 text-xs font-semibold border rounded">
                  ← Back
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={finishSetup}
                  className="px-6 py-2.5 text-xs font-bold bg-[#00a650] text-white rounded flex items-center gap-1.5 disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {submitting ? 'Initializing Platform...' : 'Complete Setup & Lock Wizard'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
