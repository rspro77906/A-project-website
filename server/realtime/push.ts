import { createRequire } from 'module';
import { decryptSecret, encryptSecret } from '../crypto.ts';
import { db } from '../db/manager.ts';

const require = createRequire(import.meta.url);
const webpush = require('web-push') as typeof import('web-push');

interface StoredVapidKeys {
  publicKey: string;
  privateKeyEncrypted: string;
}

let cachedKeys: { publicKey: string; privateKey: string; subject: string } | null = null;

async function ensureVapidConfig(): Promise<{ publicKey: string; privateKey: string; subject: string }> {
  const identityRes = await db.query<{ value: { support_email?: string } }>(
    `SELECT value FROM site_settings WHERE key = 'store_identity' LIMIT 1`
  );
  const supportEmail = identityRes.rows[0]?.value?.support_email?.trim();
  const subject =
    supportEmail && supportEmail.includes('@') ? `mailto:${supportEmail}` : 'mailto:support@bazarbd.local';

  if (cachedKeys && cachedKeys.subject === subject) {
    return cachedKeys;
  }

  const existing = await db.query<{ value: StoredVapidKeys }>(
    `SELECT value FROM site_settings WHERE key = 'vapid_keys' LIMIT 1`
  );

  let publicKey = existing.rows[0]?.value?.publicKey || '';
  let privateKey = existing.rows[0]?.value?.privateKeyEncrypted
    ? decryptSecret(existing.rows[0].value.privateKeyEncrypted)
    : '';

  if (!publicKey || !privateKey) {
    const generated = webpush.generateVAPIDKeys();
    publicKey = generated.publicKey;
    privateKey = generated.privateKey;
    await db.query(
      `INSERT INTO site_settings (key, value, updated_at)
       VALUES ('vapid_keys', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [JSON.stringify({ publicKey, privateKeyEncrypted: encryptSecret(privateKey) })]
    );
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  cachedKeys = { publicKey, privateKey, subject };
  return cachedKeys;
}

export async function getVapidPublicKey(): Promise<string> {
  const cfg = await ensureVapidConfig();
  return cfg.publicKey;
}

export async function sendWebPushToUsers(
  userIds: string[],
  payload: { title: string; body: string; link?: string; icon?: string }
): Promise<{ sent: number; failed: number }> {
  if (!Array.isArray(userIds) || userIds.length === 0) {
    return { sent: 0, failed: 0 };
  }

  await ensureVapidConfig();

  const subsRes = await db.query<{ id: string; endpoint: string; keys_json: { p256dh?: string; auth?: string } }>(
    `SELECT id, endpoint, keys_json FROM push_subscriptions WHERE user_id = ANY($1::text[])`,
    [userIds]
  );

  if (subsRes.rows.length === 0) {
    return { sent: 0, failed: 0 };
  }

  const message = JSON.stringify({
    title: payload.title,
    body: payload.body,
    link: payload.link || '/',
    icon: payload.icon || '/pwa-192x192.png',
  });

  let sent = 0;
  let failed = 0;

  await Promise.all(
    subsRes.rows.map(async (sub) => {
      if (!sub.keys_json?.p256dh || !sub.keys_json?.auth) {
        failed++;
        return;
      }
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.keys_json.p256dh,
              auth: sub.keys_json.auth,
            },
          },
          message
        );
        sent++;
      } catch (err: unknown) {
        failed++;
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await db.query(`DELETE FROM push_subscriptions WHERE id = $1`, [sub.id]).catch(() => {});
        }
      }
    })
  );

  return { sent, failed };
}
