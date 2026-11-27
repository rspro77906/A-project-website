# 07 — Backend API Contract, Real-time, Caching & Free Deployment Guide

> **STRICT RULE:** All endpoints live under `/api/v1/*`. Customer routes and Admin routes are strictly separated; customer tokens MUST NEVER pass Admin middleware.

---

## 1. Core REST API Endpoints (`/api/v1`)

### Auth, 2FA & Setup
- `GET /setup/status`, `POST /setup/initialize`
- `POST /auth/register`, `POST /auth/login`, `POST /auth/verify-otp`, `POST /auth/refresh`, `POST /auth/logout`
- `POST /auth/oauth/google`, `POST /auth/oauth/facebook`
- `POST /auth/forgot-password`, `POST /auth/reset-password`
- `POST /admin-auth/login` (isolated admin login + mandatory 2FA TOTP/OTP verify)

### Storefront Public & Customer
- `GET /bootstrap` — Cached branding, theme tokens, icon overrides, categories tree, language strings.
- `GET /home` — Cached Hero banners, shortcuts, active Flash Sale, official brands, categories, Just For You feed.
- `GET /products` — Faceted search & catalog (`q`, `category`, `brand`, `min_price`, `max_price`, `rating`, `shipped_from`, `mall`, `flash_sale`, `free_delivery`, `cod`, `attrs`, `sort`, `cursor`, `limit`).
- `GET /search/suggest?q=`
- `GET /products/:slug`, `GET /products/:id/reviews`, `POST /products/:id/reviews`, `GET /products/:id/questions`, `POST /products/:id/questions`
- `GET /flash-sales/active`
- `GET /cart`, `POST /cart/items`, `PATCH /cart/items/:id`, `DELETE /cart/items/:id`
- `POST /vouchers/validate`
- `POST /orders` — **Atomic Stock Locking** + Server-side price calculation + Risk score check.
- `GET /orders`, `GET /orders/:orderNumber`, `POST /orders/:id/cancel`, `POST /orders/:id/return`, `GET /orders/track`
- `POST /payments/manual/submit`, `POST /payments/webhook/:gateway` (HMAC-verified)
- `GET /wishlist`, `POST /wishlist/:productId`
- `GET /account/addresses`, `POST /account/addresses`, `PATCH /account/addresses/:id`, `DELETE /account/addresses/:id`
- `GET /chat/conversations`, `GET /chat/conversations/:id/messages`, `POST /chat/conversations/:id/messages`
- `GET /notifications`, `PATCH /notifications/:id/read`, `POST /notifications/push-subscribe`

### Unified Admin Panel (`/api/v1/admin/*` — Protected by Admin JWT + 2FA + RBAC)
- `GET /admin/dashboard`
- `GET/PATCH /admin/branding`
- `GET/POST/PATCH/DELETE /admin/cms/banners`, `GET/PATCH /admin/cms/pages`
- `GET/POST/PATCH/DELETE /admin/categories`, `GET/POST /admin/categories/:id/attributes`, `GET/POST /admin/brands`
- `GET/POST/PATCH/DELETE /admin/products` (+ Bulk CSV import/export)
- `GET/POST/PATCH /admin/flash-sales`, `GET/POST /admin/vouchers`
- `GET/PATCH /admin/orders`, `POST /admin/orders/:id/verify-payment`, `POST /admin/orders/:id/book-courier`, `PATCH /admin/returns/:id`
- `GET/PATCH /admin/customers`, `POST /admin/security/blocks`, `DELETE /admin/security/blocks/:id`
- `GET/PATCH /admin/reviews`, `POST /admin/questions/:id/answer`, `GET/POST /admin/chat/*`
- `POST /admin/notifications/broadcast`
- `GET/POST/PATCH/DELETE /admin/delivery-zones`, `GET/PATCH /admin/settings/gateways`, `GET/PATCH /admin/settings/courier`, `GET/PATCH /admin/settings/smtp`
- `GET/POST/DELETE /admin/storage` + `POST /admin/storage/:id/test` + `POST /admin/storage/mirror-sync`
- `GET/POST/DELETE /admin/databases` + `POST /admin/databases/:id/sync-promote`
- `GET /admin/backup/export?range=all|7d|30d|custom&from=&to=&tables=`, `POST /admin/backup/restore`
- `GET/POST/PATCH/DELETE /admin/team/roles`, `GET/POST/PATCH /admin/team/users`, `GET /admin/audit-logs`

---

## 2. Real-time & Caching Rules

- **WebSocket / SSE (`/ws`):** Pushes `chat:message`, `order:status_changed`, `notification:new`, `flash_sale:stock_updated`.
- **Multi-Layer Cache:** `GET /bootstrap`, `GET /home`, `GET /products/:slug`, and popular `GET /products` cached in In-Memory LRU (60s–300s) + Cloudflare CDN `s-maxage=60`. Mutating endpoints invalidate matching keys immediately.

---

## 3. Free Hosting & Deployment Playbook

1. **Frontend + PWA (`frontend/`):**
   - **Cloudflare Pages** (Unlimited free bandwidth, commercial-friendly) or **Vercel** / **Netlify**.
   - Set `NEXT_PUBLIC_API_URLS=https://your-hf-space.hf.space,https://your-render.onrender.com`.
   - *(Optional Isolation: Deploy a second frontend instance pointing to `/admin` on a private subdomain `admin.yourdomain.com` with `NEXT_PUBLIC_APP_MODE=admin` and set `NEXT_PUBLIC_ENABLE_ADMIN=false` on the public storefront!)*
2. **Stateless Multi-Backend (`backend/`):**
   - **Hugging Face Spaces (Docker Blank — 2 vCPU, 16 GB RAM Free, No Card):** Upload `backend/`, add `DATABASE_URL`, `JWT_SECRET`, `ADMIN_JWT_SECRET`, `ENCRYPTION_KEY`. Keep awake via free `cron-job.org` ping every 10 min.
   - **Render / Koyeb (Secondary / Failover Backends):** Deploy same `backend/` with same Env vars.
   - **Self-Hosted VPS:** `docker compose up -d`.
3. **Database (`PostgreSQL`):**
   - Start free (no card) on **Aiven (5GB)** or **Neon** → add 1–2 extra free Postgres nodes as `Mirror` in Admin Panel → migrate anytime to your own VPS with 1-Click `Sync & Promote`.
