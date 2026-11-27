import crypto from 'crypto';
import { Router } from 'express';
import { appCache } from '../cache.ts';
import { db } from '../db/manager.ts';
import { getVapidPublicKey } from '../realtime/push.ts';
import { rateLimit } from '../security/middleware.ts';

const router = Router();

router.get('/bootstrap', async (_req, res) => {
  const cached = appCache.get<Record<string, unknown>>('bootstrap');
  if (cached) return res.json(cached);

  const [settingsRes, categoriesRes, brandsRes, vapidPublicKey] = await Promise.all([
    db.query<{ key: string; value: unknown }>(
      `SELECT key, value FROM site_settings WHERE key IN (
        'store_identity', 'theme_config', 'icon_overrides', 'homepage_sections',
        'footer_config', 'payment_config', 'auth_security_config', 'loyalty_config', 'delivery_config'
      )`
    ),
    db.query(
      `SELECT id, parent_id, name_en, name_bn, slug, icon_url, image_url, sort_order
       FROM categories WHERE is_active = true ORDER BY sort_order ASC, name_en ASC`
    ),
    db.query(`SELECT id, name, slug, logo_url, is_official FROM brands WHERE is_active = true ORDER BY name ASC`),
    getVapidPublicKey().catch(() => ''),
  ]);

  const settingsMap: Record<string, unknown> = {};
  for (const row of settingsRes.rows) {
    settingsMap[row.key] = row.value;
  }

  // Strip any accidental secret fields from auth_security_config
  const authCfg = (settingsMap.auth_security_config as Record<string, unknown>) || {};
  settingsMap.auth_security_config = {
    google_oauth_enabled: Boolean(authCfg.google_oauth_enabled),
    google_client_id: String(authCfg.google_client_id || ''),
    email_otp_signup_required: authCfg.email_otp_signup_required !== false,
    turnstile_enabled: Boolean(authCfg.turnstile_enabled),
    turnstile_site_key: String(authCfg.turnstile_site_key || ''),
  };

  const payload = {
    settings: settingsMap,
    categories: categoriesRes.rows,
    brands: brandsRes.rows,
    vapidPublicKey,
  };
  appCache.set('bootstrap', payload, 120);
  res.json(payload);
});

router.get('/home', async (_req, res) => {
  const cached = appCache.get<Record<string, unknown>>('home');
  if (cached) return res.json(cached);

  const [bannersRes, flashRes, brandsRes, catsRes, productsRes] = await Promise.all([
    db.query(
      `SELECT cb.*, p.slug AS product_slug, p.title_en AS product_title
       FROM cms_banners cb
       LEFT JOIN products p ON p.id = cb.product_id
       WHERE cb.is_active = true AND (cb.starts_at IS NULL OR cb.starts_at <= NOW()) AND (cb.ends_at IS NULL OR cb.ends_at >= NOW())
       ORDER BY cb.sort_order ASC`
    ),
    db.query(
      `SELECT fs.id AS flash_sale_id, fs.title, fs.start_time, fs.end_time,
              fsi.id AS item_id, fsi.product_id, fsi.variant_id, fsi.flash_price, fsi.stock_limit, fsi.sold_count,
              p.id AS id, p.title_en, p.title_bn, p.slug, p.base_price, p.rating_avg, p.rating_count, p.is_mall, p.is_free_delivery,
              p.stock_total, p.is_choice, p.is_cod_available, p.shipped_from,
              (SELECT primary_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS primary_image,
              (SELECT backup_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS backup_image
       FROM flash_sales fs
       JOIN flash_sale_items fsi ON fsi.flash_sale_id = fs.id
       JOIN products p ON p.id = fsi.product_id
       WHERE fs.is_active = true AND fs.start_time <= NOW() AND fs.end_time >= NOW() AND p.status = 'published'
       ORDER BY fs.end_time ASC LIMIT 18`
    ),
    db.query(`SELECT id, name, slug, logo_url, is_official FROM brands WHERE is_active = true AND is_official = true ORDER BY name ASC LIMIT 12`),
    db.query(`SELECT id, parent_id, name_en, name_bn, slug, icon_url, image_url FROM categories WHERE is_active = true AND parent_id IS NULL ORDER BY sort_order ASC LIMIT 16`),
    db.query(
      `SELECT p.id, p.title_en, p.title_bn, p.slug, p.base_price, p.discount_price, p.discount_pct,
              p.stock_total, p.sold_count, p.rating_avg, p.rating_count, p.is_mall, p.is_choice,
              p.is_free_delivery, p.is_cod_available, p.shipped_from,
              (SELECT primary_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS primary_image,
              (SELECT backup_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS backup_image
       FROM products p
       WHERE p.status = 'published'
       ORDER BY p.sold_count DESC, p.created_at DESC
       LIMIT 24`
    ),
  ]);

  let activeFlashSale: Record<string, unknown> | null = null;
  if (flashRes.rows.length > 0) {
    const first = flashRes.rows[0] as Record<string, unknown>;
    activeFlashSale = {
      id: first.flash_sale_id,
      title: first.title,
      start_time: first.start_time,
      end_time: first.end_time,
      items: flashRes.rows,
    };
  }

  const payload = {
    banners: bannersRes.rows,
    flashSale: activeFlashSale,
    officialBrands: brandsRes.rows,
    topCategories: catsRes.rows,
    justForYou: productsRes.rows,
  };
  appCache.set('home', payload, 60);
  res.json(payload);
});

router.get('/search/suggest', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) {
    const hot = await db.query<{ title_en: string; slug: string }>(
      `SELECT title_en, slug FROM products WHERE status = 'published' ORDER BY sold_count DESC LIMIT 8`
    );
    return res.json({ suggestions: hot.rows });
  }
  const terms = q.split(/\s+/).filter(Boolean);
  const conds = [`status = 'published'`];
  const params: unknown[] = [];
  for (const term of terms) {
    params.push(`%${term}%`);
    const idx = params.length;
    conds.push(`(title_en ILIKE $${idx} OR title_bn ILIKE $${idx} OR search_keywords ILIKE $${idx} OR short_highlights ILIKE $${idx})`);
  }
  const rows = await db.query<{ id: string; title_en: string; slug: string; base_price: string; discount_price: string | null }>(
    `SELECT id, title_en, slug, base_price, discount_price
     FROM products
     WHERE ${conds.join(' AND ')}
     ORDER BY sold_count DESC LIMIT 8`,
    params
  );
  res.json({ suggestions: rows.rows });
});

router.get('/products', async (req, res) => {
  const q = String(req.query.q || '').trim();
  const categorySlug = String(req.query.category || '').trim();
  const brandSlug = String(req.query.brand || '').trim();
  const minPrice = req.query.min_price ? Number(req.query.min_price) : null;
  const maxPrice = req.query.max_price ? Number(req.query.max_price) : null;
  const rating = req.query.rating ? Number(req.query.rating) : null;
  const shippedFrom = String(req.query.shipped_from || '').trim();
  const mall = req.query.mall === 'true';
  const choice = req.query.choice === 'true';
  const freeDelivery = req.query.free_delivery === 'true';
  const cod = req.query.cod === 'true';
  const flashSaleOnly = req.query.flash_sale === 'true';
  const discountOnly = req.query.discount === 'true';
  const inStockOnly = req.query.in_stock === 'true';
  const sort = String(req.query.sort || 'best_match');
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(48, Math.max(1, Number(req.query.limit || 24)));
  const offset = (page - 1) * limit;

  const conds: string[] = [`p.status = 'published'`];
  const params: unknown[] = [];

  if (q) {
    const terms = q.split(/\s+/).filter(Boolean);
    for (const term of terms) {
      params.push(`%${term}%`);
      const idx = params.length;
      conds.push(`(p.title_en ILIKE $${idx} OR p.title_bn ILIKE $${idx} OR p.search_keywords ILIKE $${idx} OR p.short_highlights ILIKE $${idx})`);
    }
  }

  let matchedCategory: Record<string, unknown> | null = null;
  let categoryAttributes: Record<string, unknown>[] = [];

  if (categorySlug) {
    const catRes = await db.query<{ id: string; name_en: string; name_bn: string; slug: string; seo_description_html: string | null }>(
      `SELECT id, name_en, name_bn, slug, seo_description_html FROM categories WHERE slug = $1 LIMIT 1`,
      [categorySlug]
    );
    if (catRes.rows.length > 0) {
      matchedCategory = catRes.rows[0];
      // Include child categories up to 3 levels
      const allCats = await db.query<{ id: string; parent_id: string | null }>(`SELECT id, parent_id FROM categories`);
      const catIds = new Set<string>([catRes.rows[0].id]);
      let added = true;
      while (added) {
        added = false;
        for (const c of allCats.rows) {
          if (c.parent_id && catIds.has(c.parent_id) && !catIds.has(c.id)) {
            catIds.add(c.id);
            added = true;
          }
        }
      }
      params.push(Array.from(catIds));
      conds.push(`p.category_id = ANY($${params.length}::text[])`);

      const attrRes = await db.query(
        `SELECT id, name_en, name_bn, input_type, options FROM category_attributes WHERE category_id = $1 AND is_filterable = true`,
        [catRes.rows[0].id]
      );
      categoryAttributes = attrRes.rows;
    }
  }

  if (brandSlug) {
    const slugs = brandSlug.split(',').filter(Boolean);
    params.push(slugs);
    conds.push(`b.slug = ANY($${params.length}::text[])`);
  }
  if (minPrice !== null && !isNaN(minPrice)) {
    params.push(minPrice);
    conds.push(`COALESCE(p.discount_price, p.base_price) >= $${params.length}`);
  }
  if (maxPrice !== null && !isNaN(maxPrice)) {
    params.push(maxPrice);
    conds.push(`COALESCE(p.discount_price, p.base_price) <= $${params.length}`);
  }
  if (rating !== null && !isNaN(rating)) {
    params.push(rating);
    conds.push(`p.rating_avg >= $${params.length}`);
  }
  if (shippedFrom) {
    params.push(shippedFrom);
    conds.push(`p.shipped_from = $${params.length}`);
  }
  if (mall) conds.push(`p.is_mall = true`);
  if (choice) conds.push(`p.is_choice = true`);
  if (freeDelivery) conds.push(`p.is_free_delivery = true`);
  if (cod) conds.push(`p.is_cod_available = true`);
  if (flashSaleOnly) {
    conds.push(`EXISTS (SELECT 1 FROM flash_sale_items fsi JOIN flash_sales fs ON fs.id = fsi.flash_sale_id WHERE fsi.product_id = p.id AND fs.is_active = true AND fs.start_time <= NOW() AND fs.end_time >= NOW())`);
  }
  if (discountOnly) {
    conds.push(`((p.discount_price IS NOT NULL AND p.discount_price < p.base_price) OR p.discount_pct > 0 OR EXISTS (SELECT 1 FROM flash_sale_items fsi JOIN flash_sales fs ON fs.id = fsi.flash_sale_id WHERE fsi.product_id = p.id AND fs.is_active = true AND fs.start_time <= NOW() AND fs.end_time >= NOW()))`);
  }
  if (inStockOnly) {
    conds.push(`p.stock_total > 0`);
  }

  // Dynamic JSONB attributes filter (?attrs={"Color":"Black"})
  if (typeof req.query.attrs === 'string' && req.query.attrs.trim()) {
    try {
      const attrsObj = JSON.parse(req.query.attrs) as Record<string, string>;
      for (const [k, v] of Object.entries(attrsObj)) {
        if (v) {
          params.push(JSON.stringify({ [k]: v }));
          conds.push(`p.attribute_values @> $${params.length}::jsonb`);
        }
      }
    } catch {
      // Ignore malformed attrs JSON
    }
  }

  const orderBy =
    sort === 'price_asc'
      ? 'COALESCE(p.discount_price, p.base_price) ASC'
      : sort === 'price_desc'
      ? 'COALESCE(p.discount_price, p.base_price) DESC'
      : sort === 'top_sales'
      ? 'p.sold_count DESC'
      : sort === 'rating'
      ? 'p.rating_avg DESC, p.rating_count DESC'
      : sort === 'newest'
      ? 'p.created_at DESC'
      : 'p.sold_count DESC, p.rating_avg DESC';

  const whereClause = conds.join(' AND ');

  const countRes = await db.query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt FROM products p LEFT JOIN brands b ON b.id = p.brand_id WHERE ${whereClause}`,
    params
  );

  const listParams = [...params, limit, offset];
  const productsRes = await db.query(
    `SELECT p.id, p.title_en, p.title_bn, p.slug, p.base_price, p.discount_price, p.discount_pct,
            p.stock_total, p.sold_count, p.rating_avg, p.rating_count, p.is_mall, p.is_choice,
            p.is_free_delivery, p.is_cod_available, p.shipped_from,
            b.name AS brand_name, b.slug AS brand_slug,
            (SELECT primary_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS primary_image,
            (SELECT backup_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS backup_image
     FROM products p
     LEFT JOIN brands b ON b.id = p.brand_id
     WHERE ${whereClause}
     ORDER BY ${orderBy}
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  res.json({
    total: Number(countRes.rows[0]?.cnt || 0),
    page,
    limit,
    category: matchedCategory,
    categoryAttributes,
    items: productsRes.rows,
  });
});

router.get('/products/active-ids', async (_req, res) => {
  const rows = await db.query<{ id: string }>(`SELECT id FROM products WHERE status = 'published'`);
  res.json({ ids: rows.rows.map((r) => r.id) });
});

router.get('/products/:slug', async (req, res) => {
  const { slug } = req.params;
  const prodRes = await db.query(
    `SELECT p.*, c.name_en AS category_name_en, c.name_bn AS category_name_bn, c.slug AS category_slug,
            b.name AS brand_name, b.slug AS brand_slug, b.is_official AS brand_official
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     LEFT JOIN brands b ON b.id = p.brand_id
     WHERE p.slug = $1 OR p.id = $1 LIMIT 1`,
    [slug]
  );

  if (prodRes.rows.length === 0) {
    return res.status(404).json({ error: 'Product not found' });
  }
  const product = prodRes.rows[0] as Record<string, unknown>;
  const pid = String(product.id);

  const [imagesRes, variantsRes, flashRes, vouchersRes, reviewsRes, qaRes, relatedRes] = await Promise.all([
    db.query(`SELECT * FROM product_images WHERE product_id = $1 ORDER BY is_primary DESC, sort_order ASC`, [pid]),
    db.query(`SELECT * FROM product_variants WHERE product_id = $1 AND is_active = true ORDER BY price ASC`, [pid]),
    db.query(
      `SELECT fsi.flash_price, fsi.stock_limit, fsi.sold_count, fs.end_time, fs.title AS flash_title
       FROM flash_sale_items fsi JOIN flash_sales fs ON fs.id = fsi.flash_sale_id
       WHERE fsi.product_id = $1 AND fs.is_active = true AND fs.start_time <= NOW() AND fs.end_time >= NOW()
       LIMIT 1`,
      [pid]
    ),
    db.query(
      `SELECT id, code, type, value, min_spend, max_discount, usage_limit, used_count, per_user_limit, expires_at, applicable_product_ids
       FROM vouchers
       WHERE is_active = true AND starts_at <= NOW() AND expires_at > NOW() AND used_count < usage_limit
         AND (COALESCE(applicable_product_ids, '[]'::jsonb) = '[]'::jsonb OR applicable_product_ids @> $1::jsonb)
       ORDER BY jsonb_array_length(COALESCE(applicable_product_ids, '[]'::jsonb)) DESC, value DESC LIMIT 8`,
      [JSON.stringify([pid])]
    ),
    db.query(
      `SELECT r.*, u.name AS user_name, u.avatar_url AS user_avatar
       FROM reviews r JOIN users u ON u.id = r.user_id
       WHERE r.product_id = $1 AND r.is_approved = true
       ORDER BY r.created_at DESC LIMIT 20`,
      [pid]
    ),
    db.query(
      `SELECT q.*, u.name AS user_name
       FROM product_questions q JOIN users u ON u.id = q.user_id
       WHERE q.product_id = $1 ORDER BY q.created_at DESC LIMIT 20`,
      [pid]
    ),
    db.query(
      `SELECT p.id, p.title_en, p.title_bn, p.slug, p.base_price, p.discount_price, p.discount_pct,
              p.rating_avg, p.rating_count, p.sold_count, p.is_mall, p.is_free_delivery,
              (SELECT primary_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC LIMIT 1) AS primary_image,
              (SELECT backup_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC LIMIT 1) AS backup_image
       FROM products p
       WHERE p.status = 'published' AND p.id <> $1 AND ($2::text IS NULL OR p.category_id = $2)
       ORDER BY p.sold_count DESC LIMIT 6`,
      [pid, product.category_id || null]
    ),
  ]);

  res.json({
    product,
    images: imagesRes.rows,
    variants: variantsRes.rows,
    flashDeal: flashRes.rows[0] || null,
    vouchers: vouchersRes.rows,
    reviews: reviewsRes.rows,
    questions: qaRes.rows,
    related: relatedRes.rows,
  });
});

router.get('/flash-sales/active', async (_req, res) => {
  const sales = await db.query(
    `SELECT * FROM flash_sales WHERE is_active = true AND end_time >= NOW() ORDER BY start_time ASC`
  );
  const items = await db.query(
    `SELECT fsi.id AS item_id, fsi.flash_sale_id, fsi.product_id, fsi.variant_id, fsi.flash_price, fsi.stock_limit, fsi.sold_count,
            p.id AS id, p.title_en, p.title_bn, p.slug, p.base_price, p.rating_avg, p.rating_count, p.is_mall, p.is_free_delivery,
            p.category_id, p.stock_total, p.is_choice, p.is_cod_available, p.shipped_from,
            (SELECT primary_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC LIMIT 1) AS primary_image,
            (SELECT backup_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC LIMIT 1) AS backup_image
     FROM flash_sale_items fsi
     JOIN products p ON p.id = fsi.product_id
     WHERE p.status = 'published'`
  );
  res.json({ sales: sales.rows, items: items.rows });
});

router.get('/delivery-zones', async (_req, res) => {
  const rows = await db.query(`SELECT * FROM delivery_zones ORDER BY division ASC, district ASC, area ASC`);
  res.json({ zones: rows.rows });
});

router.get('/popups', async (_req, res) => {
  const popupsRes = await db.query<{
    id: string;
    title: string;
    subtitle: string;
    badge_text: string;
    cta_text: string;
    image_url: string;
    backup_url: string | null;
    visual_style: string;
    size: string;
    position: string;
    display_page: string;
    is_live_style: boolean;
    animation_style: string;
    frequency_cap: string;
    primary_product_id: string | null;
    show_email_input: boolean;
    contact_email: string;
    discount_type: string;
    discount_value: string;
    auto_voucher_code: string;
    product_ids: string[];
    trigger_delay_sec: number;
    sort_order: number;
    popup_shape: string | null;
    display_duration_sec: number | null;
  }>(`SELECT * FROM cms_popups WHERE is_active = true ORDER BY sort_order ASC, created_at DESC`);

  const allProdIds = Array.from(
    new Set([
      ...popupsRes.rows.flatMap((p) => (Array.isArray(p.product_ids) ? p.product_ids : [])),
      ...popupsRes.rows.map((p) => p.primary_product_id).filter(Boolean) as string[],
    ])
  );
  let productsMap = new Map<string, Record<string, unknown>>();
  if (allProdIds.length > 0) {
    const prodsRes = await db.query<Record<string, unknown>>(
      `SELECT p.id, p.title_en, p.title_bn, p.slug, p.base_price, p.discount_price, p.stock_total,
              (SELECT primary_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS primary_image,
              (SELECT backup_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS backup_image
       FROM products p
       WHERE p.id = ANY($1::text[]) AND p.status = 'published'`,
      [allProdIds]
    );
    productsMap = new Map(prodsRes.rows.map((r) => [String(r.id), r]));
  }

  const popups = popupsRes.rows.map((p) => ({
    ...p,
    discount_value: Number(p.discount_value || 0),
    animation_style: p.animation_style || (p.is_live_style ? 'live_stream' : 'slide_bounce'),
    frequency_cap: p.frequency_cap || 'every_load',
    popup_shape: p.popup_shape || 'card',
    display_duration_sec: Math.max(0, Number(p.display_duration_sec || 0)),
    primary_product: p.primary_product_id ? productsMap.get(String(p.primary_product_id)) || null : null,
    products: (Array.isArray(p.product_ids) ? p.product_ids : [])
      .map((id) => productsMap.get(String(id)))
      .filter(Boolean),
  }));
  res.json({ popups });
});

router.post('/popups/:id/subscribe', rateLimit(20, 60_000, 'popup_sub'), async (req, res) => {
  const email = String((req.body as { email?: string })?.email || '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address' });
  }
  const popupRes = await db.query<{ id: string; auto_voucher_code: string }>(
    `SELECT id, auto_voucher_code FROM cms_popups WHERE id = $1 LIMIT 1`,
    [req.params.id]
  );
  if (popupRes.rows.length === 0) return res.status(404).json({ error: 'Popup not found' });

  await db.query(
    `INSERT INTO popup_leads (id, popup_id, email) VALUES ($1, $2, $3)`,
    [crypto.randomUUID(), req.params.id, email]
  );
  res.json({ ok: true, voucherCode: popupRes.rows[0].auto_voucher_code || '' });
});

router.get('/cms/pages/:slug', async (req, res) => {
  const row = await db.query(
    `SELECT * FROM cms_pages WHERE slug = $1 AND is_published = true LIMIT 1`,
    [req.params.slug]
  );
  if (row.rows.length === 0) return res.status(404).json({ error: 'Page not found' });
  res.json({ page: row.rows[0] });
});

// Guest Order Tracking
router.get('/orders/track', rateLimit(10, 60_000, 'track_order'), async (req, res) => {
  const orderNumber = String(req.query.orderNumber || '').trim();
  const contact = String(req.query.contact || '').trim().toLowerCase();
  if (!orderNumber || !contact) {
    return res.status(400).json({ error: 'Order number and phone or email are required' });
  }

  const orderRes = await db.query<{
    id: string;
    order_number: string;
    order_status: string;
    payment_status: string;
    payment_method: string;
    total_amount: string;
    shipping_address: { phone?: string };
    created_at: string;
    email: string | null;
  }>(
    `SELECT o.id, o.order_number, o.order_status, o.payment_status, o.payment_method, o.total_amount, o.shipping_address, o.created_at, u.email
     FROM orders o JOIN users u ON u.id = o.user_id
     WHERE UPPER(o.order_number) = UPPER($1) LIMIT 1`,
    [orderNumber]
  );

  if (orderRes.rows.length === 0) {
    return res.status(404).json({ error: 'Order not found' });
  }

  const o = orderRes.rows[0];
  const phoneMatch = String(o.shipping_address?.phone || '').trim().toLowerCase() === contact;
  const emailMatch = String(o.email || '').trim().toLowerCase() === contact;
  if (!phoneMatch && !emailMatch) {
    return res.status(403).json({ error: 'Phone or email does not match this order' });
  }

  const [historyRes, courierRes, itemsRes] = await Promise.all([
    db.query(`SELECT status, note, created_at FROM order_status_history WHERE order_id = $1 ORDER BY created_at ASC`, [o.id]),
    db.query(`SELECT courier_name, tracking_code, courier_status, updated_at FROM courier_bookings WHERE order_id = $1 LIMIT 1`, [o.id]),
    db.query(`SELECT title_snapshot, variant_snapshot, image_snapshot, unit_price, quantity, is_free_gift, gift_note FROM order_items WHERE order_id = $1`, [o.id]),
  ]);

  res.json({
    order: {
      order_number: o.order_number,
      order_status: o.order_status,
      payment_status: o.payment_status,
      payment_method: o.payment_method,
      total_amount: o.total_amount,
      created_at: o.created_at,
    },
    items: itemsRes.rows,
    history: historyRes.rows,
    courier: courierRes.rows[0] || null,
  });
});

router.get('/vouchers/active', async (_req, res) => {
  const rows = await db.query<{
    id: string;
    code: string;
    type: string;
    value: string;
    min_spend: string;
    max_discount: string | null;
    usage_limit: number;
    used_count: number;
    per_user_limit: number;
    expires_at: string;
    applicable_product_ids: string[] | null;
  }>(
    `SELECT id, code, type, value, min_spend, max_discount, usage_limit, used_count, per_user_limit, expires_at, COALESCE(applicable_product_ids, '[]'::jsonb) AS applicable_product_ids
     FROM vouchers
     WHERE is_active = true AND starts_at <= NOW() AND expires_at >= NOW() AND used_count < usage_limit
     ORDER BY expires_at ASC LIMIT 30`
  );

  const allProductIds = Array.from(
    new Set(rows.rows.flatMap((v) => (Array.isArray(v.applicable_product_ids) ? v.applicable_product_ids : [])))
  );
  const productMap = new Map<string, { id: string; title_en: string; slug: string }>();
  if (allProductIds.length > 0) {
    const pRes = await db.query<{ id: string; title_en: string; slug: string }>(
      `SELECT id, title_en, slug FROM products WHERE id = ANY($1::text[])`,
      [allProductIds]
    );
    for (const p of pRes.rows) productMap.set(p.id, p);
  }

  const enriched = rows.rows.map((v) => ({
    ...v,
    applicable_products: (Array.isArray(v.applicable_product_ids) ? v.applicable_product_ids : [])
      .map((id) => productMap.get(id))
      .filter(Boolean),
  }));
  res.json({ vouchers: enriched });
});

router.post('/vouchers/preview', async (req, res) => {
  const { code, productId, price, quantity = 1, items } = req.body as {
    code?: string;
    productId?: string;
    price?: number;
    quantity?: number;
    items?: { productId: string; price?: number; quantity?: number }[];
  };
  if (!code || !code.trim()) return res.status(400).json({ error: 'Coupon code required' });

  const vRes = await db.query<{
    id: string;
    code: string;
    type: 'percent' | 'fixed' | 'free_shipping' | 'free_gift';
    value: string;
    min_spend: string;
    max_discount: string | null;
    usage_limit: number;
    used_count: number;
    per_user_limit: number;
    applicable_product_ids: string[] | null;
    free_gift_product_id: string | null;
    required_product_id: string | null;
    gift_product_title: string | null;
    expires_at: string;
  }>(
    `SELECT id, code, type, value, min_spend, max_discount, usage_limit, used_count, per_user_limit,
            COALESCE(applicable_product_ids, '[]'::jsonb) AS applicable_product_ids,
            free_gift_product_id, required_product_id, gift_product_title, expires_at
     FROM vouchers WHERE UPPER(code) = UPPER($1) AND is_active = true AND starts_at <= NOW() AND expires_at >= NOW() LIMIT 1`,
    [code.trim()]
  );

  if (vRes.rows.length === 0) return res.status(404).json({ error: 'Coupon code is invalid or expired' });
  const v = vRes.rows[0];
  if (v.used_count >= v.usage_limit) return res.status(400).json({ error: 'Coupon usage limit reached' });

  const reqItems = Array.isArray(items) && items.length > 0
    ? items
    : productId
    ? [{ productId, price, quantity }]
    : [];

  if (reqItems.length === 0) {
    return res.status(400).json({ error: 'Product information required to preview coupon' });
  }

  // Handle Buy 1 Get 1 Free / Free Gift Coupon
  if (v.type === 'free_gift' || v.free_gift_product_id) {
    if (v.required_product_id && !reqItems.some((it) => it.productId === v.required_product_id)) {
      const reqProd = await db.query<{ title_en: string }>(`SELECT title_en FROM products WHERE id = $1 LIMIT 1`, [v.required_product_id]);
      const reqName = reqProd.rows[0]?.title_en || 'required product';
      return res.status(400).json({ error: `This Free Gift coupon requires purchasing: "${reqName}"` });
    }

    let giftProduct: Record<string, unknown> | null = null;
    if (v.free_gift_product_id) {
      const gRes = await db.query<Record<string, unknown>>(
        `SELECT p.id, p.title_en, p.title_bn, p.slug, p.base_price,
                (SELECT primary_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC LIMIT 1) AS primary_image
         FROM products p WHERE p.id = $1 LIMIT 1`,
        [v.free_gift_product_id]
      );
      if (gRes.rows[0]) giftProduct = gRes.rows[0];
    }

    let totalSubtotal = 0;
    for (const it of reqItems) {
      const qty = Math.max(1, Number(it.quantity || 1));
      let unitPrice = Number(it.price || 0);
      if (!unitPrice && it.productId) {
        const pRes = await db.query<{ base_price: string; discount_price: string | null }>(
          `SELECT base_price, discount_price FROM products WHERE id = $1 LIMIT 1`,
          [it.productId]
        );
        if (pRes.rows[0]) unitPrice = Number(pRes.rows[0].discount_price ?? pRes.rows[0].base_price);
      }
      totalSubtotal += unitPrice * qty;
    }

    return res.json({
      voucher: v,
      isFreeGift: true,
      freeGiftProduct: giftProduct,
      discountAmount: 0,
      eligibleSubtotal: Math.round(totalSubtotal),
      finalTotal: Math.round(totalSubtotal),
      finalUnitPrice: Math.round(totalSubtotal / Math.max(1, Number(quantity || 1))),
      freeShipping: false,
    });
  }

  const scopedIds = Array.isArray(v.applicable_product_ids) ? v.applicable_product_ids : [];
  let eligibleSubtotal = 0;
  let totalSubtotal = 0;

  for (const it of reqItems) {
    const qty = Math.max(1, Number(it.quantity || 1));
    let unitPrice = Number(it.price || 0);
    if (!unitPrice && it.productId) {
      const pRes = await db.query<{ base_price: string; discount_price: string | null }>(
        `SELECT base_price, discount_price FROM products WHERE id = $1 LIMIT 1`,
        [it.productId]
      );
      if (pRes.rows[0]) {
        unitPrice = Number(pRes.rows[0].discount_price ?? pRes.rows[0].base_price);
      }
    }
    const lineTotal = unitPrice * qty;
    totalSubtotal += lineTotal;
    if (scopedIds.length === 0 || scopedIds.includes(it.productId)) {
      eligibleSubtotal += lineTotal;
    }
  }

  if (scopedIds.length > 0 && eligibleSubtotal <= 0) {
    return res.status(400).json({ error: 'This coupon is not valid for this product' });
  }
  if (eligibleSubtotal < Number(v.min_spend)) {
    return res.status(400).json({ error: `Minimum spend of ৳${Number(v.min_spend)} required for this coupon` });
  }

  let discount = 0;
  if (v.type === 'fixed') discount = Math.min(eligibleSubtotal, Number(v.value));
  else if (v.type === 'percent') {
    discount = (eligibleSubtotal * Number(v.value)) / 100;
    if (v.max_discount && discount > Number(v.max_discount)) discount = Number(v.max_discount);
    discount = Math.min(eligibleSubtotal, discount);
  }

  const roundedDiscount = Math.round(discount);
  const qtyBase = Math.max(1, Number(quantity || 1));
  const finalTotal = Math.max(0, Math.round(totalSubtotal - roundedDiscount));
  res.json({
    voucher: v,
    discountAmount: roundedDiscount,
    eligibleSubtotal: Math.round(eligibleSubtotal),
    finalTotal,
    finalUnitPrice: Math.round(finalTotal / qtyBase),
    freeShipping: v.type === 'free_shipping',
  });
});

// 2.9 Public Storefront Notification Center (Last 20 broadcast notifications)
router.get('/notifications/public', async (_req, res) => {
  const rows = await db.query<{
    id: string;
    title: string;
    body: string;
    image_url: string | null;
    link: string | null;
    coupon_code: string | null;
    coupon_discount_type: string | null;
    coupon_discount_value: string | null;
    coupon_usage_limit: number | null;
    required_product_id: string | null;
    free_gift_product_id: string | null;
    target_product_ids: string[] | null;
    created_at: string;
  }>(
    `SELECT bc.id, bc.title, bc.body, bc.image_url, bc.link,
            bc.coupon_code, bc.coupon_discount_type, bc.coupon_discount_value,
            bc.coupon_usage_limit, bc.required_product_id, bc.free_gift_product_id,
            COALESCE(bc.target_product_ids, '[]'::jsonb) AS target_product_ids,
            bc.created_at
     FROM broadcast_campaigns bc
     WHERE bc.target_audience IN ('all_customers', 'selected_customers')
     ORDER BY bc.created_at DESC LIMIT 20`
  );

  const productIds = Array.from(
    new Set(
      rows.rows
        .flatMap((r) => [r.required_product_id, r.free_gift_product_id, ...(Array.isArray(r.target_product_ids) ? r.target_product_ids : [])])
        .filter(Boolean) as string[]
    )
  );

  let pMap = new Map<string, { id: string; title_en: string; slug: string; primary_image?: string | null }>();
  if (productIds.length > 0) {
    const pRes = await db.query<{ id: string; title_en: string; slug: string; primary_image: string | null }>(
      `SELECT p.id, p.title_en, p.slug,
              (SELECT primary_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC LIMIT 1) AS primary_image
       FROM products p WHERE p.id = ANY($1::text[])`,
      [productIds]
    );
    pMap = new Map(pRes.rows.map((p) => [p.id, p]));
  }

  const notifications = rows.rows.map((n) => ({
    ...n,
    coupon_discount_value: n.coupon_discount_value ? Number(n.coupon_discount_value) : null,
    required_product: n.required_product_id ? pMap.get(n.required_product_id) || null : null,
    free_gift_product: n.free_gift_product_id ? pMap.get(n.free_gift_product_id) || null : null,
    target_products: (Array.isArray(n.target_product_ids) ? n.target_product_ids : [])
      .map((id) => pMap.get(id))
      .filter(Boolean),
  }));

  res.json({ notifications });
});

// 2.10 Public Return Order Lookup & Submission
router.get('/returns/order-lookup', rateLimit(20, 60_000, 'ret_lookup'), async (req, res) => {
  const orderNumber = String(req.query.orderNumber || '').trim();
  const contact = String(req.query.contact || '').trim().toLowerCase();
  if (!orderNumber || !contact) {
    return res.status(400).json({ error: 'Order number and phone/email are required' });
  }

  const orderRes = await db.query<{
    id: string;
    order_number: string;
    order_status: string;
    total_amount: string;
    shipping_address: { full_name?: string; phone?: string; street_address?: string };
    created_at: string;
    user_id: string;
    email: string | null;
  }>(
    `SELECT o.id, o.order_number, o.order_status, o.total_amount, o.shipping_address, o.created_at, o.user_id, u.email
     FROM orders o JOIN users u ON u.id = o.user_id
     WHERE UPPER(o.order_number) = UPPER($1) LIMIT 1`,
    [orderNumber]
  );

  if (orderRes.rows.length === 0) {
    return res.status(404).json({ error: 'Order not found' });
  }

  const o = orderRes.rows[0];
  const phoneMatch = String(o.shipping_address?.phone || '').trim().toLowerCase() === contact;
  const emailMatch = String(o.email || '').trim().toLowerCase() === contact;
  if (!phoneMatch && !emailMatch) {
    return res.status(403).json({ error: 'Phone or email does not match this order' });
  }

  const [itemsRes, existingReturnRes, storeSettingsRes] = await Promise.all([
    db.query<{
      id: string;
      product_id: string;
      title_snapshot: string;
      variant_snapshot: string | null;
      image_snapshot: string | null;
      unit_price: string;
      quantity: number;
      is_returnable: boolean;
      return_days: number;
      return_shipping_payer: 'merchant' | 'customer';
      return_instructions: string | null;
    }>(
      `SELECT oi.id, oi.product_id, oi.title_snapshot, oi.variant_snapshot, oi.image_snapshot, oi.unit_price, oi.quantity,
              COALESCE(p.is_returnable, true) AS is_returnable,
              COALESCE(p.return_days, 7) AS return_days,
              COALESCE(p.return_shipping_payer, 'customer') AS return_shipping_payer,
              p.return_instructions
       FROM order_items oi
       LEFT JOIN products p ON p.id = oi.product_id
       WHERE oi.order_id = $1`,
      [o.id]
    ),
    db.query<Record<string, unknown>>(`SELECT * FROM returns_refunds WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1`, [o.id]),
    db.query<{ value: { default_return_address?: string; support_phone?: string } }>(
      `SELECT value FROM site_settings WHERE key = 'store_identity' LIMIT 1`
    ),
  ]);

  const defaultAddr =
    storeSettingsRes.rows[0]?.value?.default_return_address ||
    'Central Return Warehouse, House #12, Road #4, Sector 3, Uttara, Dhaka-1230. Phone: 01700000000';

  // Compute return eligibility window (based on max return_days among returnable items)
  const returnableItems = itemsRes.rows.filter((it) => it.is_returnable);
  const maxReturnDays = returnableItems.reduce((acc, it) => Math.max(acc, it.return_days || 7), 7);
  const orderDate = new Date(o.created_at).getTime();
  const daysPassed = Math.floor((Date.now() - orderDate) / (24 * 3600 * 1000));
  const daysRemaining = Math.max(0, maxReturnDays - daysPassed);
  const canReturn = returnableItems.length > 0 && daysPassed <= maxReturnDays && existingReturnRes.rows.length === 0;

  // Primary instructions & shipping payer from items
  const customInstructions = returnableItems.find((i) => i.return_instructions?.trim())?.return_instructions;
  const shippingPayer = returnableItems.some((i) => i.return_shipping_payer === 'merchant') ? 'merchant' : 'customer';

  res.json({
    order: {
      id: o.id,
      order_number: o.order_number,
      order_status: o.order_status,
      total_amount: o.total_amount,
      customer_name: o.shipping_address?.full_name || '',
      customer_phone: o.shipping_address?.phone || '',
      created_at: o.created_at,
    },
    items: itemsRes.rows,
    canReturn,
    daysRemaining,
    maxReturnDays,
    shippingPayer,
    returnWarehouseAddress: customInstructions || defaultAddr,
    existingReturn: existingReturnRes.rows[0] || null,
  });
});

router.post('/returns/submit', rateLimit(10, 60_000, 'ret_submit'), async (req, res) => {
  const {
    orderNumber,
    contact,
    reason,
    description,
    refundMethod = 'bkash',
    refundAccountNumber,
    returnCourierName,
    returnTrackingNumber,
    evidenceUrls = [],
  } = req.body as {
    orderNumber?: string;
    contact?: string;
    reason?: string;
    description?: string;
    refundMethod?: string;
    refundAccountNumber?: string;
    returnCourierName?: string;
    returnTrackingNumber?: string;
    evidenceUrls?: string[];
  };

  if (!orderNumber || !contact || !reason || !refundAccountNumber?.trim()) {
    return res.status(400).json({ error: 'Order number, contact phone/email, reason, and refund account number are required' });
  }

  const orderRes = await db.query<{
    id: string;
    order_number: string;
    user_id: string;
    shipping_address: { full_name?: string; phone?: string };
    created_at: string;
    email: string | null;
  }>(
    `SELECT o.id, o.order_number, o.user_id, o.shipping_address, o.created_at, u.email
     FROM orders o JOIN users u ON u.id = o.user_id
     WHERE UPPER(o.order_number) = UPPER($1) LIMIT 1`,
    [orderNumber.trim()]
  );

  if (orderRes.rows.length === 0) {
    return res.status(404).json({ error: 'Order not found' });
  }

  const o = orderRes.rows[0];
  const phoneMatch = String(o.shipping_address?.phone || '').trim().toLowerCase() === contact.trim().toLowerCase();
  const emailMatch = String(o.email || '').trim().toLowerCase() === contact.trim().toLowerCase();
  if (!phoneMatch && !emailMatch) {
    return res.status(403).json({ error: 'Phone or email does not match this order' });
  }

  const already = await db.query(`SELECT id FROM returns_refunds WHERE order_id = $1 LIMIT 1`, [o.id]);
  if (already.rows.length > 0) {
    return res.status(400).json({ error: 'A return request for this order has already been submitted' });
  }

  const itemsRes = await db.query<{ is_returnable: boolean; return_days: number; return_shipping_payer: string; return_instructions: string }>(
    `SELECT COALESCE(p.is_returnable, true) AS is_returnable,
            COALESCE(p.return_days, 7) AS return_days,
            COALESCE(p.return_shipping_payer, 'customer') AS return_shipping_payer,
            p.return_instructions
     FROM order_items oi LEFT JOIN products p ON p.id = oi.product_id WHERE oi.order_id = $1`,
    [o.id]
  );

  const returnable = itemsRes.rows.filter((i) => i.is_returnable);
  if (returnable.length === 0) {
    return res.status(400).json({ error: 'Items in this order do not support returns' });
  }

  const maxDays = returnable.reduce((acc, i) => Math.max(acc, i.return_days || 7), 7);
  const daysPassed = Math.floor((Date.now() - new Date(o.created_at).getTime()) / (24 * 3600 * 1000));
  if (daysPassed > maxDays) {
    return res.status(400).json({ error: `The ${maxDays}-day return window for this order has expired` });
  }

  const shippingPayer = returnable.some((i) => i.return_shipping_payer === 'merchant') ? 'merchant' : 'customer';
  const customAddr = returnable.find((i) => i.return_instructions?.trim())?.return_instructions || '';

  const retId = crypto.randomUUID();
  await db.query(
    `INSERT INTO returns_refunds (
       id, order_id, user_id, order_number, customer_name, customer_phone,
       reason, description, evidence_urls, refund_method, refund_account_number,
       return_courier_name, return_tracking_number, shipping_payer, return_warehouse_address, status
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14,$15,'requested')`,
    [
      retId,
      o.id,
      o.user_id,
      o.order_number,
      o.shipping_address?.full_name || '',
      o.shipping_address?.phone || '',
      reason,
      description || '',
      JSON.stringify(evidenceUrls || []),
      refundMethod || 'bkash',
      refundAccountNumber.trim(),
      returnCourierName || '',
      returnTrackingNumber || '',
      shippingPayer,
      customAddr,
    ]
  );

  res.status(201).json({ ok: true, returnId: retId });
});

export default router;

