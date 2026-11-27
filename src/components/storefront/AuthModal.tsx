import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, Mail, User, X } from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import { apiFetch } from '../../lib/apiClient.ts';
import type { CustomerUser } from '../../types/store.ts';

export const AuthModal: React.FC<{ standalone?: boolean }> = ({ standalone = false }) => {
  const {
    authModalOpen,
    authModalMode,
    closeAuthModal,
    handleAuthSuccess,
    authSecurityConfig,
    identity,
    navigate,
  } = useStore();

  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(authModalMode);
  const [step, setStep] = useState<'form' | 'otp' | 'reset_otp'>('form');
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  useEffect(() => {
    setMode(authModalMode);
    setStep('form');
    setError('');
    setInfoMsg('');
  }, [authModalMode, authModalOpen]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  // Handle Google OAuth code redirect back to /login?code=...
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    if (code && window.location.pathname === '/login') {
      setLoading(true);
      apiFetch<{ user: CustomerUser; token: string }>('/auth/oauth/google', {
        method: 'POST',
        body: JSON.stringify({ code, redirectUri: `${window.location.origin}/login` }),
      })
        .then((res) => {
          handleAuthSuccess(res.user, res.token);
          navigate('/');
        })
        .catch((err) => setError((err as Error).message))
        .finally(() => setLoading(false));
    }
  }, [handleAuthSuccess, navigate]);

  if (!standalone && !authModalOpen) return null;

  const handleGoogleLogin = async () => {
    setError('');
    try {
      const res = await apiFetch<{ url: string }>('/auth/oauth/google/url');
      window.location.href = res.url;
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const submitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ user: CustomerUser; token: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      await handleAuthSuccess(res.user, res.token);
      if (standalone) navigate('/');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const submitRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{
        requiresOtp: boolean;
        user?: CustomerUser;
        token?: string;
        message?: string;
      }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email: identifier, phone: phone || undefined, password }),
      });
      if (res.requiresOtp) {
        setStep('otp');
        setCooldown(60);
        setInfoMsg(res.message || 'Enter the 6-digit code sent to your email.');
      } else if (res.user) {
        await handleAuthSuccess(res.user, res.token);
        if (standalone) navigate('/');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const submitVerifySignupOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ user: CustomerUser; token: string }>('/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ email: identifier, code: otpCode }),
      });
      await handleAuthSuccess(res.user, res.token);
      if (standalone) navigate('/');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const submitForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: identifier }),
      });
      setStep('reset_otp');
      setCooldown(60);
      setInfoMsg(res.message);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const submitResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await apiFetch('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email: identifier, code: otpCode, newPassword }),
      });
      setMode('login');
      setStep('form');
      setInfoMsg('Password updated! You can now sign in.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const cardContent = (
    <div className="bg-white w-full max-w-[420px] rounded-md shadow-xl border border-[#eff0f5] p-6 relative">
      {!standalone && (
        <button
          type="button"
          onClick={closeAuthModal}
          className="absolute top-3.5 right-3.5 p-1.5 text-[#757575] hover:text-[#212121]"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>
      )}

      <div className="mb-5">
        <h2 className="text-xl font-bold text-[#212121]">
          {mode === 'login'
            ? `Sign in to ${identity.site_name}`
            : mode === 'register'
            ? `Create ${identity.site_name} Account`
            : 'Reset Your Password'}
        </h2>
        <p className="text-xs text-[#757575] mt-1">
          {mode === 'login'
            ? 'Access your orders, wishlist, and real-time support.'
            : mode === 'register'
            ? 'Verified email signup keeps your orders and wallet safe.'
            : 'We will send a 6-digit verification code to your email.'}
        </p>
      </div>

      {error && (
        <div className="mb-4 p-2.5 text-xs font-medium bg-[#fee2e2] text-[#b91c1c] rounded border border-[#fecaca]">
          {error}
        </div>
      )}
      {infoMsg && (
        <div className="mb-4 p-2.5 text-xs font-medium bg-[#dcfce7] text-[#15803d] rounded border border-[#bbf7d0]">
          {infoMsg}
        </div>
      )}

      {step === 'form' && mode === 'login' && (
        <form onSubmit={submitLogin} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-[#212121] mb-1">Email or Phone Number</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#9e9e9e] absolute left-3 top-2.5" />
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="you@example.com or 01XXXXXXXXX"
                className="w-full pl-9 pr-3 py-2 text-sm border border-[#eff0f5] rounded focus:outline-none focus:border-[var(--brand-primary)]"
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="text-xs font-medium text-[#212121]">Password</label>
              <button
                type="button"
                onClick={() => {
                  setMode('forgot');
                  setError('');
                }}
                className="text-xs text-[var(--brand-secondary)] hover:underline"
              >
                Forgot Password?
              </button>
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#9e9e9e] absolute left-3 top-2.5" />
              <input
                type={showPw ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full pl-9 pr-9 py-2 text-sm border border-[#eff0f5] rounded focus:outline-none focus:border-[var(--brand-primary)]"
              />
              <button
                type="button"
                onClick={() => setShowPw(!showPw)}
                className="absolute right-2.5 top-2.5 text-[#757575]"
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 text-sm font-semibold text-white bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] rounded disabled:opacity-60"
          >
            {loading ? 'Signing in...' : 'LOGIN'}
          </button>
        </form>
      )}

      {step === 'form' && mode === 'register' && (
        <form onSubmit={submitRegister} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-[#212121] mb-1">Full Name</label>
            <div className="relative">
              <User className="w-4 h-4 text-[#9e9e9e] absolute left-3 top-2.5" />
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your full name"
                className="w-full pl-9 pr-3 py-2 text-sm border border-[#eff0f5] rounded focus:outline-none focus:border-[var(--brand-primary)]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#212121] mb-1">Email Address</label>
            <input
              type="email"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-3 py-2 text-sm border border-[#eff0f5] rounded focus:outline-none focus:border-[var(--brand-primary)]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#212121] mb-1">Phone Number (Optional)</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="01XXXXXXXXX"
              className="w-full px-3 py-2 text-sm border border-[#eff0f5] rounded focus:outline-none focus:border-[var(--brand-primary)]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#212121] mb-1">Password</label>
            <div className="relative">
              <input
                type={showPw ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full px-3 pr-9 py-2 text-sm border border-[#eff0f5] rounded focus:outline-none focus:border-[var(--brand-primary)]"
              />
              <button
                type="button"
                onClick={() => setShowPw(!showPw)}
                className="absolute right-2.5 top-2.5 text-[#757575]"
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 text-sm font-semibold text-white bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] rounded disabled:opacity-60"
          >
            {loading ? 'Sending Verification Code...' : 'CONTINUE'}
          </button>
        </form>
      )}

      {step === 'otp' && (
        <form onSubmit={submitVerifySignupOtp} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-[#212121] mb-1">6-Digit Email Verification Code</label>
            <input
              type="text"
              required
              maxLength={6}
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
              placeholder="000000"
              className="w-full px-3 py-2.5 text-center text-lg font-mono tracking-[0.4em] border border-[#eff0f5] rounded focus:outline-none focus:border-[var(--brand-primary)]"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 text-sm font-semibold text-white bg-[var(--brand-primary)] rounded"
          >
            {loading ? 'Verifying...' : 'VERIFY & CREATE ACCOUNT'}
          </button>
          <div className="text-center">
            <button
              type="button"
              disabled={cooldown > 0}
              onClick={submitRegister}
              className="text-xs text-[var(--brand-secondary)] disabled:text-[#9e9e9e]"
            >
              {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend Verification Code'}
            </button>
          </div>
        </form>
      )}

      {mode === 'forgot' && step === 'form' && (
        <form onSubmit={submitForgotRequest} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-[#212121] mb-1">Registered Email Address</label>
            <input
              type="email"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-3 py-2 text-sm border border-[#eff0f5] rounded"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 text-sm font-semibold text-white bg-[var(--brand-primary)] rounded"
          >
            {loading ? 'Sending Reset Code...' : 'SEND 6-DIGIT RESET CODE'}
          </button>
        </form>
      )}

      {mode === 'forgot' && step === 'reset_otp' && (
        <form onSubmit={submitResetPassword} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-[#212121] mb-1">6-Digit Reset Code</label>
            <input
              type="text"
              required
              maxLength={6}
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
              placeholder="000000"
              className="w-full px-3 py-2 text-center font-mono tracking-[0.35em] border border-[#eff0f5] rounded"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#212121] mb-1">New Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full px-3 py-2 text-sm border border-[#eff0f5] rounded"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 text-sm font-semibold text-white bg-[var(--brand-primary)] rounded"
          >
            {loading ? 'Updating Password...' : 'RESET PASSWORD'}
          </button>
        </form>
      )}

      {/* 1-Click Google OAuth */}
      {authSecurityConfig.google_oauth_enabled && step === 'form' && mode !== 'forgot' && (
        <div className="mt-4">
          <div className="relative flex py-2 items-center">
            <div className="flex-grow border-t border-[#eff0f5]" />
            <span className="flex-shrink mx-3 text-[11px] text-[#9e9e9e]">OR</span>
            <div className="flex-grow border-t border-[#eff0f5]" />
          </div>
          <button
            type="button"
            onClick={handleGoogleLogin}
            className="w-full py-2.5 px-4 border border-[#eff0f5] rounded text-sm font-medium text-[#212121] hover:bg-[#f5f5f5] flex items-center justify-center gap-2"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24">
              <path fill="#EA4335" d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z" />
              <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.7-2.4 3.5l3.7 2.9c2.2-2 3.7-5 3.7-8.6z" />
              <path fill="#FBBC05" d="M5.3 14.8c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3L1.6 7.4C.6 9.4 0 11.6 0 14s.6 4.6 1.6 6.6l3.7-2.8z" />
              <path fill="#34A853" d="M12 23c3.2 0 6-1.1 8-2.9l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5l-3.7 2.8C3.5 20.4 7.4 23 12 23z" />
            </svg>
            Continue with Google
          </button>
        </div>
      )}

      <div className="mt-4 pt-3 border-t border-[#eff0f5] text-center text-xs text-[#757575]">
        {mode === 'login' ? (
          <>
            New customer?{' '}
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setStep('form');
                setError('');
              }}
              className="text-[var(--brand-primary)] font-semibold hover:underline"
            >
              Sign Up
            </button>
          </>
        ) : (
          <>
            Already have an account?{' '}
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setStep('form');
                setError('');
              }}
              className="text-[var(--brand-primary)] font-semibold hover:underline"
            >
              Login
            </button>
          </>
        )}
      </div>
    </div>
  );

  if (standalone) {
    return <div className="min-h-[75vh] flex items-center justify-center p-4 bg-[var(--bg-canvas)]">{cardContent}</div>;
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      {cardContent}
    </div>
  );
};
