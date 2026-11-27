import crypto from 'crypto';
import { Router } from 'express';
import multer from 'multer';
import { appCache } from '../cache.ts';
import { decryptSecret, encryptSecret, hashPassword } from '../crypto.ts';
import { db } from '../db/manager.ts';
import { sendTestEmailProvider } from '../email/manager.ts';
import { getClientIp, logAudit, requireAdminAuth, requirePermission } from '../security/middleware.ts';
import { mirrorSyncMissingBackups, testStorageProvider, type StorageProviderRow } from '../storage/manager.ts';

const router = Router();
router.use(requireAdminAuth);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

// 2.9 Multi-Storage Manager
router.get('/storage', requirePermission('infra.manage'), async (_req, res) => {
  const rows = await db.query(
    `SELECT id, label, provider_type, public_base_url, role, usage_limit_mb, used_mb, is_active, last_tested_at
     FROM storage_providers ORDER BY role ASC, label ASC`
  );
  res.json({ providers: rows.rows });
});

router.post('/storage', requirePermission('infra.manage'), async (req, res) => {
  const { label, provider_type, public_base_url, role, usage_limit_mb, credentials } = req.body as {
    label: string;
    provider_type: 'r2' | 'b2' | 's3' | 'cloudinary' | 'imagekit';
    public_base_url?: string;
    role: 'primary' | 'overflow' | 'backup_mirror';
    usage_limit_mb?: number | null;
    credentials: Record<string, string>;
  };
  if (!label || !provider_type) return res.status(400).json({ error: 'Label and provider type required' });
  const id = crypto.randomUUID();
  await db.query(
    `INSERT INTO storage_providers (id, label, provider_type, credentials_encrypted, public_base_url, role, usage_limit_mb, is_active)
     VALUES ($1,$2,$3,$4,$5,$6,$7,true)`,
    [id, label, provider_type, encryptSecret(JSON.stringify(credentials || {})), public_base_url || '', role || 'overflow', usage_limit_mb ?? null]
  );
  await logAudit(req.admin!.sub, 'STORAGE_ADDED', 'storage_provider', id, { label, provider_type, role }, getClientIp(req));
  res.status(201).json({ id });
});

router.post('/storage/:id/test', requirePermission('infra.manage'), async (req, res) => {
  const r = await db.query<StorageProviderRow>(`SELECT * FROM storage_providers WHERE id = $1 LIMIT 1`, [req.params.id]);
  if (r.rows.length === 0) return res.status(404).json({ error: 'Storage provider not found' });
  const result = await testStorageProvider(r.rows[0]);
  res.json(result);
});

router.post('/storage/mirror-sync', requirePermission('infra.manage'), async (_req, res) => {
  try {
    const result = await mirrorSyncMissingBackups();
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.delete('/storage/:id', requirePermission('infra.manage'), async (req, res) => {
  await db.query(`DELETE FROM storage_providers WHERE id = $1`, [req.params.id]);
  res.json({ ok: true });
});

// 2.9 Multi-Database Nodes & Backup/Restore
router.get('/databases', requirePermission('infra.manage'), async (_req, res) => {
  const [nodes, outbox] = await Promise.all([
    db.query(`SELECT id, label, role, health_status, last_heartbeat_at, lag_ms, is_active FROM db_nodes ORDER BY role ASC`),
    db.query<{ pending: string }>(`SELECT COUNT(*)::text AS pending FROM outbox_replication_queue WHERE status = 'pending'`),
  ]);
  res.json({
    activePrimary: db.getStatus(),
    nodes: nodes.rows,
    pendingReplication: Number(outbox.rows[0]?.pending || 0),
  });
});

router.post('/databases', requirePermission('infra.manage'), async (req, res) => {
  const { label, connectionUrl, role } = req.body as { label?: string; connectionUrl?: string; role?: 'primary' | 'mirror' };
  if (!label || !connectionUrl) return res.status(400).json({ error: 'Label and PostgreSQL URL required' });
  const test = await db.testConnectionUrl(connectionUrl);
  if (!test.ok) return res.status(400).json({ error: `Connection test failed: ${test.error}` });

  const id = crypto.randomUUID();
  await db.query(
    `INSERT INTO db_nodes (id, label, connection_url_encrypted, role, health_status, last_heartbeat_at, lag_ms, is_active)
     VALUES ($1,$2,$3,$4,'healthy',NOW(),$5,true)`,
    [id, label, encryptSecret(connectionUrl), role || 'mirror', test.latencyMs ?? 0]
  );
  res.status(201).json({ id, test });
});

router.post('/databases/:id/sync-promote', requirePermission('infra.manage'), async (req, res) => {
  const nodeRes = await db.query<{ id: string; connection_url_encrypted: string }>(
    `SELECT id, connection_url_encrypted FROM db_nodes WHERE id = $1 LIMIT 1`,
    [req.params.id]
  );
  if (nodeRes.rows.length === 0) return res.status(404).json({ error: 'Database node not found' });
  const { decryptSecret } = await import('../crypto.ts');
  const url = decryptSecret(nodeRes.rows[0].connection_url_encrypted);
  try {
    const gzip = await db.exportBackupGzip({ range: 'all' });
    await db.connectExternalPg(url);
    const { runMigrations } = await import('../db/schema.ts');
    await runMigrations();
    await db.restoreBackupGzip(gzip);
    await db.query(`UPDATE db_nodes SET role = 'mirror' WHERE role = 'primary'`);
    await db.query(`UPDATE db_nodes SET role = 'primary' WHERE id = $1`, [req.params.id]);
    res.json({ ok: true, message: 'Synced all data and promoted node to Primary.' });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.delete('/databases/:id', requirePermission('infra.manage'), async (req, res) => {
  await db.query(`DELETE FROM db_nodes WHERE id = $1`, [req.params.id]);
  res.json({ ok: true });
});

// Date-Range Export & 1-Click Restore
router.get('/backup/export', requirePermission('infra.manage'), async (req, res) => {
  const range = (String(req.query.range || 'all') as 'all' | '7d' | '30d' | 'custom');
  const from = typeof req.query.from === 'string' ? req.query.from : undefined;
  const to = typeof req.query.to === 'string' ? req.query.to : undefined;
  const tables = typeof req.query.tables === 'string' && req.query.tables ? req.query.tables.split(',') : undefined;

  const gz = await db.exportBackupGzip({ range, from, to, tables });
  res.setHeader('Content-Type', 'application/gzip');
  res.setHeader('Content-Disposition', `attachment; filename="store-backup-${range}-${Date.now()}.json.gz"`);
  res.send(gz);
});

router.post('/backup/restore', requirePermission('infra.manage'), upload.single('archive'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Backup file (.json.gz or .json) required' });
  try {
    const result = await db.restoreBackupGzip(req.file.buffer);
    appCache.clear();
    await logAudit(req.admin!.sub, 'BACKUP_RESTORED', 'system', 'backup', result, getClientIp(req));
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// 2.10 Delivery Zones
router.get('/delivery-zones', async (_req, res) => {
  const rows = await db.query(`SELECT * FROM delivery_zones ORDER BY division ASC, district ASC, area ASC`);
  res.json({ zones: rows.rows });
});

router.post('/delivery-zones', requirePermission('settings.manage'), async (req, res) => {
  const { division, district, area, base_fee, per_kg_fee, cod_available, estimated_days } = req.body as Record<string, unknown>;
  if (!division || !district || !area) return res.status(400).json({ error: 'Division, district, area required' });
  const id = crypto.randomUUID();
  await db.query(
    `INSERT INTO delivery_zones (id, division, district, area, base_fee, per_kg_fee, cod_available, estimated_days)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [id, division, district, area, Number(base_fee || 60), Number(per_kg_fee || 20), cod_available !== false, estimated_days || '2-3 Days']
  );
  res.status(201).json({ id });
});

router.delete('/delivery-zones/:id', requirePermission('settings.manage'), async (req, res) => {
  await db.query(`DELETE FROM delivery_zones WHERE id = $1`, [req.params.id]);
  res.json({ ok: true });
});

// Payment, Courier, Auth/Turnstile Settings (Public config + safe secret-presence map)
router.get('/settings/all', requirePermission('settings.manage'), async (_req, res) => {
  const rows = await db.query<{ key: string; value: Record<string, unknown> }>(
    `SELECT key, value FROM site_settings WHERE key IN (
      'payment_config', 'courier_config', 'auth_security_config', 'delivery_config',
      'payment_secrets', 'courier_secrets', 'oauth_secrets'
    )`
  );
  const out: Record<string, unknown> = {};
  const configuredSecrets: Record<string, Record<string, boolean>> = {};
  for (const r of rows.rows) {
    if (r.key.endsWith('_secrets')) {
      const enc = r.value?.encrypted;
      const flags: Record<string, boolean> = {};
      if (typeof enc === 'string' && enc) {
        try {
          const parsed = JSON.parse(decryptSecret(enc) || '{}') as Record<string, unknown>;
          for (const [k, v] of Object.entries(parsed)) {
            flags[k] = typeof v === 'boolean' ? v : Boolean(typeof v === 'string' && v.trim());
          }
        } catch {
          // ignore malformed ciphertext
        }
      }
      configuredSecrets[r.key] = flags;
    } else {
      out[r.key] = r.value;
    }
  }
  out.configured_secrets = configuredSecrets;
  res.json(out);
});

router.patch('/settings/:group', requirePermission('settings.manage'), async (req, res) => {
  const group = req.params.group;
  if (!['payment_config', 'courier_config', 'auth_security_config', 'delivery_config'].includes(group)) {
    return res.status(400).json({ error: 'Invalid settings group' });
  }
  const { config: pubConfig, secrets } = req.body as { config: Record<string, unknown>; secrets?: Record<string, unknown> };
  if (pubConfig) {
    await db.query(
      `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [group, JSON.stringify(pubConfig)]
    );
  }
  if (secrets && Object.keys(secrets).length > 0) {
    const secretKey =
      group === 'payment_config' ? 'payment_secrets' : group === 'courier_config' ? 'courier_secrets' : 'oauth_secrets';
    let merged: Record<string, unknown> = {};
    const existingRes = await db.query<{ value: Record<string, unknown> }>(
      `SELECT value FROM site_settings WHERE key = $1 LIMIT 1`,
      [secretKey]
    );
    const existingEnc = existingRes.rows[0]?.value?.encrypted;
    if (typeof existingEnc === 'string' && existingEnc) {
      try {
        merged = JSON.parse(decryptSecret(existingEnc) || '{}') as Record<string, unknown>;
      } catch {
        merged = {};
      }
    }
    let changed = false;
    for (const [k, v] of Object.entries(secrets)) {
      if (typeof v === 'boolean') {
        merged[k] = v;
        changed = true;
      } else if (typeof v === 'string' && v.trim() !== '') {
        merged[k] = v.trim();
        changed = true;
      }
    }
    if (changed) {
      await db.query(
        `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [secretKey, JSON.stringify({ encrypted: encryptSecret(JSON.stringify(merged)) })]
      );
    }
  }
  appCache.invalidatePrefix('bootstrap');
  await logAudit(req.admin!.sub, 'SETTINGS_UPDATED', 'site_settings', group, {}, getClientIp(req));
  res.json({ ok: true });
});

// Multi-Email Providers & Templates
router.get('/email-providers', requirePermission('settings.manage'), async (_req, res) => {
  const [providers, templates] = await Promise.all([
    db.query(
      `SELECT id, label, provider_type, sender_name, sender_email, daily_limit, sent_today, priority, is_active
       FROM email_providers ORDER BY priority ASC`
    ),
    db.query(`SELECT * FROM email_templates ORDER BY key ASC`),
  ]);
  res.json({ providers: providers.rows, templates: templates.rows });
});

router.post('/email-providers', requirePermission('settings.manage'), async (req, res) => {
  const { label, provider_type, sender_name, sender_email, daily_limit, priority, credentials } = req.body as {
    label: string;
    provider_type: 'brevo' | 'gmail_smtp' | 'resend' | 'custom_smtp';
    sender_name: string;
    sender_email: string;
    daily_limit?: number;
    priority?: number;
    credentials: Record<string, unknown>;
  };
  if (!label || !sender_email) return res.status(400).json({ error: 'Label and sender email required' });
  const id = crypto.randomUUID();
  await db.query(
    `INSERT INTO email_providers (id, label, provider_type, credentials_encrypted, sender_name, sender_email, daily_limit, priority, is_active)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true)`,
    [id, label, provider_type, encryptSecret(JSON.stringify(credentials || {})), sender_name, sender_email, Number(daily_limit || 300), Number(priority || 1)]
  );
  res.status(201).json({ id });
});

router.post('/email-providers/:id/test', requirePermission('settings.manage'), async (req, res) => {
  const { to } = req.body as { to?: string };
  if (!to) return res.status(400).json({ error: 'Recipient test email required' });
  const result = await sendTestEmailProvider(req.params.id, to);
  res.json(result);
});

router.delete('/email-providers/:id', requirePermission('settings.manage'), async (req, res) => {
  await db.query(`DELETE FROM email_providers WHERE id = $1`, [req.params.id]);
  res.json({ ok: true });
});

router.patch('/email-templates/:key', requirePermission('settings.manage'), async (req, res) => {
  const { subject, body_html } = req.body as { subject: string; body_html: string };
  await db.query(
    `INSERT INTO email_templates (key, subject, body_html, updated_at) VALUES ($1,$2,$3,NOW())
     ON CONFLICT (key) DO UPDATE SET subject = EXCLUDED.subject, body_html = EXCLUDED.body_html, updated_at = NOW()`,
    [req.params.key, subject, body_html]
  );
  res.json({ ok: true });
});

// Team RBAC & Audit Logs
router.get('/team', requirePermission('team.manage'), async (_req, res) => {
  const [roles, staff] = await Promise.all([
    db.query(`SELECT * FROM admin_roles ORDER BY name ASC`),
    db.query(
      `SELECT u.id, u.name, u.email, u.phone, u.role, u.admin_role_id, u.two_fa_enabled, u.is_banned, r.name AS role_name
       FROM users u LEFT JOIN admin_roles r ON r.id = u.admin_role_id
       WHERE u.role IN ('admin', 'sub_admin') ORDER BY u.role ASC, u.created_at ASC`
    ),
  ]);
  res.json({ roles: roles.rows, staff: staff.rows });
});

router.post('/team/roles', requirePermission('team.manage'), async (req, res) => {
  const { name, permissions } = req.body as { name: string; permissions: string[] };
  if (!name) return res.status(400).json({ error: 'Role name required' });
  const id = crypto.randomUUID();
  await db.query(`INSERT INTO admin_roles (id, name, permissions) VALUES ($1,$2,$3::jsonb)`, [
    id,
    name.trim(),
    JSON.stringify(permissions || []),
  ]);
  res.status(201).json({ id });
});

router.delete('/team/roles/:id', requirePermission('team.manage'), async (req, res) => {
  await db.query(`DELETE FROM admin_roles WHERE id = $1`, [req.params.id]);
  res.json({ ok: true });
});

router.post('/team/users', requirePermission('team.manage'), async (req, res) => {
  const { name, email, phone, password, admin_role_id } = req.body as {
    name: string;
    email: string;
    phone?: string;
    password: string;
    admin_role_id: string;
  };
  if (!name || !email || !password || password.length < 8) {
    return res.status(400).json({ error: 'Name, email, and password (min 8 chars) required' });
  }
  const id = crypto.randomUUID();
  const pwHash = await hashPassword(password);
  await db.query(
    `INSERT INTO users (id, name, email, phone, password_hash, role, admin_role_id, is_verified)
     VALUES ($1,$2,$3,$4,$5,'sub_admin',$6,true)`,
    [id, name.trim(), email.toLowerCase().trim(), phone || null, pwHash, admin_role_id || null]
  );
  await logAudit(req.admin!.sub, 'STAFF_CREATED', 'user', id, { email, admin_role_id }, getClientIp(req));
  res.status(201).json({ id });
});

router.delete('/team/users/:id', requirePermission('team.manage'), async (req, res) => {
  await db.query(`DELETE FROM users WHERE id = $1 AND role = 'sub_admin'`, [req.params.id]);
  res.json({ ok: true });
});

router.get('/audit-logs', async (_req, res) => {
  const rows = await db.query(
    `SELECT l.*, u.name AS actor_name, u.email AS actor_email
     FROM audit_logs l LEFT JOIN users u ON u.id = l.actor_id
     ORDER BY l.created_at DESC LIMIT 150`
  );
  res.json({ logs: rows.rows });
});

export default router;
