# 06 — Unified Super Admin Panel (`/admin/*`) & Team RBAC Spec

> **STRICT RULE:** There is ONLY ONE unified Admin Panel (`/admin/*`, or isolated `admin.yourdomain.com`). It is 100% responsive across Mobile, Tablet, Laptop, and Desktop (collapsible sidebar drawer + responsive card-tables on mobile).

---

## 1. Access & Role-Based Delegation (Super Admin + Team Staff)

- **Super Admin (1 Master Owner):** Full unrestricted access to all 10 modules below, including Infrastructure, Security, Payments, Branding, and Team Management.
- **Delegated Staff / Sub-Admins (`/admin/team`):** Super Admin creates staff accounts and assigns **Custom Roles** with granular checkbox permissions:
  - *Example Role 1 — Delivery & Order Manager:* `orders.read`, `orders.update`, `courier.book`, `returns.manage`, `invoices.print`.
  - *Example Role 2 — Customer & Support Manager:* `customers.read`, `chat.reply`, `reviews.moderate`, `qa.reply`, `security.block_user`.
  - *Example Role 3 — Notification & Marketing Manager:* `notifications.broadcast`, `flash_sales.manage`, `vouchers.manage`, `cms.banners`.
  - *Example Role 4 — Catalog & Inventory Manager:* `products.create`, `products.edit`, `categories.manage`, `brands.manage`.
- **Strict Enforcement:** Both the UI sidebar AND every `/api/v1/admin/*` backend endpoint enforce the logged-in admin's permission list.

---

## 2. Admin Panel Modules

### 2.1 Executive Dashboard (`/admin`)
- KPI Cards: Today/Monthly Revenue, Net Profit, Total Orders, Pending Orders, Low Stock Alerts, Active Customers, Fraud/Blocked Attempts.
- Charts: Revenue & Order trend (`7d / 30d / 12m`), Order Status breakdown, Top Selling Products, Infrastructure Health (`Primary DB`, `Primary Storage`, `Backend Nodes`).

### 2.2 White-Label Branding & Live Design Customizer (`/admin/branding`)
- **Site Identity:** Site Name, Tagline, Support Email/Phone, Copyright, DBID / Trade License.
- **Logos & Media:** Main Logo (Light/Dark), Favicon, PWA App Icons (`192px`, `512px`), Placeholder Image.
- **UI Icon Manager:** Replace any Storefront icon (`Cart`, `Search`, `Wishlist`, `Chat`, `Delivery`, `COD`, `Social`, `Payment Icons`) with custom SVG/PNG or reset to default.
- **Live Design Customizer:**
  - **1-Click Color Presets:** `Daraz Orange`, `Ocean Blue`, `Emerald Green`, `Royal Purple`, `Dark Slate`, `Custom`.
  - **Color Pickers:** `--brand-primary`, `--brand-primary-hover`, `--brand-secondary`, `--bg-canvas`, `--bg-surface`, `--bg-footer`, `--admin-sidebar-bg`.
  - **Layout & Shape:** Border Radius (`Sharp 0px`, `Classic 4px`, `Rounded 8px`, `Pill 12px`), Card Shadow (`None`, `Subtle`, `Elevated`), Header Style (`Classic Sticky`, `Compact`, `Centered Logo`), Product Card Style (`Daraz Classic`, `Minimal`, `With Quick Add`), Desktop Grid Columns (`4`, `5`, `6`), Font Family (`Euclid/Inter`, `Roboto`, `Poppins`, `Hind Siliguri`).
  - **Live Preview Pane** before clicking `Publish Theme`.

### 2.3 Product & Catalog Management (`/admin/catalog`)
- **Products:** Full CRUD, Multi-Variant SKU Matrix (Color/Size → SKU, Price, Discount, Stock, Image), Multi-image upload (auto-optimized to `.webp`/`.avif`), Badges (`Mall`, `Choice`, `Free Delivery`, `New Arrival`), Bulk CSV Import/Export.
- **Categories & Dynamic Attributes:** Unlimited nested categories, icons, `seo_description_html` editor, and Category-specific Filter Attributes (`Strap Material`, `RAM`, `Size`).
- **Brands:** CRUD brands + `Official Brand` toggle.

### 2.4 Homepage & CMS Builder (`/admin/cms`)
- Reorder & toggle Homepage sections (`Hero`, `Shortcuts`, `Flash Sale`, `Mall Strip`, `Categories`, `Just For You`, `Recently Viewed`).
- Banner Manager (Hero slides, Shortcut strip, Promo/PWA card).
- Rich-text editor for Legal & Help Pages (`Terms & Conditions`, `Privacy Policy`, `Return & Refund Policy`, `About Us`, `How to Buy`).
- Footer columns, links, and social URLs builder.

### 2.5 Campaigns, Flash Sales & Vouchers (`/admin/marketing`)
- **Flash Sale Manager:** Create time-slot campaigns (`start_time`, `end_time`), select products, set flash price & stock cap.
- **Vouchers:** Create `%`, `Fixed ৳`, or `Free Shipping` codes with min-spend, max discount, per-user & total limits.
- **Coins / Loyalty:** Configure earn/burn rates.

### 2.6 Order, Payment & Courier Management (`/admin/orders`)
- Filter orders by Status, Payment Method, Risk Score, Date.
- **Manual Payment Verification:** View submitted `TrxID` & sender phone → `Approve` / `Reject`.
- **1-Click Courier Booking:** Book Steadfast / Pathao / RedX parcel → Print Batch PDF **Shipping Labels & Invoices**.
- **Returns & Refunds:** Review customer photo evidence → Approve/Reject → Auto-restock option.

### 2.7 Customers, Support Chat, Reviews & Q&A (`/admin/customers`)
- Customer directory, order history, Coins adjustment, **Ban/Block by User / Phone / IP**.
- **Live Support Inbox:** Real-time WebSocket chat responding to Storefront `Messages` & `Chat Now`.
- **Reviews & Q&A:** Reply to customer questions/reviews, hide spam.

### 2.8 Notifications & Broadcast (`/admin/notifications`)
- Compose & send custom announcements to **All Customers**, **Selected Customers**, or **Team Admins** via `In-App Bell`, `PWA Push`, and/or `Gmail Email`.

### 2.9 Multi-Storage, Multi-DB & Backup/Restore (`/admin/infrastructure`)
- **Storage Manager:** Add/Test/Switch `Cloudflare R2`, `Backblaze B2`, `ImageKit`, `Cloudinary`, `MinIO/S3`; set `Primary`, `Overflow`, `Backup Mirror`; 1-Click Mirror Sync.
- **Database Nodes:** Add/Monitor PostgreSQL `Primary` & `Mirror` nodes; `Sync & Promote to Primary` for VPS migration.
- **1-Click Date-Range Backup & Restore:** Export `All / 7d / 30d / Custom Date` `.json.gz` directly to device; 1-Click Restore.

### 2.10 Settings, Security, Team RBAC & Audit Logs (`/admin/settings`)
- **Delivery Zones:** Divisions → Districts → Areas, base/per-kg fee, COD toggle, ETA.
- **Courier & Payment Gateways:** API keys for Steadfast/Pathao/RedX, bKash/Nagad/SSLCommerz, Manual MFS numbers, `Delivery Charge Advance` toggle.
- **Auth & Social Login:** Enable/Disable **Google OAuth 2.0** (`Google Client ID`, `Google Client Secret`, `Authorized Redirect URI` helper) and toggle Email OTP verification.
- **Multi-Email Providers & Templates:** Add multiple `Brevo`, `Gmail SMTP`, `Resend`, or `Custom SMTP` accounts with `Daily Limit` & auto-rotation + `Send Test Email`. Customize **Sender / Company Name** and **OTP / Order Email Templates** (`{{company_name}}`, `{{otp_code}}`, etc.).
- **Security Center:** Turnstile keys, Fraud Risk thresholds, IP/Phone blocklist, Force 2FA toggle, Active Sessions revoke.
- **Team RBAC & Audit Logs:** Manage Sub-Admins, Roles, and view immutable action logs.
