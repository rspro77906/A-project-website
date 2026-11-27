# 02 — Database Schema, Atomic Stock Locking & Multi-DB Failover

> **STRICT RULE:** Use PostgreSQL 16+ with Drizzle ORM. Every stock deduction MUST use an atomic SQL transaction. All write operations MUST support the Outbox Replication Queue for Multi-DB mirroring.

---

## 1. Complete PostgreSQL Table Schema (Single-Owner Unified Store)

### 1.1 Users, Admin RBAC & Addresses
- **`admin_roles`**: `id (uuid PK)`, `name (e.g. 'Delivery Manager', 'Support Agent')`, `permissions (jsonb array e.g. ['orders.read','orders.write','courier.book'])`, `created_at`.
- **`users`**: `id (uuid PK)`, `name`, `email (unique, nullable)`, `phone (unique, nullable)`, `password_hash (Argon2id)`, `avatar_url`, `role (enum: 'customer'|'admin'|'sub_admin')`, `admin_role_id (FK nullable)`, `two_fa_enabled (bool default false)`, `two_fa_secret_encrypted (text nullable)`, `coins_balance (int default 0)`, `is_verified (bool)`, `is_banned (bool)`, `ban_reason`, `failed_login_attempts (int default 0)`, `locked_until (timestamptz nullable)`, `oauth_provider`, `oauth_id`, `created_at`, `updated_at`.
- **`addresses`**: `id (uuid PK)`, `user_id (FK)`, `full_name`, `phone`, `division`, `district`, `area`, `street_address`, `label ('home'|'office')`, `is_default (bool)`, `created_at`.
- **`security_blocks`**: `id (uuid PK)`, `type ('ip'|'phone'|'email')`, `value (unique)`, `reason`, `blocked_by (FK)`, `expires_at (nullable)`, `created_at`.

### 1.2 Categories, Brands, Attributes & Products
- **`categories`**: `id (uuid PK)`, `parent_id (FK nullable self)`, `name_en`, `name_bn`, `slug (unique)`, `icon_url`, `image_url`, `seo_description_html (text nullable)`, `sort_order (int)`, `is_active (bool)`.
- **`brands`**: `id (uuid PK)`, `name`, `slug (unique)`, `logo_url`, `is_official (bool)`, `is_active (bool)`.
- **`category_attributes`**: `id (uuid PK)`, `category_id (FK)`, `name_en`, `name_bn`, `input_type ('select'|'multiselect'|'text'|'boolean')`, `options (jsonb array)`, `is_filterable (bool default true)`.
- **`products`**: `id (uuid PK)`, `category_id (FK)`, `brand_id (FK nullable)`, `title_en`, `title_bn`, `slug (unique)`, `short_highlights (text)`, `description_html (text)`, `specifications (jsonb)`, `attribute_values (jsonb — GIN indexed)`, `base_price (numeric)`, `discount_price (numeric nullable)`, `discount_pct (int)`, `stock_total (int)`, `sold_count (int default 0)`, `rating_avg (numeric default 0)`, `rating_count (int default 0)`, `warranty_type ('none'|'seller'|'brand'|'international')`, `warranty_period`, `return_days (int default 7)`, `is_cod_available (bool default true)`, `is_free_delivery (bool default false)`, `is_mall (bool default false)`, `is_choice (bool default false)`, `status ('draft'|'published'|'archived')`, `shipped_from (text default 'Dhaka')`, `weight_grams (int default 500)`, `search_vector (tsvector — GIN indexed)`, `created_at`, `updated_at`.
- **`product_variants`**: `id (uuid PK)`, `product_id (FK)`, `sku (unique)`, `variant_name`, `attributes (jsonb)`, `price (numeric)`, `discount_price (numeric nullable)`, `stock (int not null default 0)`, `image_url`, `is_active (bool)`.
- **`product_images`**: `id (uuid PK)`, `product_id (FK)`, `primary_url`, `backup_url`, `storage_provider_id (FK)`, `backup_provider_id (FK nullable)`, `sort_order (int)`, `is_primary (bool)`.

### 1.3 Flash Sales, Vouchers, Cart & Wishlist
- **`flash_sales`**: `id (uuid PK)`, `title`, `start_time (timestamptz)`, `end_time (timestamptz)`, `is_active (bool)`.
- **`flash_sale_items`**: `id (uuid PK)`, `flash_sale_id (FK)`, `product_id (FK)`, `variant_id (FK nullable)`, `flash_price (numeric)`, `stock_limit (int)`, `sold_count (int default 0)`.
- **`vouchers`**: `id (uuid PK)`, `code (unique)`, `type ('percent'|'fixed'|'free_shipping')`, `value (numeric)`, `min_spend (numeric default 0)`, `max_discount (numeric nullable)`, `usage_limit (int)`, `used_count (int default 0)`, `per_user_limit (int default 1)`, `starts_at`, `expires_at`, `is_active (bool)`.
- **`cart_items`**: `id (uuid PK)`, `user_id (FK)`, `product_id (FK)`, `variant_id (FK nullable)`, `quantity (int)`, `is_selected (bool default true)`, `created_at`.
- **`wishlists`**: `user_id (FK)`, `product_id (FK)`, `created_at` (Composite PK).

### 1.4 Orders, Payments, Courier & Returns
- **`orders`**: `id (uuid PK)`, `order_number (unique e.g. 'ORD-20261125-1001')`, `user_id (FK)`, `shipping_address (jsonb snapshot)`, `subtotal (numeric)`, `shipping_fee (numeric)`, `discount_amount (numeric)`, `coins_used (int default 0)`, `advance_paid_amount (numeric default 0)`, `due_cod_amount (numeric default 0)`, `total_amount (numeric)`, `voucher_code (nullable)`, `payment_method ('cod'|'cod_partial_advance'|'bkash'|'nagad'|'sslcommerz'|'manual_mfs')`, `payment_status ('unpaid'|'partial_paid'|'paid'|'failed'|'refunded')`, `order_status ('pending'|'confirmed'|'packed'|'shipped'|'delivered'|'cancelled'|'returned')`, `risk_score (int default 0)`, `created_at`, `updated_at`.
- **`order_items`**: `id (uuid PK)`, `order_id (FK)`, `product_id (FK)`, `variant_id (FK nullable)`, `title_snapshot`, `variant_snapshot`, `image_snapshot`, `unit_price (numeric)`, `quantity (int)`.
- **`payment_transactions`**: `id (uuid PK)`, `order_id (FK)`, `gateway ('bkash'|'nagad'|'sslcommerz'|'manual_mfs'|'cod')`, `trx_id (unique nullable)`, `sender_number (nullable)`, `amount (numeric)`, `status ('pending'|'verified'|'rejected'|'failed')`, `gateway_raw_response (jsonb)`, `verified_by (FK nullable)`, `created_at`.
- **`courier_bookings`**: `id (uuid PK)`, `order_id (FK unique)`, `courier_name ('steadfast'|'pathao'|'redx'|'custom')`, `consignment_id`, `tracking_code`, `cod_amount (numeric)`, `courier_status`, `label_url`, `booked_by (FK)`, `created_at`, `updated_at`.
- **`order_status_history`**: `id (uuid PK)`, `order_id (FK)`, `status`, `note`, `changed_by (FK user_id)`, `created_at`.
- **`returns_refunds`**: `id (uuid PK)`, `order_id (FK)`, `user_id (FK)`, `reason`, `description`, `evidence_urls (jsonb)`, `status ('requested'|'approved'|'rejected'|'refunded')`, `admin_note`, `created_at`.

### 1.5 Reviews, Q&A, Chat & Notifications
- **`reviews`**: `id (uuid PK)`, `product_id (FK)`, `user_id (FK)`, `order_item_id (FK)`, `rating (int 1..5)`, `comment (text)`, `images (jsonb)`, `admin_reply (text nullable)`, `is_approved (bool default true)`, `helpful_count (int default 0)`, `created_at`.
- **`product_questions`**: `id (uuid PK)`, `product_id (FK)`, `user_id (FK)`, `question (text)`, `answer (text nullable)`, `answered_by (FK nullable)`, `answered_at`, `created_at`.
- **`chat_conversations`**: `id (uuid PK)`, `customer_id (FK)`, `assigned_admin_id (FK nullable)`, `last_message`, `last_message_at`.
- **`chat_messages`**: `id (uuid PK)`, `conversation_id (FK)`, `sender_id (FK)`, `message (text)`, `attachment_url (nullable)`, `product_id (FK nullable)`, `is_read (bool default false)`, `created_at`.
- **`notifications`**: `id (uuid PK)`, `user_id (FK)`, `title`, `body`, `link`, `channel ('in_app'|'push'|'email')`, `is_read (bool default false)`, `created_at`.
- **`broadcast_campaigns`**: `id (uuid PK)`, `title`, `body`, `target_audience ('all_customers'|'selected_customers'|'admins')`, `channels (jsonb ['in_app','push','email'])`, `sent_count (int)`, `sent_by (FK)`, `created_at`.
- **`email_providers`**: `id (uuid PK)`, `label`, `provider_type ('brevo'|'gmail_smtp'|'resend'|'custom_smtp')`, `credentials_encrypted (text)`, `sender_name`, `sender_email`, `daily_limit (int)`, `sent_today (int default 0)`, `last_reset_date (date)`, `priority (int)`, `is_active (bool)`.
- **`email_templates`**: `key (PK e.g. 'signup_otp'|'forgot_password_otp'|'order_update')`, `subject`, `body_html`, `updated_at`.
- **`otp_codes`**: `id (uuid PK)`, `email (text indexed)`, `code_hash (text)`, `purpose ('signup'|'forgot_password'|'admin_2fa')`, `pending_payload (jsonb nullable — stores name & password_hash until signup OTP verified)`, `attempts (int default 0)`, `expires_at (timestamptz)`, `used_at (timestamptz nullable)`, `created_at`.

### 1.6 White-Label CMS, Infrastructure, Multi-DB & Multi-Storage
- **`site_settings`**: `key (PK text)`, `value (jsonb)`, `updated_at`.
- **`cms_banners`**: `id (uuid PK)`, `placement ('hero'|'shortcut'|'mall'|'popup')`, `title`, `image_desktop_url`, `image_mobile_url`, `link_url`, `sort_order`, `starts_at`, `ends_at`, `is_active`.
- **`cms_pages`**: `slug (PK)`, `title_en`, `title_bn`, `content_html`, `is_published`, `updated_at`.
- **`delivery_zones`**: `id (uuid PK)`, `division`, `district`, `area`, `base_fee (numeric)`, `per_kg_fee (numeric)`, `cod_available (bool)`, `estimated_days (text)`.
- **`storage_providers`**: `id (uuid PK)`, `label`, `provider_type ('r2'|'b2'|'s3'|'cloudinary'|'imagekit')`, `credentials_encrypted (text)`, `public_base_url`, `role ('primary'|'overflow'|'backup_mirror')`, `usage_limit_mb (int nullable)`, `used_mb (numeric default 0)`, `is_active (bool)`, `last_tested_at`.
- **`db_nodes`**: `id (uuid PK)`, `label`, `connection_url_encrypted (text)`, `role ('primary'|'mirror')`, `health_status ('healthy'|'degraded'|'offline')`, `last_heartbeat_at`, `lag_ms (int)`, `is_active (bool)`.
- **`outbox_replication_queue`**: `id (bigserial PK)`, `table_name`, `record_id`, `operation ('INSERT'|'UPDATE'|'DELETE')`, `payload (jsonb)`, `target_node_id (FK)`, `status ('pending'|'synced'|'failed')`, `retry_count (int)`, `created_at`.
- **`audit_logs`**: `id (uuid PK)`, `actor_id (FK)`, `action`, `entity_type`, `entity_id`, `metadata (jsonb)`, `ip_address`, `created_at`.

---

## 2. Atomic Stock Locking (100,000 Concurrent Clicks vs 5 Stock)

When `POST /api/v1/orders` executes:
1. Open a single PostgreSQL `BEGIN` transaction.
2. For each checkout item (sorted by ID ascending to prevent deadlocks):
   ```sql
   UPDATE product_variants
   SET stock = stock - $1
   WHERE id = $2 AND stock >= $1
   RETURNING id, stock, price, discount_price;
   ```
   *(If no variant, run on `products.stock_total`.)*
3. If `rowCount === 0`, immediately `ROLLBACK` and return HTTP `409 Conflict` (`"Out of stock"`).
4. Server recalculates **all prices, discounts, voucher totals, and shipping fees from DB**—never trusting client totals.
5. `COMMIT` guarantees **0% overselling**.

---

## 3. Multi-Database Replication, Auto-Failover & 1-Click Export/Restore

1. **Primary + Mirror Replication:** Writes hit `Primary`, append to `outbox_replication_queue`, and async-sync to `Mirror` nodes within milliseconds. Reads use Cache + healthy nodes.
2. **Health Monitor & Auto-Failover:** Every 10s heartbeat; 3 consecutive failures auto-promote the healthiest `Mirror` to `Primary` with zero data loss.
3. **Zero-Downtime VPS Migration (`Sync & Promote`):** Add VPS Postgres URL → stream all data → catch up delta → flip Primary in `<1s`.
4. **Admin 1-Click Date-Range Export & Restore:** Export `All` | `7 Days` | `30 Days` | `Custom Date` as `.json.gz` directly to device, and 1-click Restore on any new host.
