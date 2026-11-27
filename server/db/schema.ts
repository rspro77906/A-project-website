import crypto from 'crypto';
import { hashPassword } from '../crypto.ts';
import { db } from './manager.ts';

export async function runMigrations(): Promise<void> {
  await db.execRaw(`
    -- 1.1 Users, Admin RBAC & Addresses
    CREATE TABLE IF NOT EXISTS admin_roles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE,
      phone TEXT UNIQUE,
      password_hash TEXT,
      avatar_url TEXT,
      role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin', 'sub_admin')),
      admin_role_id TEXT REFERENCES admin_roles(id) ON DELETE SET NULL,
      two_fa_enabled BOOLEAN NOT NULL DEFAULT false,
      two_fa_secret_encrypted TEXT,
      coins_balance INTEGER NOT NULL DEFAULT 0,
      is_verified BOOLEAN NOT NULL DEFAULT false,
      is_banned BOOLEAN NOT NULL DEFAULT false,
      ban_reason TEXT,
      failed_login_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TIMESTAMPTZ,
      oauth_provider TEXT,
      oauth_id TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS addresses (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      division TEXT NOT NULL,
      district TEXT NOT NULL,
      area TEXT NOT NULL,
      street_address TEXT NOT NULL,
      label TEXT NOT NULL DEFAULT 'home' CHECK (label IN ('home', 'office')),
      is_default BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS security_blocks (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK (type IN ('ip', 'phone', 'email')),
      value TEXT NOT NULL UNIQUE,
      reason TEXT,
      blocked_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      expires_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    -- 1.2 Categories, Brands, Attributes & Products
    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      parent_id TEXT REFERENCES categories(id) ON DELETE CASCADE,
      name_en TEXT NOT NULL,
      name_bn TEXT NOT NULL DEFAULT '',
      slug TEXT NOT NULL UNIQUE,
      icon_url TEXT,
      image_url TEXT,
      seo_description_html TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT true
    );

    CREATE TABLE IF NOT EXISTS brands (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      logo_url TEXT,
      is_official BOOLEAN NOT NULL DEFAULT false,
      is_active BOOLEAN NOT NULL DEFAULT true
    );

    CREATE TABLE IF NOT EXISTS category_attributes (
      id TEXT PRIMARY KEY,
      category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
      name_en TEXT NOT NULL,
      name_bn TEXT NOT NULL DEFAULT '',
      input_type TEXT NOT NULL DEFAULT 'select' CHECK (input_type IN ('select', 'multiselect', 'text', 'boolean')),
      options JSONB NOT NULL DEFAULT '[]'::jsonb,
      is_filterable BOOLEAN NOT NULL DEFAULT true
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      brand_id TEXT REFERENCES brands(id) ON DELETE SET NULL,
      title_en TEXT NOT NULL,
      title_bn TEXT NOT NULL DEFAULT '',
      slug TEXT NOT NULL UNIQUE,
      search_keywords TEXT DEFAULT '',
      short_highlights TEXT DEFAULT '',
      description_html TEXT DEFAULT '',
      specifications JSONB NOT NULL DEFAULT '[]'::jsonb,
      attribute_values JSONB NOT NULL DEFAULT '{}'::jsonb,
      base_price NUMERIC(12,2) NOT NULL,
      discount_price NUMERIC(12,2),
      discount_pct INTEGER NOT NULL DEFAULT 0,
      stock_total INTEGER NOT NULL DEFAULT 0,
      sold_count INTEGER NOT NULL DEFAULT 0,
      rating_avg NUMERIC(3,2) NOT NULL DEFAULT 0,
      rating_count INTEGER NOT NULL DEFAULT 0,
      warranty_type TEXT NOT NULL DEFAULT 'none' CHECK (warranty_type IN ('none', 'seller', 'brand', 'international')),
      warranty_period TEXT DEFAULT '',
      return_days INTEGER NOT NULL DEFAULT 7,
      is_cod_available BOOLEAN NOT NULL DEFAULT true,
      is_free_delivery BOOLEAN NOT NULL DEFAULT false,
      is_mall BOOLEAN NOT NULL DEFAULT false,
      is_choice BOOLEAN NOT NULL DEFAULT false,
      status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'archived')),
      shipped_from TEXT NOT NULL DEFAULT 'Dhaka',
      weight_grams INTEGER NOT NULL DEFAULT 500,
      search_vector TSVECTOR,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_products_search_vector ON products USING GIN (search_vector);
    CREATE INDEX IF NOT EXISTS idx_products_attribute_values ON products USING GIN (attribute_values);
    CREATE INDEX IF NOT EXISTS idx_products_status_cat ON products (status, category_id);

    CREATE TABLE IF NOT EXISTS product_variants (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      sku TEXT NOT NULL UNIQUE,
      variant_name TEXT NOT NULL,
      attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
      price NUMERIC(12,2) NOT NULL,
      discount_price NUMERIC(12,2),
      stock INTEGER NOT NULL DEFAULT 0,
      image_url TEXT,
      is_active BOOLEAN NOT NULL DEFAULT true
    );

    CREATE TABLE IF NOT EXISTS storage_providers (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      provider_type TEXT NOT NULL CHECK (provider_type IN ('r2', 'b2', 's3', 'cloudinary', 'imagekit')),
      credentials_encrypted TEXT NOT NULL,
      public_base_url TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'primary' CHECK (role IN ('primary', 'overflow', 'backup_mirror')),
      usage_limit_mb INTEGER,
      used_mb NUMERIC(12,2) NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT true,
      last_tested_at TIMESTAMPTZ
    );

    CREATE TABLE IF NOT EXISTS product_images (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      primary_url TEXT NOT NULL,
      backup_url TEXT,
      storage_provider_id TEXT REFERENCES storage_providers(id) ON DELETE SET NULL,
      backup_provider_id TEXT REFERENCES storage_providers(id) ON DELETE SET NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_primary BOOLEAN NOT NULL DEFAULT false
    );

    -- 1.3 Flash Sales, Vouchers, Cart & Wishlist
    CREATE TABLE IF NOT EXISTS flash_sales (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      start_time TIMESTAMPTZ NOT NULL,
      end_time TIMESTAMPTZ NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT true
    );

    CREATE TABLE IF NOT EXISTS flash_sale_items (
      id TEXT PRIMARY KEY,
      flash_sale_id TEXT NOT NULL REFERENCES flash_sales(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      variant_id TEXT REFERENCES product_variants(id) ON DELETE SET NULL,
      flash_price NUMERIC(12,2) NOT NULL,
      stock_limit INTEGER NOT NULL,
      sold_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS vouchers (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL CHECK (type IN ('percent', 'fixed', 'free_shipping')),
      value NUMERIC(12,2) NOT NULL DEFAULT 0,
      min_spend NUMERIC(12,2) NOT NULL DEFAULT 0,
      max_discount NUMERIC(12,2),
      usage_limit INTEGER NOT NULL DEFAULT 100,
      used_count INTEGER NOT NULL DEFAULT 0,
      per_user_limit INTEGER NOT NULL DEFAULT 1,
      starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT true,
      applicable_product_ids JSONB NOT NULL DEFAULT '[]'::jsonb
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      variant_id TEXT REFERENCES product_variants(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
      is_selected BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS wishlists (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, product_id)
    );

    -- 1.4 Orders, Payments, Courier & Returns
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      shipping_address JSONB NOT NULL,
      subtotal NUMERIC(12,2) NOT NULL,
      shipping_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
      discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
      coins_used INTEGER NOT NULL DEFAULT 0,
      advance_paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
      due_cod_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
      total_amount NUMERIC(12,2) NOT NULL,
      voucher_code TEXT,
      payment_method TEXT NOT NULL CHECK (payment_method IN ('cod', 'cod_partial_advance', 'bkash', 'nagad', 'sslcommerz', 'manual_mfs')),
      payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'partial_paid', 'paid', 'failed', 'refunded')),
      order_status TEXT NOT NULL DEFAULT 'pending' CHECK (order_status IN ('pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled', 'returned')),
      risk_score INTEGER NOT NULL DEFAULT 0,
      customer_ip TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
      variant_id TEXT REFERENCES product_variants(id) ON DELETE SET NULL,
      title_snapshot TEXT NOT NULL,
      variant_snapshot TEXT,
      image_snapshot TEXT,
      unit_price NUMERIC(12,2) NOT NULL,
      quantity INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_transactions (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      gateway TEXT NOT NULL CHECK (gateway IN ('bkash', 'nagad', 'sslcommerz', 'manual_mfs', 'cod')),
      trx_id TEXT UNIQUE,
      sender_number TEXT,
      amount NUMERIC(12,2) NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected', 'failed')),
      gateway_raw_response JSONB NOT NULL DEFAULT '{}'::jsonb,
      verified_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS courier_bookings (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
      courier_name TEXT NOT NULL CHECK (courier_name IN ('steadfast', 'pathao', 'redx', 'custom')),
      consignment_id TEXT,
      tracking_code TEXT,
      cod_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
      courier_status TEXT NOT NULL DEFAULT 'booked',
      label_url TEXT,
      booked_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS order_status_history (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      note TEXT,
      changed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS returns_refunds (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      description TEXT,
      evidence_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
      status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'rejected', 'refunded')),
      admin_note TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    -- 1.5 Reviews, Q&A, Chat & Notifications
    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      order_item_id TEXT REFERENCES order_items(id) ON DELETE SET NULL,
      rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
      comment TEXT NOT NULL,
      images JSONB NOT NULL DEFAULT '[]'::jsonb,
      admin_reply TEXT,
      is_approved BOOLEAN NOT NULL DEFAULT true,
      helpful_count INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS product_questions (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      question TEXT NOT NULL,
      answer TEXT,
      answered_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      answered_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS chat_conversations (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      assigned_admin_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      last_message TEXT DEFAULT '',
      last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
      sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      message TEXT NOT NULL,
      attachment_url TEXT,
      product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
      is_read BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      link TEXT,
      channel TEXT NOT NULL DEFAULT 'in_app' CHECK (channel IN ('in_app', 'push', 'email')),
      is_read BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL UNIQUE,
      keys_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS broadcast_campaigns (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      image_url TEXT,
      link TEXT,
      target_audience TEXT NOT NULL CHECK (target_audience IN ('all_customers', 'selected_customers', 'admins')),
      channels JSONB NOT NULL DEFAULT '["in_app"]'::jsonb,
      sent_count INTEGER NOT NULL DEFAULT 0,
      sent_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS email_providers (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      provider_type TEXT NOT NULL CHECK (provider_type IN ('brevo', 'gmail_smtp', 'resend', 'custom_smtp')),
      credentials_encrypted TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      sender_email TEXT NOT NULL,
      daily_limit INTEGER NOT NULL DEFAULT 300,
      sent_today INTEGER NOT NULL DEFAULT 0,
      last_reset_date DATE NOT NULL DEFAULT CURRENT_DATE,
      priority INTEGER NOT NULL DEFAULT 1,
      is_active BOOLEAN NOT NULL DEFAULT true
    );

    CREATE TABLE IF NOT EXISTS email_templates (
      key TEXT PRIMARY KEY,
      subject TEXT NOT NULL,
      body_html TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS otp_codes (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      purpose TEXT NOT NULL CHECK (purpose IN ('signup', 'forgot_password', 'admin_2fa')),
      pending_payload JSONB,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_otp_email_purpose ON otp_codes (email, purpose);

    -- 1.6 White-Label CMS, Infrastructure, Multi-DB & Audit
    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS cms_banners (
      id TEXT PRIMARY KEY,
      placement TEXT NOT NULL CHECK (placement IN ('hero', 'shortcut', 'promo_strip', 'mall', 'popup')),
      title TEXT NOT NULL,
      subtitle TEXT,
      image_desktop_url TEXT NOT NULL,
      image_mobile_url TEXT,
      backup_url TEXT,
      link_url TEXT DEFAULT '/catalog',
      product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      starts_at TIMESTAMPTZ,
      ends_at TIMESTAMPTZ,
      is_active BOOLEAN NOT NULL DEFAULT true
    );

    ALTER TABLE cms_banners DROP CONSTRAINT IF EXISTS cms_banners_placement_check;
    ALTER TABLE cms_banners ADD CONSTRAINT cms_banners_placement_check
      CHECK (placement IN ('hero', 'shortcut', 'promo_strip', 'mall', 'popup'));
    ALTER TABLE cms_banners ADD COLUMN IF NOT EXISTS product_id TEXT;

    CREATE TABLE IF NOT EXISTS cms_popups (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      subtitle TEXT DEFAULT '',
      badge_text TEXT DEFAULT '',
      cta_text TEXT DEFAULT 'Shop Offer',
      image_url TEXT DEFAULT '',
      backup_url TEXT,
      visual_style TEXT NOT NULL DEFAULT 'offer_card',
      size TEXT NOT NULL DEFAULT 'md',
      position TEXT NOT NULL DEFAULT 'center',
      display_page TEXT NOT NULL DEFAULT 'all',
      is_live_style BOOLEAN NOT NULL DEFAULT false,
      show_email_input BOOLEAN NOT NULL DEFAULT false,
      contact_email TEXT DEFAULT '',
      discount_type TEXT NOT NULL DEFAULT 'none' CHECK (discount_type IN ('none', 'percent', 'fixed')),
      discount_value NUMERIC(12,2) NOT NULL DEFAULT 0,
      auto_voucher_code TEXT DEFAULT '',
      product_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
      trigger_delay_sec INTEGER NOT NULL DEFAULT 3,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT true,
      animation_style TEXT NOT NULL DEFAULT 'slide_bounce',
      frequency_cap TEXT NOT NULL DEFAULT 'every_load',
      primary_product_id TEXT,
      popup_shape TEXT NOT NULL DEFAULT 'card',
      display_duration_sec INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    ALTER TABLE cms_popups ADD COLUMN IF NOT EXISTS animation_style TEXT NOT NULL DEFAULT 'slide_bounce';
    ALTER TABLE cms_popups ADD COLUMN IF NOT EXISTS frequency_cap TEXT NOT NULL DEFAULT 'every_load';
    ALTER TABLE cms_popups ADD COLUMN IF NOT EXISTS primary_product_id TEXT;
    ALTER TABLE cms_popups ADD COLUMN IF NOT EXISTS popup_shape TEXT NOT NULL DEFAULT 'card';
    ALTER TABLE cms_popups ADD COLUMN IF NOT EXISTS display_duration_sec INTEGER NOT NULL DEFAULT 0;

    -- Product Return Policy & Courier Payer
    ALTER TABLE products ADD COLUMN IF NOT EXISTS is_returnable BOOLEAN NOT NULL DEFAULT true;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS return_shipping_payer TEXT NOT NULL DEFAULT 'customer';
    ALTER TABLE products ADD COLUMN IF NOT EXISTS return_instructions TEXT DEFAULT '';

    -- Returns & Refunds Details
    ALTER TABLE returns_refunds ADD COLUMN IF NOT EXISTS order_number TEXT;
    ALTER TABLE returns_refunds ADD COLUMN IF NOT EXISTS customer_name TEXT;
    ALTER TABLE returns_refunds ADD COLUMN IF NOT EXISTS customer_phone TEXT;
    ALTER TABLE returns_refunds ADD COLUMN IF NOT EXISTS refund_method TEXT DEFAULT 'bkash';
    ALTER TABLE returns_refunds ADD COLUMN IF NOT EXISTS refund_account_number TEXT DEFAULT '';
    ALTER TABLE returns_refunds ADD COLUMN IF NOT EXISTS return_courier_name TEXT DEFAULT '';
    ALTER TABLE returns_refunds ADD COLUMN IF NOT EXISTS return_tracking_number TEXT DEFAULT '';
    ALTER TABLE returns_refunds ADD COLUMN IF NOT EXISTS shipping_payer TEXT DEFAULT 'customer';
    ALTER TABLE returns_refunds ADD COLUMN IF NOT EXISTS return_warehouse_address TEXT DEFAULT '';
    ALTER TABLE returns_refunds ALTER COLUMN user_id DROP NOT NULL;

    -- Vouchers Free Gift & Limits
    ALTER TABLE vouchers DROP CONSTRAINT IF EXISTS vouchers_type_check;
    ALTER TABLE vouchers ADD CONSTRAINT vouchers_type_check CHECK (type IN ('percent', 'fixed', 'free_shipping', 'free_gift'));
    ALTER TABLE vouchers ADD COLUMN IF NOT EXISTS free_gift_product_id TEXT;
    ALTER TABLE vouchers ADD COLUMN IF NOT EXISTS required_product_id TEXT;
    ALTER TABLE vouchers ADD COLUMN IF NOT EXISTS gift_product_title TEXT;

    -- Order Items Free Gift Flag
    ALTER TABLE order_items ADD COLUMN IF NOT EXISTS is_free_gift BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE order_items ADD COLUMN IF NOT EXISTS gift_note TEXT;

    -- Broadcast Campaigns Attached Coupon / BOGO Offer
    ALTER TABLE broadcast_campaigns ADD COLUMN IF NOT EXISTS coupon_code TEXT;
    ALTER TABLE broadcast_campaigns ADD COLUMN IF NOT EXISTS coupon_discount_type TEXT;
    ALTER TABLE broadcast_campaigns ADD COLUMN IF NOT EXISTS coupon_discount_value NUMERIC(12,2);
    ALTER TABLE broadcast_campaigns ADD COLUMN IF NOT EXISTS coupon_usage_limit INTEGER;
    ALTER TABLE broadcast_campaigns ADD COLUMN IF NOT EXISTS required_product_id TEXT;
    ALTER TABLE broadcast_campaigns ADD COLUMN IF NOT EXISTS free_gift_product_id TEXT;
    ALTER TABLE broadcast_campaigns ADD COLUMN IF NOT EXISTS target_product_ids JSONB DEFAULT '[]'::jsonb;

    CREATE TABLE IF NOT EXISTS popup_leads (
      id TEXT PRIMARY KEY,
      popup_id TEXT REFERENCES cms_popups(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS cms_pages (
      slug TEXT PRIMARY KEY,
      title_en TEXT NOT NULL,
      title_bn TEXT NOT NULL,
      content_html TEXT NOT NULL,
      is_published BOOLEAN NOT NULL DEFAULT true,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS delivery_zones (
      id TEXT PRIMARY KEY,
      division TEXT NOT NULL,
      district TEXT NOT NULL,
      area TEXT NOT NULL,
      base_fee NUMERIC(10,2) NOT NULL DEFAULT 60,
      per_kg_fee NUMERIC(10,2) NOT NULL DEFAULT 20,
      cod_available BOOLEAN NOT NULL DEFAULT true,
      estimated_days TEXT NOT NULL DEFAULT '2-3 Days'
    );

    CREATE TABLE IF NOT EXISTS db_nodes (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      connection_url_encrypted TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'mirror' CHECK (role IN ('primary', 'mirror')),
      health_status TEXT NOT NULL DEFAULT 'healthy' CHECK (health_status IN ('healthy', 'degraded', 'offline')),
      last_heartbeat_at TIMESTAMPTZ,
      lag_ms INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT true
    );

    CREATE TABLE IF NOT EXISTS outbox_replication_queue (
      id BIGSERIAL PRIMARY KEY,
      table_name TEXT NOT NULL,
      record_id TEXT NOT NULL,
      operation TEXT NOT NULL CHECK (operation IN ('INSERT', 'UPDATE', 'DELETE')),
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      target_node_id TEXT REFERENCES db_nodes(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'synced', 'failed')),
      retry_count INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      ip_address TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await seedSystemDefaults();
}

async function seedSystemDefaults(): Promise<void> {
  const defaultSettings: Record<string, unknown> = {
    store_identity: {
      site_name: 'My Store',
      tagline: 'Trusted Online Marketplace',
      currency_symbol: '৳',
      currency_code: 'BDT',
      default_language: 'en',
      support_email: '',
      support_phone: '',
      logo_url: '',
      logo_dark_url: '',
      favicon_url: '/icon.svg',
      pwa_icon_192: '/pwa-192x192.png',
      pwa_icon_512: '/pwa-512x512.png',
      dbid_number: '',
      copyright_text: 'All Rights Reserved.',
      social_links: { facebook: '', youtube: '', twitter: '', instagram: '' },
    },
    theme_config: {
      color_preset: 'Daraz Orange',
      brand_primary: '#f85606',
      brand_primary_hover: '#d94802',
      brand_secondary: '#2abbe8',
      brand_secondary_hover: '#1da3ce',
      bg_canvas: '#f5f5f5',
      bg_surface: '#ffffff',
      bg_footer: '#f4f4f6',
      admin_sidebar_bg: '#0f172a',
      border_radius_style: 'classic',
      card_shadow: 'subtle',
      header_style: 'classic_sticky',
      product_card_style: 'daraz_classic',
      desktop_grid_cols: 6,
      font_family: 'Plus Jakarta Sans',
    },
    icon_overrides: {},
    homepage_sections: [
      { key: 'hero', label: 'Hero & Category Sidebar', enabled: true },
      { key: 'shortcuts', label: 'Campaign & Service Shortcuts', enabled: true },
      { key: 'flash_sale', label: 'Flash Sale', enabled: true },
      { key: 'mall_strip', label: 'Official Brands / Mall', enabled: true },
      { key: 'categories', label: 'Categories Grid', enabled: true },
      { key: 'just_for_you', label: 'Just For You', enabled: true },
      { key: 'recently_viewed', label: 'Recently Viewed', enabled: true },
    ],
    footer_config: {
      customer_care: [
        { label: 'Help Center', url: '/page/help-center' },
        { label: 'How to Buy', url: '/page/how-to-buy' },
        { label: 'Returns & Refunds', url: '/page/return-policy' },
        { label: 'Track Your Order', url: '/track-order' },
      ],
      about_links: [
        { label: 'About Us', url: '/page/about-us' },
        { label: 'Terms & Conditions', url: '/page/terms' },
        { label: 'Privacy Policy', url: '/page/privacy-policy' },
      ],
      payment_badges: ['COD', 'bKash', 'Nagad', 'Rocket', 'Visa', 'Mastercard', 'Amex'],
    },
    loyalty_config: {
      coins_per_100_bdt: 1,
      bdt_per_coin_redeem: 1,
      max_coins_percent_per_order: 20,
    },
    payment_config: {
      cod_enabled: true,
      cod_partial_advance_enabled: false,
      cod_advance_mode: 'high_risk_only',
      cod_advance_flat_amount: 100,
      bkash_enabled: false,
      nagad_enabled: false,
      sslcommerz_enabled: false,
      manual_mfs_enabled: true,
      manual_mfs_accounts: [],
    },
    courier_config: {
      default_courier: 'steadfast',
      pickup_address: '',
      pickup_phone: '',
      steadfast_enabled: false,
      pathao_enabled: false,
      redx_enabled: false,
    },
    auth_security_config: {
      google_oauth_enabled: false,
      google_client_id: '',
      email_otp_signup_required: true,
      turnstile_enabled: false,
      turnstile_site_key: '',
      max_cod_orders_per_hour: 3,
      high_risk_return_threshold: 2,
      force_admin_2fa: true,
    },
    delivery_config: {
      structured_location_enabled: true,
    },
  };

  for (const [key, val] of Object.entries(defaultSettings)) {
    await db.query(
      `INSERT INTO site_settings (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO NOTHING`,
      [key, JSON.stringify(val)]
    );
  }

  const defaultTemplates = [
    {
      key: 'signup_otp',
      subject: '{{company_name}} — Verify Your Account ({{otp_code}})',
      body_html: `<div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #eee;border-radius:8px;">
        <h2 style="color:#f85606;margin:0 0 12px;">{{company_name}}</h2>
        <p>Hello {{user_name}},</p>
        <p>Your account verification code is:</p>
        <div style="font-size:28px;font-weight:bold;letter-spacing:6px;padding:14px;background:#f5f5f5;text-align:center;border-radius:6px;margin:16px 0;">{{otp_code}}</div>
        <p style="color:#666;font-size:13px;">This code expires in {{expire_minutes}} minutes. Do not share it with anyone.</p>
      </div>`,
    },
    {
      key: 'forgot_password_otp',
      subject: '{{company_name}} — Password Reset Code ({{otp_code}})',
      body_html: `<div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #eee;border-radius:8px;">
        <h2 style="color:#f85606;margin:0 0 12px;">{{company_name}}</h2>
        <p>Hello {{user_name}},</p>
        <p>Use this 6-digit code to reset your password:</p>
        <div style="font-size:28px;font-weight:bold;letter-spacing:6px;padding:14px;background:#f5f5f5;text-align:center;border-radius:6px;margin:16px 0;">{{otp_code}}</div>
        <p style="color:#666;font-size:13px;">Valid for {{expire_minutes}} minutes.</p>
      </div>`,
    },
    {
      key: 'admin_2fa',
      subject: '{{company_name}} — Admin Security Verification ({{otp_code}})',
      body_html: `<div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #eee;border-radius:8px;">
        <h2 style="color:#0f172a;margin:0 0 12px;">{{company_name}} Admin Portal</h2>
        <p>Your 2FA verification code:</p>
        <div style="font-size:28px;font-weight:bold;letter-spacing:6px;padding:14px;background:#f8fafc;text-align:center;border-radius:6px;margin:16px 0;">{{otp_code}}</div>
        <p style="color:#666;font-size:13px;">Expires in {{expire_minutes}} minutes.</p>
      </div>`,
    },
    {
      key: 'order_update',
      subject: '{{company_name}} — Order {{order_number}} is now {{order_status}}',
      body_html: `<div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #eee;border-radius:8px;">
        <h2 style="color:#f85606;margin:0 0 12px;">{{company_name}}</h2>
        <p>Hello {{user_name}},</p>
        <p>Your order <strong>{{order_number}}</strong> status has been updated to: <strong>{{order_status}}</strong>.</p>
        <p><a href="{{tracking_url}}" style="display:inline-block;padding:10px 18px;background:#f85606;color:#fff;text-decoration:none;border-radius:4px;">Track Order</a></p>
      </div>`,
    },
  ];

  for (const tpl of defaultTemplates) {
    await db.query(
      `INSERT INTO email_templates (key, subject, body_html) VALUES ($1, $2, $3) ON CONFLICT (key) DO NOTHING`,
      [tpl.key, tpl.subject, tpl.body_html]
    );
  }

  const defaultPages = [
    {
      slug: 'terms',
      title_en: 'Terms & Conditions',
      title_bn: 'শর্তাবলী',
      content_html: '<h2>Terms & Conditions</h2><p>Welcome to our store. By placing an order, you agree to our verified delivery, payment, and return policies configured by the store administrator.</p>',
    },
    {
      slug: 'privacy-policy',
      title_en: 'Privacy Policy',
      title_bn: 'গোপনীয়তা নীতি',
      content_html: '<h2>Privacy Policy</h2><p>We protect customer personal data with encrypted storage and never sell customer records to third parties.</p>',
    },
    {
      slug: 'return-policy',
      title_en: 'Returns & Refunds Policy',
      title_bn: 'রিটার্ন ও রিফান্ড নীতি',
      content_html: '<h2>Returns & Refunds</h2><p>Eligible items may be returned within the product return window with photographic evidence submitted from your Account Orders page.</p>',
    },
    {
      slug: 'about-us',
      title_en: 'About Us',
      title_bn: 'আমাদের সম্পর্কে',
      content_html: '<h2>About Our Store</h2><p>Direct single-owner online storefront offering curated products with fast nationwide delivery.</p>',
    },
    {
      slug: 'how-to-buy',
      title_en: 'How to Buy',
      title_bn: 'কীভাবে কিনবেন',
      content_html: '<h2>How to Buy</h2><ol><li>Browse or search for products.</li><li>Select your preferred variant and click Add to Cart or Buy Now.</li><li>Enter your shipping address, select payment method, and confirm your order.</li></ol>',
    },
    {
      slug: 'help-center',
      title_en: 'Help Center',
      title_bn: 'সহায়তা কেন্দ্র',
      content_html: '<h2>Help Center</h2><p>Need assistance with an order? Use our Live Messages chat widget or Track Order page anytime.</p>',
    },
  ];

  for (const page of defaultPages) {
    await db.query(
      `INSERT INTO cms_pages (slug, title_en, title_bn, content_html) VALUES ($1, $2, $3, $4) ON CONFLICT (slug) DO NOTHING`,
      [page.slug, page.title_en, page.title_bn, page.content_html]
    );
  }

  // Seed standard Bangladesh Division -> District -> Area delivery zones if empty
  const zoneCount = await db.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM delivery_zones`);
  if (Number(zoneCount.rows[0]?.cnt || 0) === 0) {
    const zones = [
      ['dz-dhk-1', 'Dhaka', 'Dhaka Metro', 'Dhanmondi', 60, 20, true, '1-2 Days'],
      ['dz-dhk-2', 'Dhaka', 'Dhaka Metro', 'Mirpur', 60, 20, true, '1-2 Days'],
      ['dz-dhk-3', 'Dhaka', 'Dhaka Metro', 'Uttara', 60, 20, true, '1-2 Days'],
      ['dz-dhk-4', 'Dhaka', 'Dhaka Metro', 'Gulshan / Banani', 60, 20, true, '1-2 Days'],
      ['dz-dhk-5', 'Dhaka', 'Dhaka Suburbs', 'Savar / Gazipur / Narayanganj', 90, 25, true, '2-3 Days'],
      ['dz-ctg-1', 'Chattogram', 'Chattogram City', 'GEC / Agrabad / Nasirabad', 120, 30, true, '2-4 Days'],
      ['dz-syl-1', 'Sylhet', 'Sylhet Sadar', 'Zindabazar / Amberkhana', 120, 30, true, '3-4 Days'],
      ['dz-raj-1', 'Rajshahi', 'Rajshahi Sadar', 'Shaheb Bazar', 120, 30, true, '3-4 Days'],
      ['dz-khl-1', 'Khulna', 'Khulna Sadar', 'Shib Bari', 120, 30, true, '3-4 Days'],
      ['dz-bar-1', 'Barishal', 'Barishal Sadar', 'Sadar Road', 130, 30, true, '3-5 Days'],
      ['dz-rng-1', 'Rangpur', 'Rangpur Sadar', 'Jahaj Company More', 130, 30, true, '3-5 Days'],
      ['dz-mym-1', 'Mymensingh', 'Mymensingh Sadar', 'Ganginar Par', 110, 25, true, '2-4 Days'],
    ];
    for (const z of zones) {
      await db.query(
        `INSERT INTO delivery_zones (id, division, district, area, base_fee, per_kg_fee, cod_available, estimated_days)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT DO NOTHING`,
        z
      );
    }
  }

  // Ensure newer columns exist on pre-existing databases
  await db.query(`ALTER TABLE vouchers ADD COLUMN IF NOT EXISTS applicable_product_ids JSONB NOT NULL DEFAULT '[]'::jsonb;`);
  await db.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS search_keywords TEXT DEFAULT '';`);

  // Remove legacy .test demo admin account if it has no orders
  await db.query(
    `DELETE FROM users WHERE email = 'admin@bazarbd.test' AND NOT EXISTS (SELECT 1 FROM orders WHERE user_id = users.id)`
  );

  // Provision real owner Super Admin account (only creates or promotes if not already an admin)
  const adminPassHash = await hashPassword('BazarAdmin#2026');
  await db.query(
    `INSERT INTO users (id, name, email, password_hash, role, two_fa_enabled, is_verified, failed_login_attempts, locked_until)
     VALUES ($1, $2, $3, $4, 'admin', false, true, 0, NULL)
     ON CONFLICT (email) DO UPDATE SET
       password_hash = CASE WHEN users.role <> 'admin' THEN EXCLUDED.password_hash ELSE users.password_hash END,
       role = 'admin',
       is_verified = true,
       failed_login_attempts = 0,
       locked_until = NULL`,
    [crypto.randomUUID(), 'Store Owner', 'rspro772@gmail.com', adminPassHash]
  );
}
