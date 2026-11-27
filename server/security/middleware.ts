import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { verifyAdminToken, verifyCustomerToken, type AdminJwtPayload, type CustomerJwtPayload } from '../crypto.ts';
import { db } from '../db/manager.ts';

declare global {
  namespace Express {
    interface Request {
      customer?: CustomerJwtPayload;
      admin?: AdminJwtPayload & { permissions: string[]; isSuperAdmin: boolean };
    }
  }
}

// Sliding-window in-memory rate limiter
const rateBuckets = new Map<string, number[]>();

export function rateLimit(maxRequests = 100, windowMs = 60_000, keyPrefix = 'gen') {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = getClientIp(req);
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const arr = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (arr.length >= maxRequests) {
      return res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
    }
    arr.push(now);
    rateBuckets.set(key, arr);
    next();
  };
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || '127.0.0.1';
}

export async function isBlockedIdentity(opts: { ip?: string; email?: string; phone?: string }): Promise<string | null> {
  const checks: { type: string; value: string }[] = [];
  if (opts.ip) checks.push({ type: 'ip', value: opts.ip });
  if (opts.email) checks.push({ type: 'email', value: opts.email.toLowerCase().trim() });
  if (opts.phone) checks.push({ type: 'phone', value: opts.phone.trim() });
  if (checks.length === 0) return null;

  for (const c of checks) {
    const res = await db.query<{ reason: string | null }>(
      `SELECT reason FROM security_blocks
       WHERE type = $1 AND value = $2 AND (expires_at IS NULL OR expires_at > NOW())
       LIMIT 1`,
      [c.type, c.value]
    );
    if (res.rows.length > 0) {
      return res.rows[0].reason || `Blocked ${c.type}`;
    }
  }
  return null;
}

export function verifyCsrfOrigin(req: Request, res: Response, next: NextFunction) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  // External payment gateway callbacks (e.g. SSLCommerz browser POST/IPN) verify via gateway validation API
  if (req.path.startsWith('/api/v1/payments/webhook/')) return next();
  // Skip Origin check when explicit Bearer header is used (non-cookie API usage)
  if (req.headers.authorization?.startsWith('Bearer ')) return next();
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        return res.status(403).json({ error: 'Invalid request origin' });
      }
    } catch {
      return res.status(403).json({ error: 'Invalid origin header' });
    }
  }
  next();
}

function extractToken(req: Request, cookieName: string): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieVal = req.cookies?.[cookieName];
  return typeof cookieVal === 'string' && cookieVal.length > 0 ? cookieVal : null;
}

export async function optionalCustomerAuth(req: Request, _res: Response, next: NextFunction) {
  const token = extractToken(req, 'store_token');
  if (token) {
    const payload = verifyCustomerToken(token);
    if (payload) req.customer = payload;
  }
  next();
}

export async function requireCustomerAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractToken(req, 'store_token');
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const payload = verifyCustomerToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'Invalid or expired customer session' });
  }
  const userRes = await db.query<{ is_banned: boolean; ban_reason: string | null }>(
    `SELECT is_banned, ban_reason FROM users WHERE id = $1 LIMIT 1`,
    [payload.sub]
  );
  if (userRes.rows.length === 0) {
    return res.status(401).json({ error: 'Account not found' });
  }
  if (userRes.rows[0].is_banned) {
    return res.status(403).json({ error: userRes.rows[0].ban_reason || 'Your account has been suspended' });
  }
  req.customer = payload;
  next();
}

export async function requireAdminAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractToken(req, 'admin_token');
  if (!token) {
    return res.status(401).json({ error: 'Admin authentication required' });
  }
  const payload = verifyAdminToken(token);
  if (!payload || !payload.two_fa_verified) {
    return res.status(401).json({ error: 'Admin 2FA-verified session required' });
  }

  const userRes = await db.query<{
    id: string;
    role: string;
    is_banned: boolean;
    admin_role_id: string | null;
    permissions: string[] | null;
  }>(
    `SELECT u.id, u.role, u.is_banned, u.admin_role_id, r.permissions
     FROM users u
     LEFT JOIN admin_roles r ON u.admin_role_id = r.id
     WHERE u.id = $1 AND u.role IN ('admin', 'sub_admin')
     LIMIT 1`,
    [payload.sub]
  );

  if (userRes.rows.length === 0 || userRes.rows[0].is_banned) {
    return res.status(403).json({ error: 'Admin access denied' });
  }

  const row = userRes.rows[0];
  const isSuperAdmin = row.role === 'admin';
  const permissions = isSuperAdmin ? ['*'] : Array.isArray(row.permissions) ? row.permissions : [];

  req.admin = {
    ...payload,
    isSuperAdmin,
    permissions,
  };
  next();
}

export function requirePermission(permission: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.admin) return res.status(401).json({ error: 'Admin authentication required' });
    if (req.admin.isSuperAdmin || req.admin.permissions.includes('*') || req.admin.permissions.includes(permission)) {
      return next();
    }
    return res.status(403).json({ error: `Missing permission: ${permission}` });
  };
}

export async function verifyTurnstileToken(token: string | undefined, ip: string): Promise<boolean> {
  const cfgRes = await db.query<{ value: Record<string, unknown> }>(
    `SELECT value FROM site_settings WHERE key = 'auth_security_config' LIMIT 1`
  );
  const cfg = cfgRes.rows[0]?.value || {};
  if (!cfg.turnstile_enabled) return true;
  const secretKey = typeof cfg.turnstile_secret_key === 'string' ? cfg.turnstile_secret_key : '';
  if (!secretKey) return true;
  if (!token) return false;

  try {
    const body = new URLSearchParams({
      secret: secretKey,
      response: token,
      remoteip: ip,
    });
    const resp = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body,
    });
    const data = (await resp.json()) as { success?: boolean };
    return Boolean(data.success);
  } catch {
    return false;
  }
}

export async function logAudit(
  actorId: string | null,
  action: string,
  entityType: string,
  entityId: string | null,
  metadata: Record<string, unknown>,
  ipAddress: string
): Promise<void> {
  try {
    await db.query(
      `INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id, metadata, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
      [crypto.randomUUID(), actorId, action, entityType, entityId, JSON.stringify(metadata), ipAddress]
    );
  } catch {
    // Audit logging should not crash primary flow
  }
}
