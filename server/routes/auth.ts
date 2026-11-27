import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.ts';
import {
  decryptSecret,
  generateNumericOtp,
  hashOtp,
  hashPassword,
  signCustomerToken,
  verifyPassword,
} from '../crypto.ts';
import { db } from '../db/manager.ts';
import { renderAndSendTemplate } from '../email/manager.ts';
import {
  getClientIp,
  isBlockedIdentity,
  rateLimit,
  requireCustomerAuth,
  verifyTurnstileToken,
} from '../security/middleware.ts';

const router = Router();

function setCustomerCookie(res: import('express').Response, token: string) {
  res.cookie('store_token', token, {
    httpOnly: true,
    secure: config.isProd || config.appUrl.startsWith('https://'),
    sameSite: config.appUrl.startsWith('https://') ? 'none' : 'lax',
    partitioned: config.appUrl.startsWith('https://'),
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  phone: z.string().optional(),
  password: z.string().min(6).max(128),
  turnstileToken: z.string().optional(),
});

router.post('/register', rateLimit(5, 60_000, 'auth_reg'), async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration details' });
  }
  const { name, email, phone, password, turnstileToken } = parsed.data;
  const cleanEmail = email.toLowerCase().trim();
  const ip = getClientIp(req);

  const blocked = await isBlockedIdentity({ ip, email: cleanEmail, phone });
  if (blocked) return res.status(403).json({ error: blocked });

  const turnstileOk = await verifyTurnstileToken(turnstileToken, ip);
  if (!turnstileOk) return res.status(400).json({ error: 'Security verification failed. Please retry.' });

  const existing = await db.query<{ id: string }>(
    `SELECT id FROM users WHERE email = $1 OR ($2::text IS NOT NULL AND phone = $2) LIMIT 1`,
    [cleanEmail, phone?.trim() || null]
  );
  if (existing.rows.length > 0) {
    return res.status(409).json({ error: 'An account with this email or phone already exists' });
  }

  const passwordHash = await hashPassword(password);

  // Check if Email OTP signup verification is required & if an email provider is configured
  const [secRes, providerRes] = await Promise.all([
    db.query<{ value: Record<string, unknown> }>(`SELECT value FROM site_settings WHERE key = 'auth_security_config' LIMIT 1`),
    db.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM email_providers WHERE is_active = true`),
  ]);

  const otpRequired = secRes.rows[0]?.value?.email_otp_signup_required !== false;
  const hasEmailProvider = Number(providerRes.rows[0]?.cnt || 0) > 0;

  if (otpRequired && hasEmailProvider) {
    // Check 60s resend cooldown
    const recentOtp = await db.query<{ created_at: string }>(
      `SELECT created_at FROM otp_codes WHERE email = $1 AND purpose = 'signup' AND created_at > NOW() - INTERVAL '60 seconds' ORDER BY created_at DESC LIMIT 1`,
      [cleanEmail]
    );
    if (recentOtp.rows.length > 0) {
      return res.status(429).json({ error: 'Please wait 60 seconds before requesting another verification code' });
    }

    const code = generateNumericOtp(6);
    const codeHash = hashOtp(code, cleanEmail);
    const pendingPayload = {
      name: name.trim(),
      phone: phone?.trim() || null,
      passwordHash,
    };

    await db.query(
      `INSERT INTO otp_codes (id, email, code_hash, purpose, pending_payload, expires_at)
       VALUES ($1, $2, $3, 'signup', $4::jsonb, NOW() + INTERVAL '10 minutes')`,
      [crypto.randomUUID(), cleanEmail, codeHash, JSON.stringify(pendingPayload)]
    );

    const mailRes = await renderAndSendTemplate('signup_otp', cleanEmail, {
      user_name: name.trim(),
      otp_code: code,
      expire_minutes: '10',
    });

    if (!mailRes.ok) {
      return res.status(502).json({ error: mailRes.error || 'Failed to send verification OTP email' });
    }

    return res.json({
      requiresOtp: true,
      email: cleanEmail,
      message: 'A 6-digit verification code has been sent to your email.',
    });
  }

  // Create immediately if Admin disabled Email OTP or no email provider is configured yet
  const userId = crypto.randomUUID();
  await db.query(
    `INSERT INTO users (id, name, email, phone, password_hash, role, is_verified)
     VALUES ($1, $2, $3, $4, $5, 'customer', true)`,
    [userId, name.trim(), cleanEmail, phone?.trim() || null, passwordHash]
  );

  const token = signCustomerToken({ sub: userId, role: 'customer', email: cleanEmail, name: name.trim() });
  setCustomerCookie(res, token);
  res.json({
    requiresOtp: false,
    token,
    user: { id: userId, name: name.trim(), email: cleanEmail, phone: phone?.trim() || null, coins_balance: 0 },
  });
});

router.post('/verify-otp', rateLimit(10, 60_000, 'auth_otp'), async (req, res) => {
  const { email, code } = req.body as { email?: string; code?: string };
  if (!email || !code || !/^\d{6}$/.test(code.trim())) {
    return res.status(400).json({ error: 'Valid email and 6-digit OTP code required' });
  }
  const cleanEmail = email.toLowerCase().trim();

  const otpRes = await db.query<{
    id: string;
    code_hash: string;
    pending_payload: { name: string; phone: string | null; passwordHash: string } | null;
    attempts: number;
  }>(
    `SELECT id, code_hash, pending_payload, attempts FROM otp_codes
     WHERE email = $1 AND purpose = 'signup' AND used_at IS NULL AND expires_at > NOW()
     ORDER BY created_at DESC LIMIT 1`,
    [cleanEmail]
  );

  if (otpRes.rows.length === 0) {
    return res.status(400).json({ error: 'Verification code expired or not found' });
  }
  const otpRow = otpRes.rows[0];
  if (otpRow.attempts >= 5) {
    return res.status(429).json({ error: 'Maximum OTP attempts exceeded. Please request a new code.' });
  }

  const incomingHash = hashOtp(code.trim(), cleanEmail);
  if (incomingHash !== otpRow.code_hash) {
    await db.query(`UPDATE otp_codes SET attempts = attempts + 1 WHERE id = $1`, [otpRow.id]);
    return res.status(400).json({ error: 'Incorrect verification code' });
  }

  if (!otpRow.pending_payload) {
    return res.status(400).json({ error: 'Invalid pending registration state' });
  }

  const userId = crypto.randomUUID();
  const payload = otpRow.pending_payload;

  await db.withTransaction(async (tx) => {
    await tx.query(`UPDATE otp_codes SET used_at = NOW() WHERE id = $1`, [otpRow.id]);
    await tx.query(
      `INSERT INTO users (id, name, email, phone, password_hash, role, is_verified)
       VALUES ($1, $2, $3, $4, $5, 'customer', true)
       ON CONFLICT (email) DO UPDATE SET is_verified = true`,
      [userId, payload.name, cleanEmail, payload.phone, payload.passwordHash]
    );
  });

  const userRes = await db.query<{ id: string; name: string; email: string; phone: string | null; coins_balance: number }>(
    `SELECT id, name, email, phone, coins_balance FROM users WHERE email = $1 LIMIT 1`,
    [cleanEmail]
  );
  const user = userRes.rows[0];
  const token = signCustomerToken({ sub: user.id, role: 'customer', email: user.email, name: user.name });
  setCustomerCookie(res, token);
  res.json({ token, user });
});

router.post('/login', rateLimit(5, 60_000, 'auth_login'), async (req, res) => {
  const { identifier, password, turnstileToken } = req.body as {
    identifier?: string;
    password?: string;
    turnstileToken?: string;
  };
  if (!identifier || !password) {
    return res.status(400).json({ error: 'Email/Phone and password are required' });
  }

  const ip = getClientIp(req);
  const clean = identifier.trim().toLowerCase();

  const blocked = await isBlockedIdentity({ ip, email: clean, phone: identifier.trim() });
  if (blocked) return res.status(403).json({ error: blocked });

  const turnstileOk = await verifyTurnstileToken(turnstileToken, ip);
  if (!turnstileOk) return res.status(400).json({ error: 'Security verification failed' });

  const userRes = await db.query<{
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    password_hash: string | null;
    role: string;
    is_banned: boolean;
    ban_reason: string | null;
    failed_login_attempts: number;
    locked_until: string | null;
    coins_balance: number;
    avatar_url: string | null;
  }>(
    `SELECT id, name, email, phone, password_hash, role, is_banned, ban_reason, failed_login_attempts, locked_until, coins_balance, avatar_url
     FROM users
     WHERE (LOWER(email) = $1 OR phone = $2) AND role = 'customer'
     LIMIT 1`,
    [clean, identifier.trim()]
  );

  if (userRes.rows.length === 0) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const user = userRes.rows[0];
  if (user.is_banned) {
    return res.status(403).json({ error: user.ban_reason || 'Account suspended' });
  }
  if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
    return res.status(423).json({ error: 'Account temporarily locked due to failed attempts. Try again later.' });
  }

  const valid = user.password_hash ? await verifyPassword(password, user.password_hash) : false;
  if (!valid) {
    const nextAttempts = (user.failed_login_attempts || 0) + 1;
    if (nextAttempts >= 5) {
      await db.query(
        `UPDATE users SET failed_login_attempts = $1, locked_until = NOW() + INTERVAL '15 minutes' WHERE id = $2`,
        [nextAttempts, user.id]
      );
    } else {
      await db.query(`UPDATE users SET failed_login_attempts = $1 WHERE id = $2`, [nextAttempts, user.id]);
    }
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  await db.query(`UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = $1`, [user.id]);

  const token = signCustomerToken({
    sub: user.id,
    role: 'customer',
    email: user.email || undefined,
    name: user.name,
  });
  setCustomerCookie(res, token);

  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      coins_balance: user.coins_balance,
      avatar_url: user.avatar_url,
    },
  });
});

router.post('/forgot-password', rateLimit(5, 60_000, 'auth_fp'), async (req, res) => {
  const { email } = req.body as { email?: string };
  if (!email) return res.status(400).json({ error: 'Email is required' });
  const cleanEmail = email.toLowerCase().trim();

  const userRes = await db.query<{ id: string; name: string }>(
    `SELECT id, name FROM users WHERE LOWER(email) = $1 AND role = 'customer' LIMIT 1`,
    [cleanEmail]
  );
  if (userRes.rows.length === 0) {
    // Do not leak email enumeration, but inform if no email provider configured
    return res.json({ ok: true, message: 'If an account exists, a 6-digit reset code has been sent.' });
  }

  const code = generateNumericOtp(6);
  const codeHash = hashOtp(code, cleanEmail);
  await db.query(
    `INSERT INTO otp_codes (id, email, code_hash, purpose, expires_at)
     VALUES ($1, $2, $3, 'forgot_password', NOW() + INTERVAL '10 minutes')`,
    [crypto.randomUUID(), cleanEmail, codeHash]
  );

  const mailRes = await renderAndSendTemplate('forgot_password_otp', cleanEmail, {
    user_name: userRes.rows[0].name,
    otp_code: code,
    expire_minutes: '10',
  });
  if (!mailRes.ok) {
    return res.status(502).json({ error: mailRes.error || 'Could not send reset code email' });
  }

  res.json({ ok: true, message: 'A 6-digit password reset code has been sent to your email.' });
});

router.post('/reset-password', rateLimit(5, 60_000, 'auth_rp'), async (req, res) => {
  const { email, code, newPassword } = req.body as { email?: string; code?: string; newPassword?: string };
  if (!email || !code || !newPassword || newPassword.length < 6) {
    return res.status(400).json({ error: 'Valid email, 6-digit code, and new password (min 6 chars) required' });
  }
  const cleanEmail = email.toLowerCase().trim();

  const otpRes = await db.query<{ id: string; code_hash: string; attempts: number }>(
    `SELECT id, code_hash, attempts FROM otp_codes
     WHERE email = $1 AND purpose = 'forgot_password' AND used_at IS NULL AND expires_at > NOW()
     ORDER BY created_at DESC LIMIT 1`,
    [cleanEmail]
  );
  if (otpRes.rows.length === 0) {
    return res.status(400).json({ error: 'Reset code expired or not found' });
  }
  const otpRow = otpRes.rows[0];
  if (otpRow.attempts >= 5) {
    return res.status(429).json({ error: 'Maximum OTP attempts exceeded' });
  }
  if (hashOtp(code.trim(), cleanEmail) !== otpRow.code_hash) {
    await db.query(`UPDATE otp_codes SET attempts = attempts + 1 WHERE id = $1`, [otpRow.id]);
    return res.status(400).json({ error: 'Invalid reset code' });
  }

  const nextHash = await hashPassword(newPassword);
  await db.withTransaction(async (tx) => {
    await tx.query(`UPDATE otp_codes SET used_at = NOW() WHERE id = $1`, [otpRow.id]);
    await tx.query(
      `UPDATE users SET password_hash = $1, failed_login_attempts = 0, locked_until = NULL, updated_at = NOW()
       WHERE LOWER(email) = $2 AND role = 'customer'`,
      [nextHash, cleanEmail]
    );
  });

  res.json({ ok: true, message: 'Password reset successful. Please sign in.' });
});

// Google OAuth 2.0
router.get('/oauth/google/url', async (req, res) => {
  const cfgRes = await db.query<{ value: Record<string, unknown> }>(
    `SELECT value FROM site_settings WHERE key = 'auth_security_config' LIMIT 1`
  );
  const cfg = cfgRes.rows[0]?.value || {};
  if (!cfg.google_oauth_enabled || !cfg.google_client_id) {
    return res.status(400).json({ error: 'Google Login is not enabled or configured in Admin Settings' });
  }
  const origin = String(req.headers.origin || config.appUrl).replace(/\/$/, '');
  const redirectUri = `${origin}/login`;
  const params = new URLSearchParams({
    client_id: String(cfg.google_client_id),
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'online',
    prompt: 'select_account',
  });
  res.json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`, redirectUri });
});

router.post('/oauth/google', async (req, res) => {
  const { code, redirectUri } = req.body as { code?: string; redirectUri?: string };
  if (!code) return res.status(400).json({ error: 'Google authorization code required' });

  const [cfgRes, secRes] = await Promise.all([
    db.query<{ value: Record<string, unknown> }>(`SELECT value FROM site_settings WHERE key = 'auth_security_config' LIMIT 1`),
    db.query<{ value: Record<string, unknown> }>(`SELECT value FROM site_settings WHERE key = 'oauth_secrets' LIMIT 1`),
  ]);
  const cfg = cfgRes.rows[0]?.value || {};
  const encSecret = secRes.rows[0]?.value?.encrypted;
  const secrets = typeof encSecret === 'string' ? JSON.parse(decryptSecret(encSecret) || '{}') : {};

  if (!cfg.google_oauth_enabled || !cfg.google_client_id || !secrets.google_client_secret) {
    return res.status(400).json({ error: 'Google OAuth credentials are incomplete in Admin Settings' });
  }

  const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: String(cfg.google_client_id),
      client_secret: String(secrets.google_client_secret),
      redirect_uri: redirectUri || `${config.appUrl}/login`,
      grant_type: 'authorization_code',
    }),
  });
  const tokenJson = (await tokenResp.json()) as { access_token?: string; error_description?: string };
  if (!tokenResp.ok || !tokenJson.access_token) {
    return res.status(400).json({ error: tokenJson.error_description || 'Google token exchange failed' });
  }

  const profileResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  const profile = (await profileResp.json()) as { sub: string; email: string; name: string; picture?: string };
  if (!profile.email) return res.status(400).json({ error: 'Google account has no email' });

  const cleanEmail = profile.email.toLowerCase().trim();
  const blocked = await isBlockedIdentity({ ip: getClientIp(req), email: cleanEmail });
  if (blocked) return res.status(403).json({ error: blocked });

  const existing = await db.query<{ id: string; name: string; coins_balance: number; is_banned: boolean; role: string }>(
    `SELECT id, name, coins_balance, is_banned, role FROM users WHERE LOWER(email) = $1 LIMIT 1`,
    [cleanEmail]
  );

  let userId = '';
  let userName = profile.name || cleanEmail.split('@')[0];
  let coins = 0;

  if (existing.rows.length > 0) {
    if (existing.rows[0].role !== 'customer') {
      return res.status(403).json({ error: 'Admin accounts cannot log in via customer Google OAuth' });
    }
    if (existing.rows[0].is_banned) {
      return res.status(403).json({ error: 'Account suspended' });
    }
    userId = existing.rows[0].id;
    userName = existing.rows[0].name;
    coins = existing.rows[0].coins_balance;
  } else {
    userId = crypto.randomUUID();
    await db.query(
      `INSERT INTO users (id, name, email, avatar_url, role, is_verified, oauth_provider, oauth_id)
       VALUES ($1, $2, $3, $4, 'customer', true, 'google', $5)`,
      [userId, userName, cleanEmail, profile.picture || null, profile.sub]
    );
  }

  const token = signCustomerToken({ sub: userId, role: 'customer', email: cleanEmail, name: userName });
  setCustomerCookie(res, token);
  res.json({
    token,
    user: { id: userId, name: userName, email: cleanEmail, avatar_url: profile.picture || null, coins_balance: coins },
  });
});

router.post('/logout', (_req, res) => {
  res.clearCookie('store_token', { path: '/' });
  res.json({ ok: true });
});

router.get('/me', requireCustomerAuth, async (req, res) => {
  const userRes = await db.query<{
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    avatar_url: string | null;
    coins_balance: number;
  }>(
    `SELECT id, name, email, phone, avatar_url, coins_balance FROM users WHERE id = $1 LIMIT 1`,
    [req.customer!.sub]
  );
  if (userRes.rows.length === 0) return res.status(404).json({ error: 'User not found' });
  res.json({ user: userRes.rows[0] });
});

export default router;
