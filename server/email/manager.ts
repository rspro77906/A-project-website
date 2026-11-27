import nodemailer from 'nodemailer';
import { decryptSecret } from '../crypto.ts';
import { db } from '../db/manager.ts';

interface EmailProviderRow {
  id: string;
  label: string;
  provider_type: 'brevo' | 'gmail_smtp' | 'resend' | 'custom_smtp';
  credentials_encrypted: string;
  sender_name: string;
  sender_email: string;
  daily_limit: number;
  sent_today: number;
  last_reset_date: string;
  priority: number;
  is_active: boolean;
}

interface EmailCredentials {
  apiKey?: string;
  host?: string;
  port?: number;
  secure?: boolean;
  user?: string;
  pass?: string;
}

async function dispatchViaProvider(
  provider: EmailProviderRow,
  to: string,
  subject: string,
  html: string
): Promise<void> {
  const creds = JSON.parse(decryptSecret(provider.credentials_encrypted) || '{}') as EmailCredentials;
  const fromFormatted = `"${provider.sender_name}" <${provider.sender_email}>`;

  if (provider.provider_type === 'resend') {
    if (!creds.apiKey) throw new Error('Missing Resend API key');
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${creds.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromFormatted,
        to: [to],
        subject,
        html,
      }),
    });
    if (!resp.ok) {
      const errBody = await resp.text();
      throw new Error(`Resend error (${resp.status}): ${errBody}`);
    }
    return;
  }

  if (provider.provider_type === 'brevo' && creds.apiKey) {
    const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': creds.apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sender: { name: provider.sender_name, email: provider.sender_email },
        to: [{ email: to }],
        subject,
        htmlContent: html,
      }),
    });
    if (!resp.ok) {
      const errBody = await resp.text();
      throw new Error(`Brevo error (${resp.status}): ${errBody}`);
    }
    return;
  }

  // Gmail SMTP or Custom SMTP (or Brevo SMTP)
  const host =
    provider.provider_type === 'gmail_smtp'
      ? 'smtp.gmail.com'
      : creds.host || 'smtp-relay.brevo.com';
  const port = provider.provider_type === 'gmail_smtp' ? 465 : Number(creds.port || 587);
  const secure = provider.provider_type === 'gmail_smtp' ? true : Boolean(creds.secure ?? port === 465);

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: {
      user: creds.user || provider.sender_email,
      pass: creds.pass || creds.apiKey || '',
    },
  });

  await transporter.sendMail({
    from: fromFormatted,
    to,
    subject,
    html,
  });
}

export async function sendEmailWithRotation(
  to: string,
  subject: string,
  html: string
): Promise<{ ok: boolean; providerLabel?: string; error?: string }> {
  // Reset daily counter if date rolled over
  await db.query(
    `UPDATE email_providers SET sent_today = 0, last_reset_date = CURRENT_DATE WHERE last_reset_date < CURRENT_DATE`
  );

  const providersRes = await db.query<EmailProviderRow>(
    `SELECT * FROM email_providers
     WHERE is_active = true AND sent_today < daily_limit
     ORDER BY priority ASC, sent_today ASC`
  );

  if (providersRes.rows.length === 0) {
    return { ok: false, error: 'No active email provider configured or daily quota reached' };
  }

  let lastError = 'Email dispatch failed';
  for (const provider of providersRes.rows) {
    try {
      await dispatchViaProvider(provider, to, subject, html);
      await db.query(`UPDATE email_providers SET sent_today = sent_today + 1 WHERE id = $1`, [provider.id]);
      return { ok: true, providerLabel: provider.label };
    } catch (err) {
      lastError = (err as Error).message;
    }
  }
  return { ok: false, error: lastError };
}

export async function sendTestEmailProvider(providerId: string, to: string): Promise<{ ok: boolean; error?: string }> {
  const res = await db.query<EmailProviderRow>(`SELECT * FROM email_providers WHERE id = $1 LIMIT 1`, [providerId]);
  if (res.rows.length === 0) return { ok: false, error: 'Provider not found' };
  const p = res.rows[0];
  try {
    await dispatchViaProvider(
      p,
      to,
      `Test Email from ${p.sender_name}`,
      `<p>Your email provider <strong>${p.label}</strong> (${p.provider_type}) is working properly.</p>`
    );
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

export async function renderAndSendTemplate(
  templateKey: string,
  to: string,
  vars: Record<string, string>
): Promise<{ ok: boolean; error?: string }> {
  const [tplRes, identityRes] = await Promise.all([
    db.query<{ subject: string; body_html: string }>(`SELECT subject, body_html FROM email_templates WHERE key = $1 LIMIT 1`, [templateKey]),
    db.query<{ value: Record<string, unknown> }>(`SELECT value FROM site_settings WHERE key = 'store_identity' LIMIT 1`),
  ]);

  if (tplRes.rows.length === 0) {
    return { ok: false, error: `Template ${templateKey} not found` };
  }

  const identity = identityRes.rows[0]?.value || {};
  const mergedVars: Record<string, string> = {
    company_name: String(identity.site_name || 'My Store'),
    company_logo: String(identity.logo_url || ''),
    ...vars,
  };

  let subject = tplRes.rows[0].subject;
  let bodyHtml = tplRes.rows[0].body_html;

  for (const [k, v] of Object.entries(mergedVars)) {
    const token = new RegExp(`{{\\s*${k}\\s*}}`, 'g');
    subject = subject.replace(token, v);
    bodyHtml = bodyHtml.replace(token, v);
  }

  return sendEmailWithRotation(to, subject, bodyHtml);
}
