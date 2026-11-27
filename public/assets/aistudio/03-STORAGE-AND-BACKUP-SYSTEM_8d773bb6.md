# 03 — Multi-Storage & Backup Mirror Architecture

> **STRICT RULE:** Never hardcode storage credentials in code or `.env` as the only option. All storage providers MUST be manageable dynamically from **Super Admin Panel → Storage & Backup Manager**.

---

## 1. Supported Free & Paid Storage Providers

| Provider | Free Tier Highlights | Card Required? | Protocol / SDK |
| :--- | :--- | :--- | :--- |
| **Cloudflare R2** *(Recommended)* | 10 GB storage, **0 Egress Fees** (unlimited image views free) | Yes (verification only) | `@aws-sdk/client-s3` (S3-compatible) |
| **Backblaze B2 + Cloudflare** | 10 GB storage free, free egress via Cloudflare CDN | No (for basic) / Yes | `@aws-sdk/client-s3` |
| **ImageKit.io** | 20 GB bandwidth/mo, 20 GB storage, auto `.webp`/`.avif` | **No** | ImageKit REST / SDK |
| **Cloudinary** | 25 credits/mo (~25 GB), auto `.avif`/`.webp` | **No** | Cloudinary REST / SDK |
| **Custom S3 / MinIO** | Unlimited (self-hosted on VPS/Docker) | No | `@aws-sdk/client-s3` |

---

## 2. How Multi-Storage & Backup Mirroring Works

1. **Provider Roles (Configurable in Admin UI):**
   - **`Primary`:** All new uploads (product images, banners, logos, review photos, KYC docs) go here first.
   - **`Overflow`:** Automatically becomes active if the `Primary` provider reaches `usage_limit_mb` (e.g., 9,500 MB out of 10,000 MB free tier).
   - **`Backup Mirror`:** Every time an image is uploaded to `Primary`, the backend asynchronously (or in parallel) uploads an identical copy to all active `Backup Mirror` providers.
2. **Dual-URL Database Storage:**
   - Every image record in `product_images` (and `cms_banners`, `site_settings`) stores:
     - `primary_url`: e.g., `https://cdn.r2.dev/products/watch-1.avif`
     - `backup_url`: e.g., `https://res.cloudinary.com/demo/image/upload/watch-1.avif`
3. **Automatic Frontend Failover (`<SmartImage />` component):**
   - Frontend renders `<img src={primary_url} />`.
   - If `onError` fires (e.g., primary storage account suspended, rate-limited, or deleted), `<SmartImage />` **automatically swaps `src` to `backup_url`** seamlessly—customers never see broken images!
4. **Automatic Image Optimization Before Upload:**
   - Backend uses `sharp` to resize oversized uploads (max `1200x1200` for products, `400x400` thumbnails) and convert to `.webp` / `.avif` before uploading—saving 70–85% of free storage space!

---

## 3. Admin Panel Storage Setup Flow (Zero-Code)

1. Navigate to **Admin Panel → Infrastructure → Storage Manager**.
2. Click **`+ Add Storage Provider`**.
3. Select Provider Type (`Cloudflare R2`, `Backblaze B2`, `Cloudinary`, `ImageKit`, `Custom S3/MinIO`).
4. Fill in the guided form (with inline help tooltips showing where to copy keys):
   - **S3 / R2 / B2:** `Account Label`, `Endpoint URL`, `Bucket Name`, `Access Key ID`, `Secret Access Key`, `Public CDN Domain`, `Storage Limit (MB)`, `Role (Primary / Overflow / Backup Mirror)`.
   - **Cloudinary:** `Account Label`, `Cloud Name`, `API Key`, `API Secret`, `Role`.
   - **ImageKit:** `Account Label`, `Public Key`, `Private Key`, `URL Endpoint`, `Role`.
5. Click **`Test Connection`**: Backend uploads a 1KB test pixel, verifies public HTTP `200 OK` read, deletes the test pixel, and displays latency (`e.g. 142ms OK`).
6. Credentials are encrypted with AES-256-GCM before saving to `storage_providers`.
7. **1-Click Media Sync / Migrate:** Button to scan any images missing a `backup_url` and mirror them to the newly added backup provider in the background with a live progress bar.
