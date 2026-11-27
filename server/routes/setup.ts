import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { appCache } from '../cache.ts';
import {
  buildOtpAuthUri,
  encryptSecret,
  generateTotpSecret,
  hashPassword,
  verifyTotpCode,
} from '../crypto.ts';
import { db } from '../db/manager.ts';
import { runMigrations } from '../db/schema.ts';
import { getClientIp, logAudit } from '../security/middleware.ts';
import { testStorageProvider, type StorageProviderRow } from '../storage/manager.ts';

const router = Router();

async function isInitialized(): Promise<boolean> {
  try {
    const res = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM users WHERE role = 'admin'`
    );
    return Number(res.rows[0]?.cnt || 0) > 0;
  } catch {
    return false;
  }
}

router.get('/status', async (_req, res) => {
  const initialized = await isInitialized();
  res.json({
    initialized,
    db: db.getStatus(),
  });
});

router.post('/test-db', async (req, res) => {
  if (await isInitialized()) {
    return res.status(403).json({ error: 'Setup is already completed and locked' });
  }
  const { connectionUrl } = req.body as { connectionUrl?: string };
  if (!connectionUrl || !connectionUrl.startsWith('postgres')) {
    return res.status(400).json({ ok: false, error: 'Valid PostgreSQL connection URL required' });
  }
  const result = await db.testConnectionUrl(connectionUrl);
  res.json(result);
});

router.post('/generate-totp', async (req, res) => {
  if (await isInitialized()) {
    return res.status(403).json({ error: 'Setup is already completed and locked' });
  }
  const { email, siteName } = req.body as { email?: string; siteName?: string };
  const secret = generateTotpSecret();
  const otpAuthUri = buildOtpAuthUri(secret, email || 'admin@store.local', `${siteName || 'Store'} Admin`);
  res.json({ secret, otpAuthUri });
});

router.post('/test-storage', async (req, res) => {
  if (await isInitialized()) {
    return res.status(403).json({ error: 'Setup is already completed and locked' });
  }
  const body = req.body as {
    label?: string;
    provider_type: 'r2' | 'b2' | 's3' | 'cloudinary' | 'imagekit';
    public_base_url?: string;
    credentials: Record<string, string>;
  };
  const fakeRow: StorageProviderRow = {
    id: 'test',
    label: body.label || 'Test Provider',
    provider_type: body.provider_type,
    credentials_encrypted: encryptSecret(JSON.stringify(body.credentials || {})),
    public_base_url: body.public_base_url || '',
    role: 'primary',
    usage_limit_mb: null,
    used_mb: 0,
    is_active: true,
  };
  const result = await testStorageProvider(fakeRow);
  res.json(result);
});

const initSchema = z.object({
  databaseUrl: z.string().optional(),
  admin: z.object({
    name: z.string().min(2),
    email: z.string().email(),
    phone: z.string().min(6).optional(),
    password: z.string().min(8),
    enable2fa: z.boolean().default(true),
    totpSecret: z.string().optional(),
    totpCode: z.string().optional(),
  }),
  store: z.object({
    site_name: z.string().min(2),
    tagline: z.string().optional(),
    currency_symbol: z.string().default('৳'),
    default_language: z.enum(['en', 'bn']).default('en'),
    support_email: z.string().optional(),
    support_phone: z.string().optional(),
    logo_url: z.string().optional(),
  }),
  storage: z
    .object({
      label: z.string().min(1),
      provider_type: z.enum(['r2', 'b2', 's3', 'cloudinary', 'imagekit']),
      public_base_url: z.string().optional(),
      usage_limit_mb: z.number().nullable().optional(),
      credentials: z.record(z.string(), z.string()),
    })
    .optional(),
});

router.post('/initialize', async (req, res) => {
  if (await isInitialized()) {
    return res.status(403).json({ error: 'Setup is already completed and locked' });
  }

  const parsed = initSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setup payload' });
  }

  const data = parsed.data;

  if (data.admin.enable2fa) {
    if (!data.admin.totpSecret || !data.admin.totpCode) {
      return res.status(400).json({ error: 'Please generate and verify your 2FA Authenticator code to secure Super Admin' });
    }
    if (!verifyTotpCode(data.admin.totpSecret, data.admin.totpCode)) {
      return res.status(400).json({ error: 'Invalid 2FA verification code. Check your authenticator app clock.' });
    }
  }

  if (data.databaseUrl && data.databaseUrl.trim().startsWith('postgres')) {
    await db.connectExternalPg(data.databaseUrl.trim());
    await runMigrations();
  }

  const adminId = crypto.randomUUID();
  const passwordHash = await hashPassword(data.admin.password);
  const totpEncrypted = data.admin.enable2fa && data.admin.totpSecret ? encryptSecret(data.admin.totpSecret) : null;

  await db.withTransaction(async (tx) => {
    await tx.query(
      `INSERT INTO users (id, name, email, phone, password_hash, role, two_fa_enabled, two_fa_secret_encrypted, is_verified)
       VALUES ($1, $2, $3, $4, $5, 'admin', $6, $7, true)`,
      [
        adminId,
        data.admin.name.trim(),
        data.admin.email.toLowerCase().trim(),
        data.admin.phone?.trim() || null,
        passwordHash,
        data.admin.enable2fa,
        totpEncrypted,
      ]
    );

    const existingIdentityRes = await tx.query<{ value: Record<string, unknown> }>(
      `SELECT value FROM site_settings WHERE key = 'store_identity' LIMIT 1`
    );
    const prevIdentity = existingIdentityRes.rows[0]?.value || {};
    const nextIdentity = {
      ...prevIdentity,
      site_name: data.store.site_name.trim(),
      tagline: data.store.tagline?.trim() || prevIdentity.tagline || 'Trusted Online Marketplace',
      currency_symbol: data.store.currency_symbol || '৳',
      default_language: data.store.default_language || 'en',
      support_email: data.store.support_email?.trim() || data.admin.email.toLowerCase().trim(),
      support_phone: data.store.support_phone?.trim() || data.admin.phone?.trim() || '',
      logo_url: data.store.logo_url || prevIdentity.logo_url || '',
    };

    await tx.query(
      `INSERT INTO site_settings (key, value, updated_at) VALUES ('store_identity', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [JSON.stringify(nextIdentity)]
    );

    if (data.storage) {
      await tx.query(
        `INSERT INTO storage_providers (id, label, provider_type, credentials_encrypted, public_base_url, role, usage_limit_mb, is_active)
         VALUES ($1, $2, $3, $4, $5, 'primary', $6, true)`,
        [
          crypto.randomUUID(),
          data.storage.label,
          data.storage.provider_type,
          encryptSecret(JSON.stringify(data.storage.credentials)),
          data.storage.public_base_url || '',
          data.storage.usage_limit_mb ?? null,
        ]
      );
    }
  });

  appCache.clear();
  await logAudit(adminId, 'SETUP_INITIALIZED', 'system', adminId, { site_name: data.store.site_name }, getClientIp(req));

  res.json({ ok: true, message: 'Platform initialized and setup wizard permanently locked.' });
});

export default router;
