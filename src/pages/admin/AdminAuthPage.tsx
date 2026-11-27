import React, { useState } from 'react';
import { ArrowLeft, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import { apiFetch, setAdminToken } from '../../lib/apiClient.ts';
import type { AdminUser } from '../../types/store.ts';

interface AdminAuthPageProps {
  onAuthenticated: (admin: AdminUser) => void;
}

export const AdminAuthPage: React.FC<AdminAuthPageProps> = ({ onAuthenticated }) => {
  const { identity, navigate } = useStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<'credentials' | '2fa'>('credentials');
  const [twoFaMethod, setTwoFaMethod] = useState<'totp' | 'email'>('totp');
  const [tempToken, setTempToken] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{
        requires2fa: boolean;
        method?: 'totp' | 'email';
        tempToken?: string;
        token?: string;
        admin?: AdminUser;
      }>('/admin-auth/login', {
        method: 'POST',
        isAdmin: true,
        body: JSON.stringify({ email, password }),
      });

      if (res.requires2fa && res.tempToken) {
        setTempToken(res.tempToken);
        setTwoFaMethod(res.method || 'totp');
        setStep('2fa');
      } else if (res.admin) {
        if (res.token) setAdminToken(res.token);
        onAuthenticated({
          ...res.admin,
          isSuperAdmin: res.admin.role === 'admin' || res.admin.permissions.includes('*'),
        });
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerify2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; admin: AdminUser }>('/admin-auth/verify-2fa', {
        method: 'POST',
        isAdmin: true,
        body: JSON.stringify({ tempToken, code }),
      });
      if (res.token) setAdminToken(res.token);
      onAuthenticated({
        ...res.admin,
        isSuperAdmin: res.admin.role === 'admin' || res.admin.permissions.includes('*'),
      });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0f172a] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-lg shadow-2xl border border-[#e2e8f0] overflow-hidden">
        <div className="bg-[#1e293b] text-white px-6 py-5 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#f85606]" />
              <h1 className="text-base font-bold">{identity.site_name} Control Portal</h1>
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5">
              Isolated Administrator Access · Mandatory 2FA Protected
            </p>
          </div>
        </div>

        <div className="p-6">
          {error && (
            <div className="mb-4 p-3 rounded bg-[#fee2e2] border border-[#fecaca] text-[#b91c1c] text-xs font-medium">
              {error}
            </div>
          )}

          {step === 'credentials' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0f172a] mb-1">Admin Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@yourdomain.com"
                  className="w-full px-3 py-2.5 text-sm border border-[#e2e8f0] rounded focus:outline-none focus:border-[#0f172a]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0f172a] mb-1">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#64748b] absolute left-3 top-3" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-[#e2e8f0] rounded focus:outline-none focus:border-[#0f172a]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 bg-[#0f172a] hover:bg-[#1e293b] text-white text-xs font-bold rounded tracking-wide disabled:opacity-60"
              >
                {loading ? 'VERIFYING...' : 'SIGN IN TO ADMIN PORTAL'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerify2fa} className="space-y-4">
              <div className="p-3 bg-[#f8fafc] border border-[#e2e8f0] rounded text-xs text-[#0f172a] flex items-start gap-2.5">
                <KeyRound className="w-4 h-4 text-[#f85606] shrink-0 mt-0.5" />
                <div>
                  {twoFaMethod === 'totp'
                    ? 'Open Google Authenticator / Authy and enter your 6-digit verification code.'
                    : 'A 6-digit 2FA verification code has been emailed to your admin address.'}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0f172a] mb-1">6-Digit 2FA Code</label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="000000"
                  className="w-full px-3 py-3 text-center text-lg font-mono tracking-[0.4em] border border-[#e2e8f0] rounded focus:outline-none focus:border-[#0f172a]"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setStep('credentials');
                    setCode('');
                    setError('');
                  }}
                  className="px-4 py-2.5 border border-[#e2e8f0] text-xs font-semibold rounded text-[#64748b]"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={loading || code.length !== 6}
                  className="flex-1 py-2.5 bg-[#f85606] hover:bg-[#d94802] text-white text-xs font-bold rounded disabled:opacity-60"
                >
                  {loading ? 'VERIFYING 2FA...' : 'VERIFY & ENTER PORTAL'}
                </button>
              </div>
            </form>
          )}

          <div className="mt-6 pt-4 border-t border-[#e2e8f0] flex justify-between items-center text-[11px] text-[#64748b]">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex items-center gap-1 hover:text-[#0f172a]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Storefront
            </button>
            <span>RBAC & Audit Logged</span>
          </div>
        </div>
      </div>
    </div>
  );
};
