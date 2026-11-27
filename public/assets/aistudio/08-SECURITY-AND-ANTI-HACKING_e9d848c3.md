# 08 — Security, Admin Isolation, Anti-Hacking & Anti-Fraud Spec

> **STRICT RULE:** Security is non-negotiable. Every route, input, upload, and admin action MUST enforce the controls below to prevent hacking, unauthorized admin access, data leaks, and fake orders.

---

## 1. Strict Storefront vs. Admin Panel Isolation

1. **Zero Public Discovery:**
   - The Storefront UI has **NO links, buttons, or references** to `/admin`.
   - Support deploying the Admin Panel on a **separate private domain/subdomain** (e.g., `admin.yourdomain.com` with `APP_MODE=admin` while `shop.yourdomain.com` sets `ENABLE_ADMIN_ROUTES=false` so `/admin` returns `404 Not Found` on the public storefront!).
   - If hosted on the same domain during single-URL setups, `/admin` uses a configurable **Secret Admin Path** (e.g. `/portal-x9k2` set in Admin/Env) + separate auth endpoint `/api/v1/admin-auth/login`.
2. **Separate Cryptographic Secrets:**
   - Customer JWTs are signed with `JWT_SECRET`.
   - Admin JWTs are signed with a completely separate `ADMIN_JWT_SECRET` and include `role: 'admin' | 'sub_admin'` + `2fa_verified: true`.
   - **Result:** A hacked or forged customer token is mathematically rejected on `/api/v1/admin/*`.
3. **Mandatory Admin 2FA & Brute-Force Lockout:**
   - Super Admin & Staff logins require **2FA (TOTP Authenticator App or Gmail 6-digit OTP)**.
   - 5 failed login attempts lock the account for 15 minutes and trigger an email alert to the Super Admin.

---

## 2. Web & API Anti-Hacking Defenses

| Threat | Mandatory Protection Implemented in Code |
| :--- | :--- |
| **SQL Injection (SQLi)** | 100% parameterized queries via Drizzle ORM. Zero raw string-concatenated SQL. |
| **XSS (Cross-Site Scripting)** | All rich text (`description_html`, `seo_description_html`, `cms_pages`, reviews) sanitized with `DOMPurify` on both server & client. Strict `Content-Security-Policy (CSP)` headers via `@fastify/helmet`. |
| **CSRF** | Auth cookies use `HttpOnly`, `Secure`, `SameSite=Strict` + strict `Origin`/`Referer` allowlist check on mutating requests. |
| **IDOR (Viewing Others' Orders)** | Every `GET /orders/:id`, `/addresses/:id`, `/chat/:id` verifies `record.user_id === req.user.id` (unless valid Admin RBAC). |
| **Price & Cart Tampering** | Backend **NEVER** accepts `price`, `discount`, or `total` from the frontend. `POST /orders` fetches authoritative prices, flash prices, vouchers, and shipping fees directly from PostgreSQL. |
| **Payment Webhook Spoofing** | All gateway webhooks verify cryptographic HMAC signatures + query the gateway's status API before marking `paid`. |
| **DDoS & API Abuse** | Sliding-window Rate Limiting (`@fastify/rate-limit`): `100 req/min` general, `5 req/min` on login/OTP/checkout. Cloudflare proxy adds L7 DDoS protection. |
| **Malicious File Uploads** | Validate magic bytes (allow only `JPEG`, `PNG`, `WEBP`, `AVIF`, `SVG` for admin icons sanitized), enforce max file size (`5MB`), strip EXIF/GPS metadata via `sharp`. |
| **SSRF** | Any Admin-supplied webhook/URL validates against private IP ranges (`127.0.0.1`, `10.x`, `169.254.x`). |
| **Credential Storage** | Passwords hashed with **Argon2id**. Storage & Gateway keys encrypted in DB using **AES-256-GCM** with `ENCRYPTION_KEY`. |

---

## 3. Anti-Fake Order & Fraud Prevention

1. **Cloudflare Turnstile (Free Invisible CAPTCHA):** Enabled on Register, Login, Guest Order Tracking, and Checkout.
2. **Phone & IP Velocity Limits:** Block/flag if the same phone or IP places `>3` COD orders within 1 hour.
3. **Automated Risk Score:** Orders from phone numbers with previous `Returned` / `Cancelled` history get flagged `High Risk` in `/admin/orders` and can automatically require **Delivery Charge Advance** (`cod_partial_advance`).
4. **Blocklist (`security_blocks`):** Admin can 1-click ban abusive Users, Phone Numbers, or IPs.

---

## 4. Legal, Terms & Audit Compliance

- Built-in CMS templates for **Terms & Conditions**, **Privacy Policy**, **Return & Refund Policy**, and **Cookie Consent Banner** (editable in `/admin/cms`).
- **Immutable Audit Logs (`audit_logs`):** Every admin login, product/price edit, order override, refund, storage/DB change, and role change is permanently logged with `actor_id`, `timestamp`, and `ip_address`.
