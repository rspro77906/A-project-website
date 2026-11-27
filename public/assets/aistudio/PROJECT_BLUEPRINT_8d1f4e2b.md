# E-Commerce Marketplace — Master Documentation Index

> **Status:** FINALIZED & LOCKED (v3.0 — Single-Owner Unified Admin + Enterprise Security)
> **Rule for All AI Agents & Developers:** Before writing ANY code, read the relevant specification file(s) in `docs/`. Do NOT improvise colors, layouts, database columns, API routes, security controls, or behaviors. Everything MUST be 100% responsive across Mobile, Tablet, Laptop, Desktop, and Mac.

---

## Documentation Suite (`docs/` & Guides)

| File | Scope & What It Defines |
| :--- | :--- |
| [BANGLA_GUIDE_FOR_OWNER.md](file:///c:/Users/rubel/Documents/My%20website/BANGLA_GUIDE_FOR_OWNER.md) | **Owner's Bengali Handbook:** Clear, step-by-step Bengali explanation of all Storefront, Admin Panel, Security, Hosting, Database, and Storage features (safe to delete later). |
| [00-MASTER-ARCHITECTURE-AND-TECH-STACK.md](file:///c:/Users/rubel/Documents/My%20website/docs/00-MASTER-ARCHITECTURE-AND-TECH-STACK.md) | Single-Owner architecture, Strict Storefront/Admin isolation, 100% Multi-Device Responsiveness, White-Label resellable rules, Monorepo layout, Locked Tech Stack, Stateless Multi-Backend Failover, `/setup` Wizard. |
| [01-DESIGN-SYSTEM-COLORS-AND-ICONS.md](file:///c:/Users/rubel/Documents/My%20website/docs/01-DESIGN-SYSTEM-COLORS-AND-ICONS.md) | Exact Hex color tokens for Storefront & Admin Panel, Live Design Customizer tokens (presets, border radius, shadows, header/card styles, fonts), Grid breakpoints, and Complete Icon Inventory. |
| [02-DATABASE-SCHEMA-AND-MULTI-DB.md](file:///c:/Users/rubel/Documents/My%20website/docs/02-DATABASE-SCHEMA-AND-MULTI-DB.md) | Full PostgreSQL 16+ schema (including `admin_roles`, `courier_bookings`, `payment_transactions`, `security_blocks`, `broadcast_campaigns`), Atomic Stock Locking, Multi-DB Primary + Mirror Replication, Auto-Failover, VPS Migration, and Date-Range 1-Click Export & Restore. |
| [03-STORAGE-AND-BACKUP-SYSTEM.md](file:///c:/Users/rubel/Documents/My%20website/docs/03-STORAGE-AND-BACKUP-SYSTEM.md) | Admin-controlled Multi-Storage (`Cloudflare R2`, `Backblaze B2`, `ImageKit`, `Cloudinary`, `Custom S3/MinIO`), `Primary` / `Overflow` / `Backup Mirror` roles, Dual-URL `<SmartImage />` auto-failover, `sharp` optimization, and 1-Click Media Mirror Sync. |
| [04-STOREFRONT-PAGES-AND-UX.md](file:///c:/Users/rubel/Documents/My%20website/docs/04-STOREFRONT-PAGES-AND-UX.md) | Pixel-by-pixel & click-by-click spec for Global Chrome, Home Page, Search & Faceted Catalog (+ Category SEO Guide), Product Detail Page, Flash Sale, Compare, Guest Order Tracking, Auth, Unified Cart, Checkout, and Customer Account. |
| [05-PAYMENTS-COURIER-NOTIFICATIONS-AND-PWA.md](file:///c:/Users/rubel/Documents/My%20website/docs/05-PAYMENTS-COURIER-NOTIFICATIONS-AND-PWA.md) | COD + Optional Delivery-Charge Advance, Official bKash/Nagad/SSLCommerz APIs, Manual `TrxID` Approval, Steadfast/Pathao/RedX Courier Integration, Gmail OTP/SMTP, Real-Time Order Alerts, Admin Custom Broadcasts, and Installable PWA. |
| [06-ADMIN-PANEL-SPEC.md](file:///c:/Users/rubel/Documents/My%20website/docs/06-ADMIN-PANEL-SPEC.md) | Complete Unified Super Admin Panel (`/admin/*`) + Granular Team RBAC (Delivery, Support, Notification, Catalog staff roles), Live Design Customizer, CMS, Catalog, Orders/Courier, Customers, Infrastructure, and Audit Logs. |
| [07-BACKEND-API-REALTIME-AND-HOSTING.md](file:///c:/Users/rubel/Documents/My%20website/docs/07-BACKEND-API-REALTIME-AND-HOSTING.md) | Complete `/api/v1/*` REST contract, WebSocket/SSE real-time events, Multi-Layer Caching, and Free Deployment Playbook (Cloudflare Pages/Vercel + Hugging Face Spaces/Render/Koyeb + Aiven/Neon/VPS). |
| [08-SECURITY-AND-ANTI-HACKING.md](file:///c:/Users/rubel/Documents/My%20website/docs/08-SECURITY-AND-ANTI-HACKING.md) | Strict Storefront/Admin isolation, Separate JWT secrets, Mandatory 2FA, SQLi/XSS/CSRF/IDOR/SSRF/Price-Tampering defenses, File Upload magic-byte checks, Anti-Fake-Order Velocity & Risk Score, Turnstile, Terms/Privacy CMS, and Immutable Audit Logs. |

---

## Final Verification Checklist Before Coding Starts
- [x] Single-Owner Storefront UI, colors, live design customizer, icons & all Daraz pages documented
- [x] Unified Admin Panel + Granular Team RBAC (Delivery, Support, Notification, Catalog) documented
- [x] Payments (COD, Partial Advance, bKash/Nagad/SSLCommerz, Manual MFS) & Courier (Steadfast/Pathao/RedX) documented
- [x] PWA, Gmail OTP/SMTP, Real-Time Order Alerts & Admin Custom Broadcasts documented
- [x] Enterprise Security, Admin Isolation, Anti-Hacking & Anti-Fake-Order protections documented
- [x] 100% Responsive across Mobile, Tablet, Laptop, Desktop & Mac documented
- [x] Stateless Multi-Backend + Multi-DB (Primary + Mirror + Atomic Stock + 1-Click Export/Restore) + Multi-Storage documented
- [x] Owner's Bengali Handbook (`BANGLA_GUIDE_FOR_OWNER.md`) created

