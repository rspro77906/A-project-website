# 00 — Master Architecture, Tech Stack & AI Development Rules

> **STRICT RULE FOR ALL AI AGENTS & DEVELOPERS:**
> Do NOT invent colors, layouts, database tables, API routes, or behaviors that contradict this documentation. Follow every specification in `docs/00` through `docs/08` literally. No placeholders, no "TODO" stubs, and no skipped security or responsiveness rules.

---

## 1. Platform Ownership & White-Label Architecture

1. **Single-Owner Daraz-Style E-Commerce Platform:**
   - **Super Admin (Owner):** Complete ownership of the website, products, orders, finances, branding, storage, and databases.
   - **Delegated Team / Sub-Admins (RBAC):** Super Admin can create Staff/Admin accounts and assign granular permissions (e.g., *Delivery Manager*, *Customer & Support Manager*, *Notification & Marketing Manager*, *Catalog Manager*).
   - **Customers (Buyers):** Browse, search with faceted filters, compare, wishlist, cart, checkout (COD & Online), track orders, review with photos, ask Q&As, and chat in real time with Store Support.
2. **Strict Storefront vs. Admin Panel Isolation:**
   - The **Customer Storefront** (`/` — e.g. `shop.yourdomain.com`) has **ZERO links, routes, or shared login** to the Admin Panel.
   - The **Admin Panel** (`/admin` or deployed separately on `admin.yourdomain.com`) uses an isolated authentication flow (with mandatory 2FA/OTP) and communicates only through `/api/v1/admin/*` protected by strict Admin JWT + RBAC middleware. Customers can NEVER access Admin routes.
3. **100% Responsive Across All Devices:**
   - Both **Storefront** and **Admin Panel** MUST work flawlessly on **Mobile (320px+), Tablet (768px+), Laptop, Windows Desktop, and Mac (1280px–2560px+)** with touch-friendly targets (`>=44px`) and responsive tables/drawers.
4. **100% White-Label & Resellable (Zero-Code Client Handover):**
   - Buyers of the project folder never edit code—they deploy Frontend + Backend, connect `DATABASE_URL` (via `.env` or `/setup`), and configure Site Name, Logo, Favicon, Colors, Design Layout, Icons, Storage, Courier, and Payment keys from the Admin Panel.

---

## 2. Monorepo Folder Structure

```text
/
├── docs/                                # Complete specification (00 through 08)
├── PROJECT_BLUEPRINT.md                 # Master index & quick reference
├── BANGLA_GUIDE_FOR_OWNER.md            # Owner's Bengali handbook
├── docker-compose.yml                   # Local & VPS 1-command full stack
├── frontend/                            # Next.js (App Router, TypeScript, Tailwind CSS + PWA)
│   ├── src/
│   │   ├── app/
│   │   │   ├── (storefront)/            # Customer Storefront (/, /catalog, /products, /cart, /checkout, /account)
│   │   │   ├── admin/                   # Isolated Unified Admin Panel (/admin/*)
│   │   │   └── setup/                   # First-Run Setup Wizard (/setup)
│   │   ├── components/                  # UI, Storefront, Admin, Shared (<SmartImage />)
│   │   ├── lib/                         # Multi-backend failover client, auth, i18n (en/bn), cache
│   │   └── types/
│   └── package.json
└── backend/                             # Stateless Node.js (Fastify + TypeScript + Drizzle + WS)
    ├── Dockerfile                       # Ready for Hugging Face Spaces, Render, Koyeb, VPS
    ├── src/
    │   ├── config/                      # Env & runtime settings
    │   ├── db/                          # Multi-DB manager (Primary + Mirrors, Outbox Sync, Atomic Lock)
    │   ├── storage/                     # Multi-Storage adapter (R2, B2, ImageKit, Cloudinary, S3)
    │   ├── cache/                       # LRU In-Memory + optional Redis cache
    │   ├── security/                    # Rate limiter, Turnstile, Sanitizer, Audit, 2FA
    │   ├── realtime/                    # WebSocket / SSE server (Chat, Orders, Notifications)
    │   ├── modules/                     # auth, products, catalog, cart, orders, courier, payments, admin, cms, backup
    │   └── server.ts
    └── package.json
```

---

## 3. Locked Tech Stack

| Layer | Technology | Why |
| :--- | :--- | :--- |
| **Frontend + PWA** | **Next.js 15 (App Router) + TypeScript + Tailwind CSS** | SSR/ISR for SEO, installable PWA, 100% responsive, free hosting on Cloudflare Pages / Vercel / Netlify. |
| **Icons** | **Lucide React** (default) + **Admin SVG Override System** | Crisp icons, customizable from Admin Panel without code changes. |
| **Backend** | **Node.js 20+ (Fastify) + TypeScript** | High throughput, stateless Docker-ready, built-in WebSocket/SSE. |
| **Database** | **PostgreSQL 16+** (via **Drizzle ORM** + `pg-pool`) | ACID transactions, Row-Level Atomic Stock Locking, GIN Full-Text Search, JSONB. |
| **Caching** | **In-Memory LRU Cache** + optional **Upstash Redis** + **Cloudflare CDN** | Serves 90%+ read traffic without hitting DB. |
| **Storage** | **S3-Compatible (Cloudflare R2 / Backblaze B2 / MinIO) + Cloudinary + ImageKit** | Multi-account, zero-egress image delivery, Backup Mirror & Failover. |
| **Security** | **Argon2id**, **HttpOnly JWT + 2FA**, **DOMPurify**, **Helmet/CSP**, **Turnstile** | Enterprise anti-hacking & anti-fake-order protection. |
| **i18n** | Built-in **English (`en`) & Bengali (`bn`)** + Admin override | Full bilingual support matching Daraz Bangladesh (`ভাষা` switcher). |

---

## 4. Stateless Multi-Backend & Failover Architecture

- **Rule:** Backend MUST NOT store uploaded images or session state on local disk.
- **Multi-Backend Client (`frontend/src/lib/apiClient.ts`):**
  - Reads `NEXT_PUBLIC_API_URLS` (comma-separated, e.g., `https://api1.hf.space,https://api2.onrender.com`).
  - Uses **Health-Aware Round-Robin + Automatic Failover**: if Backend 1 times out (>4s) or returns `502/503/504`, `GET` requests transparently retry on Backend 2. Works with 1 or N backends seamlessly.

---

## 5. First-Run Setup Wizard (`/setup`)

1. Visiting `/` or `/admin` on an empty database redirects to `/setup`.
2. **Step 1 — Database Check:** Verifies `DATABASE_URL` and runs migrations with 1 click.
3. **Step 2 — Super Admin Account:** Create owner email, phone, password, and enable 2FA.
4. **Step 3 — Store Identity:** Enter Site Name, Currency (`৳` BDT), Language (`en`/`bn`), upload Logo.
5. **Step 4 — Storage Setup:** Add first Storage Provider (R2 / Cloudinary / ImageKit) and `Test Connection`.
6. Once completed, `/setup` locks permanently.
