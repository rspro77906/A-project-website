import crypto from 'crypto';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config.ts';
import {
  decryptSecret,
  generateNumericOtp,
  hashOtp,
  signAdminToken,
  verifyPassword,
  verifyTotpCode,
} from '../crypto.ts';
import { db } from '../db/manager.ts';
import { renderAndSendTemplate, sendEmailWithRotation } from '../email/manager.ts';
import { getClientIp, logAudit, rateLimit, requireAdminAuth } from '../security/middleware.ts';

const router = Router();

function setAdminCookie(res: import('express').Response, token: string) {
  res.cookie('admin_token', token, {
    httpOnly: true,
    secure: config.isProd || config.appUrl.startsWith('https://'),
    sameSite: config.appUrl.startsWith('https://') ? 'none' : 'lax',
    partitioned: config.appUrl.startsWith('https://'),
    maxAge: 12 * 60 * 60 * 1000,
    path: '/',
  });
}

router.post('/login', rateLimit(5, 60_000, 'admin_login'), async (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email || !password) {
    return res.status(400).json({ error: 'Admin email and password are required' });
  }
  const cleanEmail = email.toLowerCase().trim();
  const ip = getClientIp(req);

  const userRes = await db.query<{
    id: string;
    name: string;
    email: string;
    password_hash: string | null;
    role: 'admin' | 'sub_admin';
    admin_role_id: string | null;
    two_fa_enabled: boolean;
    two_fa_secret_encrypted: string | null;
    is_banned: boolean;
    failed_login_attempts: number;
    locked_until: string | null;
    permissions: string[] | null;
  }>(
    `SELECT u.id, u.name, u.email, u.password_hash, u.role, u.admin_role_id, u.two_fa_enabled,
            u.two_fa_secret_encrypted, u.is_banned, u.failed_login_attempts, u.locked_until, r.permissions
     FROM users u
     LEFT JOIN admin_roles r ON u.admin_role_id = r.id
     WHERE LOWER(u.email) = $1 AND u.role IN ('admin', 'sub_admin')
     LIMIT 1`,
    [cleanEmail]
  );

  if (userRes.rows.length === 0) {
    return res.status(401).json({ error: 'Invalid admin credentials' });
  }

  const admin = userRes.rows[0];
  if (admin.is_banned) {
    return res.status(403).json({ error: 'Admin account disabled' });
  }
  if (admin.locked_until && new Date(admin.locked_until).getTime() > Date.now()) {
    return res.status(423).json({ error: 'Admin account locked for 15 minutes due to failed attempts' });
  }

  const ok = admin.password_hash ? await verifyPassword(password, admin.password_hash) : false;
  if (!ok) {
    const attempts = (admin.failed_login_attempts || 0) + 1;
    if (attempts >= 5) {
      await db.query(
        `UPDATE users SET failed_login_attempts = $1, locked_until = NOW() + INTERVAL '15 minutes' WHERE id = $2`,
        [attempts, admin.id]
      );
      await sendEmailWithRotation(
        admin.email,
        'Security Alert: 5 Failed Admin Login Attempts',
        `<p>Your Admin account (${admin.email}) was locked for 15 minutes after 5 failed login attempts from IP <strong>${ip}</strong>.</p>`
      ).catch(() => {});
      await logAudit(admin.id, 'ADMIN_LOCKED_OUT', 'user', admin.id, { ip }, ip);
    } else {
      await db.query(`UPDATE users SET failed_login_attempts = $1 WHERE id = $2`, [attempts, admin.id]);
    }
    return res.status(401).json({ error: 'Invalid admin credentials' });
  }

  await db.query(`UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = $1`, [admin.id]);

  // Check if 2FA is enabled or forced by system settings
  const secRes = await db.query<{ value: Record<string, unknown> }>(
    `SELECT value FROM site_settings WHERE key = 'auth_security_config' LIMIT 1`
  );
  const force2fa = secRes.rows[0]?.value?.force_admin_2fa !== false;
  const hasTotp = Boolean(admin.two_fa_enabled && admin.two_fa_secret_encrypted);

  if (hasTotp) {
    const tempToken = jwt.sign(
      { sub: admin.id, role: admin.role, two_fa_verified: false, method: 'totp' },
      config.adminJwtSecret,
      { expiresIn: '5m' }
    );
    return res.json({ requires2fa: true, method: 'totp', tempToken });
  }

  if (force2fa || admin.two_fa_enabled) {
    // Try sending Email 2FA OTP if an Email Provider is configured
    const providerRes = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM email_providers WHERE is_active = true`
    );
    if (Number(providerRes.rows[0]?.cnt || 0) > 0) {
      const code = generateNumericOtp(6);
      await db.query(
        `INSERT INTO otp_codes (id, email, code_hash, purpose, expires_at)
         VALUES ($1, $2, $3, 'admin_2fa', NOW() + INTERVAL '10 minutes')`,
        [crypto.randomUUID(), cleanEmail, hashOtp(code, cleanEmail)]
      );
      const sent = await renderAndSendTemplate('admin_2fa', cleanEmail, {
        user_name: admin.name,
        otp_code: code,
        expire_minutes: '10',
      });
      if (sent.ok) {
        const tempToken = jwt.sign(
          { sub: admin.id, role: admin.role, two_fa_verified: false, method: 'email' },
          config.adminJwtSecret,
          { expiresIn: '10m' }
        );
        return res.json({ requires2fa: true, method: 'email', tempToken });
      }
    }
  }

  // If 2FA wasn't enabled on this specific account and no email provider exists
  const token = signAdminToken({
    sub: admin.id,
    role: admin.role,
    two_fa_verified: true,
    admin_role_id: admin.admin_role_id,
    email: admin.email,
  });
  setAdminCookie(res, token);
  await logAudit(admin.id, 'ADMIN_LOGIN', 'user', admin.id, { method: 'password' }, ip);

  res.json({
    requires2fa: false,
    token,
    admin: {
      id: admin.id,
      name: admin.name,
      email: admin.email,
      role: admin.role,
      permissions: admin.role === 'admin' ? ['*'] : admin.permissions || [],
    },
  });
});

router.post('/verify-2fa', rateLimit(5, 60_000, 'admin_2fa'), async (req, res) => {
  const { tempToken, code } = req.body as { tempToken?: string; code?: string };
  if (!tempToken || !code) {
    return res.status(400).json({ error: 'Verification token and 6-digit code are required' });
  }

  let decoded: { sub: string; method: 'totp' | 'email'; two_fa_verified: boolean };
  try {
    decoded = jwt.verify(tempToken, config.adminJwtSecret) as typeof decoded;
  } catch {
    return res.status(401).json({ error: '2FA session expired. Please log in again.' });
  }

  const userRes = await db.query<{
    id: string;
    name: string;
    email: string;
    role: 'admin' | 'sub_admin';
    admin_role_id: string | null;
    two_fa_secret_encrypted: string | null;
    permissions: string[] | null;
  }>(
    `SELECT u.id, u.name, u.email, u.role, u.admin_role_id, u.two_fa_secret_encrypted, r.permissions
     FROM users u LEFT JOIN admin_roles r ON u.admin_role_id = r.id
     WHERE u.id = $1 LIMIT 1`,
    [decoded.sub]
  );
  if (userRes.rows.length === 0) return res.status(404).json({ error: 'Admin not found' });
  const admin = userRes.rows[0];

  if (decoded.method === 'totp') {
    const secret = admin.two_fa_secret_encrypted ? decryptSecret(admin.two_fa_secret_encrypted) : '';
    if (!secret || !verifyTotpCode(secret, code.trim())) {
      return res.status(401).json({ error: 'Invalid authenticator code' });
    }
  } else {
    const cleanEmail = admin.email.toLowerCase().trim();
    const otpRes = await db.query<{ id: string; code_hash: string; attempts: number }>(
      `SELECT id, code_hash, attempts FROM otp_codes
       WHERE email = $1 AND purpose = 'admin_2fa' AND used_at IS NULL AND expires_at > NOW()
       ORDER BY created_at DESC LIMIT 1`,
      [cleanEmail]
    );
    if (otpRes.rows.length === 0) return res.status(400).json({ error: '2FA email code expired' });
    const otpRow = otpRes.rows[0];
    if (otpRow.attempts >= 5) return res.status(429).json({ error: 'Too many failed 2FA attempts' });
    if (hashOtp(code.trim(), cleanEmail) !== otpRow.code_hash) {
      await db.query(`UPDATE otp_codes SET attempts = attempts + 1 WHERE id = $1`, [otpRow.id]);
      return res.status(401).json({ error: 'Invalid 2FA email code' });
    }
    await db.query(`UPDATE otp_codes SET used_at = NOW() WHERE id = $1`, [otpRow.id]);
  }

  const token = signAdminToken({
    sub: admin.id,
    role: admin.role,
    two_fa_verified: true,
    admin_role_id: admin.admin_role_id,
    email: admin.email,
  });
  setAdminCookie(res, token);
  await logAudit(admin.id, 'ADMIN_LOGIN_2FA', 'user', admin.id, { method: decoded.method }, getClientIp(req));

  res.json({
    token,
    admin: {
      id: admin.id,
      name: admin.name,
      email: admin.email,
      role: admin.role,
      permissions: admin.role === 'admin' ? ['*'] : admin.permissions || [],
    },
  });
});

router.post('/logout', (_req, res) => {
  res.clearCookie('admin_token', { path: '/' });
  res.json({ ok: true });
});

router.get('/me', requireAdminAuth, async (req, res) => {
  const userRes = await db.query<{
    id: string;
    name: string;
    email: string;
    role: string;
    two_fa_enabled: boolean;
  }>(`SELECT id, name, email, role, two_fa_enabled FROM users WHERE id = $1 LIMIT 1`, [req.admin!.sub]);
  if (userRes.rows.length === 0) return res.status(404).json({ error: 'Admin not found' });
  res.json({
    admin: {
      ...userRes.rows[0],
      permissions: req.admin!.permissions,
      isSuperAdmin: req.admin!.isSuperAdmin,
    },
  });
});

export default router;
