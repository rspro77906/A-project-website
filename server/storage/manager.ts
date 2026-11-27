import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { decryptSecret, isPublicHttpUrl, sanitizeSvg } from '../crypto.ts';
import { db } from '../db/manager.ts';

export interface StorageProviderRow {
  id: string;
  label: string;
  provider_type: 'r2' | 'b2' | 's3' | 'cloudinary' | 'imagekit';
  credentials_encrypted: string;
  public_base_url: string;
  role: 'primary' | 'overflow' | 'backup_mirror';
  usage_limit_mb: number | null;
  used_mb: number;
  is_active: boolean;
}

export interface StorageCredentials {
  // S3 / R2 / B2
  endpoint?: string;
  region?: string;
  bucket?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  // Cloudinary
  cloudName?: string;
  apiKey?: string;
  apiSecret?: string;
  // ImageKit
  publicKey?: string;
  privateKey?: string;
  urlEndpoint?: string;
}

// Validate image magic bytes (JPEG, PNG, WEBP, AVIF, GIF, SVG)
export function detectImageType(buf: Buffer): 'jpeg' | 'png' | 'webp' | 'avif' | 'gif' | 'svg' | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  // GIF: GIF87a / GIF89a
  const sig6 = buf.slice(0, 6).toString('ascii');
  if (sig6 === 'GIF87a' || sig6 === 'GIF89a') return 'gif';
  // WEBP: RIFF....WEBP
  if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') return 'webp';
  // AVIF / HEIF: ....ftypavif / ftypheic
  const box = buf.slice(4, 12).toString('ascii');
  if (box.includes('ftypavif') || box.includes('ftypavis') || box.includes('ftypheic') || box.includes('ftypmif1')) return 'avif';
  // SVG: XML/svg start
  const head = buf.slice(0, 300).toString('utf8').trim().toLowerCase();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return 'svg';
  return null;
}

export async function optimizeImageBuffer(
  rawBuffer: Buffer,
  options?: { maxWidth?: number; targetWidth?: number; targetHeight?: number; allowSvg?: boolean }
): Promise<{ buffer: Buffer; ext: string; mime: string }> {
  const detected = detectImageType(rawBuffer);

  if (detected === 'svg') {
    if (!options?.allowSvg) {
      throw new Error('SVG uploads are restricted to Admin Icon Manager');
    }
    const cleanSvg = sanitizeSvg(rawBuffer.toString('utf8'));
    return { buffer: Buffer.from(cleanSvg, 'utf8'), ext: 'svg', mime: 'image/svg+xml' };
  }

  if (!detected) {
    // Allow any format that sharp itself can safely decode (e.g. TIFF, BMP, odd JPEG headers)
    try {
      const meta = await sharp(rawBuffer).metadata();
      if (!meta.format) {
        throw new Error('Unsupported or invalid image file (allowed: JPEG, PNG, WEBP, AVIF, GIF)');
      }
    } catch {
      throw new Error('Unsupported or invalid image file (allowed: JPEG, PNG, WEBP, AVIF, GIF)');
    }
  }

  let pipeline = sharp(rawBuffer).rotate();

  if (options?.targetWidth && options?.targetHeight) {
    // Auto-fit ANY uploaded image into exact slider/banner dimensions without stretching
    pipeline = pipeline.resize({
      width: options.targetWidth,
      height: options.targetHeight,
      fit: 'cover',
      position: 'attention',
      withoutEnlargement: false,
    });
  } else {
    const maxDim = options?.maxWidth || 1200;
    pipeline = pipeline.resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true });
  }

  const optimized = await pipeline.webp({ quality: 86 }).toBuffer();

  return { buffer: optimized, ext: 'webp', mime: 'image/webp' };
}

function buildS3Client(creds: StorageCredentials, providerType: string): S3Client {
  return new S3Client({
    region: creds.region || (providerType === 'r2' ? 'auto' : 'us-east-1'),
    endpoint: creds.endpoint,
    credentials: {
      accessKeyId: creds.accessKeyId || '',
      secretAccessKey: creds.secretAccessKey || '',
    },
    forcePathStyle: providerType === 's3',
  });
}

async function uploadToProvider(
  provider: StorageProviderRow,
  key: string,
  buffer: Buffer,
  mime: string
): Promise<string> {
  const creds = JSON.parse(decryptSecret(provider.credentials_encrypted) || '{}') as StorageCredentials;

  if (provider.provider_type === 'r2' || provider.provider_type === 'b2' || provider.provider_type === 's3') {
    if (!creds.endpoint || !creds.bucket || !creds.accessKeyId || !creds.secretAccessKey) {
      throw new Error(`Incomplete S3 credentials for ${provider.label}`);
    }
    const client = buildS3Client(creds, provider.provider_type);
    await client.send(
      new PutObjectCommand({
        Bucket: creds.bucket,
        Key: key,
        Body: buffer,
        ContentType: mime,
        CacheControl: 'public, max-age=31536000, immutable',
      })
    );
    const base = provider.public_base_url.replace(/\/$/, '');
    return `${base}/${key}`;
  }

  if (provider.provider_type === 'cloudinary') {
    if (!creds.cloudName || !creds.apiKey || !creds.apiSecret) {
      throw new Error(`Incomplete Cloudinary credentials for ${provider.label}`);
    }
    const timestamp = Math.floor(Date.now() / 1000);
    const publicId = key.replace(/\.[^.]+$/, '');
    const sigBase = `public_id=${publicId}&timestamp=${timestamp}${creds.apiSecret}`;
    const signature = crypto.createHash('sha1').update(sigBase).digest('hex');

    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(buffer)], { type: mime }), path.basename(key));
    form.append('api_key', creds.apiKey);
    form.append('timestamp', String(timestamp));
    form.append('public_id', publicId);
    form.append('signature', signature);

    const resp = await fetch(`https://api.cloudinary.com/v1_1/${creds.cloudName}/image/upload`, {
      method: 'POST',
      body: form,
    });
    const data = (await resp.json()) as { secure_url?: string; error?: { message?: string } };
    if (!resp.ok || !data.secure_url) {
      throw new Error(data.error?.message || 'Cloudinary upload failed');
    }
    return data.secure_url;
  }

  if (provider.provider_type === 'imagekit') {
    if (!creds.privateKey) {
      throw new Error(`Incomplete ImageKit credentials for ${provider.label}`);
    }
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(buffer)], { type: mime }), path.basename(key));
    form.append('fileName', path.basename(key));
    form.append('folder', `/${path.dirname(key)}`);
    const authHeader = 'Basic ' + Buffer.from(`${creds.privateKey}:`).toString('base64');

    const resp = await fetch('https://upload.imagekit.io/api/v1/files/upload', {
      method: 'POST',
      headers: { Authorization: authHeader },
      body: form,
    });
    const data = (await resp.json()) as { url?: string; message?: string };
    if (!resp.ok || !data.url) {
      throw new Error(data.message || 'ImageKit upload failed');
    }
    return data.url;
  }

  throw new Error('Unsupported storage provider');
}

async function deleteFromProvider(provider: StorageProviderRow, key: string): Promise<void> {
  const creds = JSON.parse(decryptSecret(provider.credentials_encrypted) || '{}') as StorageCredentials;
  if (provider.provider_type === 'r2' || provider.provider_type === 'b2' || provider.provider_type === 's3') {
    const client = buildS3Client(creds, provider.provider_type);
    await client.send(new DeleteObjectCommand({ Bucket: creds.bucket, Key: key }));
  }
}

export async function testStorageProvider(provider: StorageProviderRow): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const start = Date.now();
  try {
    // 1x1 transparent PNG buffer
    const testPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      'base64'
    );
    const key = `healthcheck/test-${Date.now()}.png`;
    const url = await uploadToProvider(provider, key, testPng, 'image/png');
    if (isPublicHttpUrl(url)) {
      const readRes = await fetch(url, { method: 'GET' });
      if (!readRes.ok) {
        throw new Error(`Public read returned HTTP ${readRes.status}`);
      }
    }
    await deleteFromProvider(provider, key).catch(() => {});
    const latencyMs = Date.now() - start;
    await db.query(`UPDATE storage_providers SET last_tested_at = NOW() WHERE id = $1`, [provider.id]);
    return { ok: true, latencyMs };
  } catch (err) {
    return { ok: false, latencyMs: Date.now() - start, error: (err as Error).message };
  }
}

export async function uploadImageWithMirror(
  rawBuffer: Buffer,
  folder: string,
  options?: { maxWidth?: number; targetWidth?: number; targetHeight?: number; allowSvg?: boolean }
): Promise<{
  primaryUrl: string;
  backupUrl: string | null;
  primaryProviderId: string | null;
  backupProviderId: string | null;
}> {
  const { buffer, ext, mime } = await optimizeImageBuffer(rawBuffer, options);
  const fileName = `${folder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const sizeMb = buffer.length / (1024 * 1024);

  const providersRes = await db.query<StorageProviderRow>(
    `SELECT * FROM storage_providers WHERE is_active = true ORDER BY role ASC`
  );
  const providers = providersRes.rows;

  // Select Primary (or Overflow if primary reached usage_limit_mb)
  let primary = providers.find((p) => p.role === 'primary');
  if (primary && primary.usage_limit_mb && Number(primary.used_mb) >= primary.usage_limit_mb) {
    const overflow = providers.find(
      (p) => p.role === 'overflow' && (!p.usage_limit_mb || Number(p.used_mb) < p.usage_limit_mb)
    );
    if (overflow) primary = overflow;
  }

  let primaryUrl = '';
  let primaryProviderId: string | null = null;

  if (primary) {
    try {
      primaryUrl = await uploadToProvider(primary, fileName, buffer, mime);
      primaryProviderId = primary.id;
      await db.query(`UPDATE storage_providers SET used_mb = used_mb + $1 WHERE id = $2`, [sizeMb, primary.id]);
    } catch (err) {
      // Failover to overflow if primary fails
      const overflow = providers.find((p) => p.role === 'overflow' && p.id !== primary!.id);
      if (overflow) {
        primaryUrl = await uploadToProvider(overflow, fileName, buffer, mime);
        primaryProviderId = overflow.id;
        await db.query(`UPDATE storage_providers SET used_mb = used_mb + $1 WHERE id = $2`, [sizeMb, overflow.id]);
      } else {
        throw err;
      }
    }
  } else {
    // Fallback to persisted local uploads volume ONLY when no external cloud storage provider is configured yet
    const uploadDir = path.resolve(process.cwd(), 'data', 'uploads', folder);
    fs.mkdirSync(uploadDir, { recursive: true });
    const localFile = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    fs.writeFileSync(path.join(uploadDir, localFile), buffer);
    primaryUrl = `/uploads/${folder}/${localFile}`;
  }

  // Mirror to active backup_mirror provider
  const mirror = providers.find((p) => p.role === 'backup_mirror' && p.id !== primaryProviderId);
  let backupUrl: string | null = null;
  let backupProviderId: string | null = null;

  if (mirror) {
    try {
      backupUrl = await uploadToProvider(mirror, fileName, buffer, mime);
      backupProviderId = mirror.id;
      await db.query(`UPDATE storage_providers SET used_mb = used_mb + $1 WHERE id = $2`, [sizeMb, mirror.id]);
    } catch {
      // Do not block primary upload if mirror temporarily fails
    }
  }

  return { primaryUrl, backupUrl, primaryProviderId, backupProviderId };
}

export async function mirrorSyncMissingBackups(): Promise<{ synced: number; failed: number }> {
  const mirrorRes = await db.query<StorageProviderRow>(
    `SELECT * FROM storage_providers WHERE role = 'backup_mirror' AND is_active = true LIMIT 1`
  );
  if (mirrorRes.rows.length === 0) {
    throw new Error('No active Backup Mirror storage provider configured');
  }
  const mirror = mirrorRes.rows[0];

  const missing = await db.query<{ id: string; primary_url: string }>(
    `SELECT id, primary_url FROM product_images WHERE (backup_url IS NULL OR backup_url = '') LIMIT 100`
  );

  let synced = 0;
  let failed = 0;
  for (const img of missing.rows) {
    try {
      let buf: Buffer;
      if (img.primary_url.startsWith('/uploads/')) {
        const localPath = path.resolve(process.cwd(), 'data', img.primary_url.replace(/^\//, ''));
        buf = fs.readFileSync(localPath);
      } else if (isPublicHttpUrl(img.primary_url)) {
        const resp = await fetch(img.primary_url);
        if (!resp.ok) throw new Error('Fetch failed');
        buf = Buffer.from(await resp.arrayBuffer());
      } else {
        continue;
      }
      const key = `products/mirror-${Date.now()}-${crypto.randomUUID().slice(0, 6)}.webp`;
      const backupUrl = await uploadToProvider(mirror, key, buf, 'image/webp');
      await db.query(
        `UPDATE product_images SET backup_url = $1, backup_provider_id = $2 WHERE id = $3`,
        [backupUrl, mirror.id, img.id]
      );
      synced++;
    } catch {
      failed++;
    }
  }
  return { synced, failed };
}
