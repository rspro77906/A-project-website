import crypto from 'crypto';
import { Router } from 'express';
import multer from 'multer';
import { appCache } from '../cache.ts';
import { sanitizeRichHtml } from '../crypto.ts';
import { db } from '../db/manager.ts';
import { renderAndSendTemplate, sendEmailWithRotation } from '../email/manager.ts';
import { bookParcelWithCourier } from '../integrations/courier.ts';
import { sendWebPushToUsers } from '../realtime/push.ts';
import { realtime } from '../realtime/ws.ts';
import { getClientIp, logAudit, requireAdminAuth, requirePermission } from '../security/middleware.ts';
import { uploadImageWithMirror } from '../storage/manager.ts';

const router = Router();
router.use(requireAdminAuth);

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

// 2.1 Executive Dashboard
router.get('/dashboard', async (_req, res) => {
  const [kpiRes, statusRes, topProductsRes, trendRes, lowStockRes, dbNodesRes, storageRes, blocksRes] = await Promise.all([
    db.query<{
      total_revenue: string;
      today_revenue: string;
      total_orders: string;
      pending_orders: string;
      active_customers: string;
      low_stock: string;
    }>(`
      SELECT
        COALESCE(SUM(CASE WHEN order_status <> 'cancelled' THEN total_amount ELSE 0 END), 0)::text AS total_revenue,
        COALESCE(SUM(CASE WHEN order_status <> 'cancelled' AND created_at >= CURRENT_DATE THEN total_amount ELSE 0 END), 0)::text AS today_revenue,
        COUNT(*)::text AS total_orders,
        COUNT(*) FILTER (WHERE order_status = 'pending')::text AS pending_orders,
        (SELECT COUNT(*)::text FROM users WHERE role = 'customer' AND is_banned = false) AS active_customers,
        (SELECT COUNT(*)::text FROM products WHERE stock_total <= 5 AND status = 'published') AS low_stock
      FROM orders
    `),
    db.query(`SELECT order_status, COUNT(*)::int AS count FROM orders GROUP BY order_status`),
    db.query(
      `SELECT id, title_en, slug, sold_count, stock_total, base_price, discount_price
       FROM products ORDER BY sold_count DESC LIMIT 6`
    ),
    db.query(`
      SELECT TO_CHAR(DATE(created_at), 'YYYY-MM-DD') AS day,
             COALESCE(SUM(total_amount), 0)::numeric AS revenue,
             COUNT(*)::int AS orders
      FROM orders
      WHERE created_at >= NOW() - INTERVAL '14 days' AND order_status <> 'cancelled'
      GROUP BY DATE(created_at)
      ORDER BY day ASC
    `),
    db.query(`SELECT id, title_en, stock_total FROM products WHERE stock_total <= 5 AND status = 'published' ORDER BY stock_total ASC LIMIT 8`),
    db.query(`SELECT id, label, role, health_status, lag_ms FROM db_nodes WHERE is_active = true`),
    db.query(`SELECT id, label, provider_type, role, used_mb, usage_limit_mb, is_active FROM storage_providers`),
    db.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM security_blocks`),
  ]);

  res.json({
    kpis: {
      totalRevenue: Number(kpiRes.rows[0]?.total_revenue || 0),
      todayRevenue: Number(kpiRes.rows[0]?.today_revenue || 0),
      totalOrders: Number(kpiRes.rows[0]?.total_orders || 0),
      pendingOrders: Number(kpiRes.rows[0]?.pending_orders || 0),
      activeCustomers: Number(kpiRes.rows[0]?.active_customers || 0),
      lowStockCount: Number(kpiRes.rows[0]?.low_stock || 0),
      blockedCount: Number(blocksRes.rows[0]?.cnt || 0),
    },
    statusBreakdown: statusRes.rows,
    topProducts: topProductsRes.rows,
    revenueTrend: trendRes.rows,
    lowStockProducts: lowStockRes.rows,
    infrastructure: {
      primaryDb: db.getStatus(),
      mirrors: dbNodesRes.rows,
      storages: storageRes.rows,
    },
  });
});

// Media Upload (Auto-optimized + Exact Slider Sizing + Backup Mirror)
router.post('/upload-media', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image file provided' });
  const folder = String(req.body.folder || 'general').replace(/[^a-z0-9_-]/gi, '');
  const allowSvg = req.body.allowSvg === 'true';
  const placement = String(req.body.placement || '');

  let targetWidth: number | undefined;
  let targetHeight: number | undefined;
  if (folder === 'banners') {
    if (placement === 'shortcut' || placement === 'promo_strip' || placement === 'mall') {
      targetWidth = 800;
      targetHeight = 320;
    } else if (placement === 'popup') {
      targetWidth = 900;
      targetHeight = 600;
    } else {
      // Hero slider exact aspect ratio matching desktop 8-col (~770x330) and crisp retina screens
      targetWidth = 1200;
      targetHeight = 516;
    }
  }

  try {
    const uploaded = await uploadImageWithMirror(req.file.buffer, folder, {
      allowSvg,
      targetWidth,
      targetHeight,
    });
    res.json({ ...uploaded, width: targetWidth, height: targetHeight });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// 2.2 Branding, Live Design Customizer & CMS
router.get('/branding', requirePermission('branding.manage'), async (_req, res) => {
  const rows = await db.query<{ key: string; value: unknown }>(
    `SELECT key, value FROM site_settings WHERE key IN ('store_identity', 'theme_config', 'icon_overrides', 'homepage_sections', 'footer_config', 'loyalty_config')`
  );
  const out: Record<string, unknown> = {};
  for (const r of rows.rows) out[r.key] = r.value;
  res.json(out);
});

router.patch('/branding', requirePermission('branding.manage'), async (req, res) => {
  const allowedKeys = ['store_identity', 'theme_config', 'icon_overrides', 'homepage_sections', 'footer_config', 'loyalty_config'];
  const body = req.body as Record<string, unknown>;
  for (const key of allowedKeys) {
    if (body[key] !== undefined) {
      await db.query(
        `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [key, JSON.stringify(body[key])]
      );
    }
  }
  appCache.invalidatePrefix('bootstrap');
  appCache.invalidatePrefix('home');
  await logAudit(req.admin!.sub, 'BRANDING_UPDATED', 'site_settings', 'branding', { keys: Object.keys(body) }, getClientIp(req));
  res.json({ ok: true });
});

// 2.4 CMS Banners, Slider Product Links, Popups & Pages
router.get('/cms/banners', async (_req, res) => {
  const rows = await db.query(
    `SELECT cb.*, p.slug AS product_slug, p.title_en AS product_title, p.base_price AS product_price
     FROM cms_banners cb
     LEFT JOIN products p ON p.id = cb.product_id
     ORDER BY cb.placement ASC, cb.sort_order ASC`
  );
  res.json({ banners: rows.rows });
});

router.post('/cms/banners', requirePermission('cms.banners'), async (req, res) => {
  try {
    const b = req.body as Record<string, unknown>;
    const imageUrl = String(b.image_desktop_url || '').trim();
    if (!imageUrl) {
      return res.status(400).json({ error: 'Please upload a slider/banner image first' });
    }
    const rawPlacement = String(b.placement || 'hero').trim();
    const placement = ['hero', 'shortcut', 'promo_strip', 'mall', 'popup'].includes(rawPlacement)
      ? rawPlacement
      : 'hero';
    const productId = b.product_id ? String(b.product_id).trim() : null;
    let resolvedLink = String(b.link_url || '/catalog').trim() || '/catalog';
    if (productId) {
      const prodRes = await db.query<{ slug: string }>(`SELECT slug FROM products WHERE id = $1 LIMIT 1`, [productId]);
      if (prodRes.rows[0]?.slug) {
        resolvedLink = `/products/${prodRes.rows[0].slug}`;
      }
    }
    const title = String(b.title || '').trim() || 'Hero Slider';
    const id = crypto.randomUUID();
    await db.query(
      `INSERT INTO cms_banners (id, placement, title, subtitle, image_desktop_url, image_mobile_url, backup_url, link_url, product_id, sort_order, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        id,
        placement,
        title,
        String(b.subtitle || ''),
        imageUrl,
        b.image_mobile_url ? String(b.image_mobile_url) : null,
        b.backup_url ? String(b.backup_url) : null,
        resolvedLink,
        productId,
        Number(b.sort_order || 0),
        b.is_active !== false,
      ]
    );
    appCache.invalidatePrefix('home');
    res.status(201).json({ id });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Failed to save banner' });
  }
});

router.patch('/cms/banners/:id', requirePermission('cms.banners'), async (req, res) => {
  try {
    const b = req.body as Record<string, unknown>;
    const productId = b.product_id ? String(b.product_id).trim() : null;
    let resolvedLink = b.link_url !== undefined ? String(b.link_url || '/catalog').trim() || '/catalog' : undefined;
    if (productId) {
      const prodRes = await db.query<{ slug: string }>(`SELECT slug FROM products WHERE id = $1 LIMIT 1`, [productId]);
      if (prodRes.rows[0]?.slug) {
        resolvedLink = `/products/${prodRes.rows[0].slug}`;
      }
    }
    await db.query(
      `UPDATE cms_banners
       SET product_id = $1,
           link_url = COALESCE($2, link_url),
           title = COALESCE(NULLIF($3, ''), title)
       WHERE id = $4`,
      [productId, resolvedLink ?? null, b.title ? String(b.title).trim() : '', req.params.id]
    );
    appCache.invalidatePrefix('home');
    res.json({ ok: true, link_url: resolvedLink });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Failed to update banner' });
  }
});

router.delete('/cms/banners/:id', requirePermission('cms.banners'), async (req, res) => {
  try {
    await db.query(`DELETE FROM cms_banners WHERE id = $1`, [req.params.id]);
    appCache.invalidatePrefix('home');
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Failed to delete banner' });
  }
});

// Offer Popups & Live Video-Style Popups
router.get('/cms/popups', async (_req, res) => {
  const rows = await db.query(
    `SELECT cp.*,
            (SELECT COUNT(*)::int FROM popup_leads pl WHERE pl.popup_id = cp.id) AS leads_count
     FROM cms_popups cp
     ORDER BY cp.sort_order ASC, cp.created_at DESC`
  );
  res.json({ popups: rows.rows });
});

router.get('/cms/popup-leads', async (_req, res) => {
  const rows = await db.query(
    `SELECT pl.*, cp.title AS popup_title
     FROM popup_leads pl
     LEFT JOIN cms_popups cp ON cp.id = pl.popup_id
     ORDER BY pl.created_at DESC LIMIT 200`
  );
  res.json({ leads: rows.rows });
});

async function syncPopupVoucher(popup: {
  id: string;
  discountType: string;
  discountValue: number;
  voucherCode: string;
  productIds: string[];
  primaryProductId?: string | null;
  isActive: boolean;
}) {
  if (popup.discountType === 'none' || popup.discountValue <= 0 || !popup.voucherCode) return;
  const code = popup.voucherCode.toUpperCase().trim();
  const expiresAt = new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString();
  const allProductIds = Array.from(
    new Set([
      ...(popup.primaryProductId ? [popup.primaryProductId] : []),
      ...(popup.productIds || []),
    ])
  );
  const existing = await db.query<{ id: string }>(`SELECT id FROM vouchers WHERE UPPER(code) = UPPER($1) LIMIT 1`, [code]);
  if (existing.rows.length > 0) {
    await db.query(
      `UPDATE vouchers
       SET type = $1, value = $2, applicable_product_ids = $3::jsonb, is_active = $4, expires_at = $5
       WHERE id = $6`,
      [popup.discountType, popup.discountValue, JSON.stringify(allProductIds), popup.isActive, expiresAt, existing.rows[0].id]
    );
  } else {
    await db.query(
      `INSERT INTO vouchers (id, code, type, value, min_spend, usage_limit, per_user_limit, expires_at, is_active, applicable_product_ids)
       VALUES ($1,$2,$3,$4,0,5000,10,$5,$6,$7::jsonb)`,
      [crypto.randomUUID(), code, popup.discountType, popup.discountValue, expiresAt, popup.isActive, JSON.stringify(allProductIds)]
    );
  }
}

router.post('/cms/popups', requirePermission('cms.banners'), async (req, res) => {
  try {
    const b = req.body as Record<string, unknown>;
    const title = String(b.title || '').trim();
    if (!title) return res.status(400).json({ error: 'Popup title is required' });
    const id = crypto.randomUUID();
    const discountType = ['none', 'percent', 'fixed'].includes(String(b.discount_type || 'none'))
      ? String(b.discount_type || 'none')
      : 'none';
    const discountValue = Math.max(0, Number(b.discount_value || 0));
    const productIds = Array.isArray(b.product_ids)
      ? b.product_ids.map((x) => String(x).trim()).filter(Boolean)
      : [];
    const primaryProductId = b.primary_product_id ? String(b.primary_product_id).trim() : null;
    const autoVoucherCode =
      discountType !== 'none' && discountValue > 0
        ? String(b.auto_voucher_code || `OFFER${id.slice(0, 5)}`).toUpperCase().replace(/[^A-Z0-9_-]/g, '')
        : '';

    const allowedAnimations = ['slide_bounce', 'flip_card_3d', 'pulse_glow', 'zoom_fade', 'zoom_pulse', 'live_stream'];
    const animationStyle = allowedAnimations.includes(String(b.animation_style || ''))
      ? String(b.animation_style)
      : b.is_live_style
      ? 'live_stream'
      : 'slide_bounce';

    const frequencyCap = ['every_load', 'once_per_session', 'once_per_day', 'max_2_times', 'until_closed'].includes(
      String(b.frequency_cap || '')
    )
      ? String(b.frequency_cap)
      : 'every_load';

    const allowedShapes = ['card', 'circle', 'mini_corner', 'pill', 'square', 'wide_strip'];
    const popupShape = allowedShapes.includes(String(b.popup_shape || ''))
      ? String(b.popup_shape)
      : 'card';

    const allowedSizes = ['xs', 'sm', 'md', 'lg', 'xl'];
    const popupSize = allowedSizes.includes(String(b.size || '')) ? String(b.size) : 'md';

    const allowedPositions = [
      'center',
      'top_left',
      'top_right',
      'bottom_left',
      'bottom_right',
      'top_banner',
      'bottom_banner',
    ];
    const popupPosition = allowedPositions.includes(String(b.position || ''))
      ? String(b.position)
      : 'center';

    const displayDurationSec = Math.max(0, Math.round(Number(b.display_duration_sec ?? 0)));

    await db.query(
      `INSERT INTO cms_popups (
         id, title, subtitle, badge_text, cta_text, image_url, backup_url,
         visual_style, size, position, display_page, is_live_style,
         show_email_input, contact_email, discount_type, discount_value,
         auto_voucher_code, product_ids, trigger_delay_sec, sort_order, is_active,
         animation_style, frequency_cap, primary_product_id, popup_shape, display_duration_sec
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18::jsonb,$19,$20,$21,$22,$23,$24,$25,$26)`,
      [
        id,
        title,
        String(b.subtitle || ''),
        String(b.badge_text || ''),
        String(b.cta_text || 'Shop Offer'),
        String(b.image_url || ''),
        b.backup_url ? String(b.backup_url) : null,
        String(b.visual_style || 'offer_card'),
        popupSize,
        popupPosition,
        String(b.display_page || 'all'),
        Boolean(b.is_live_style || animationStyle === 'live_stream'),
        Boolean(b.show_email_input),
        String(b.contact_email || ''),
        discountType,
        discountValue,
        autoVoucherCode,
        JSON.stringify(productIds),
        Math.max(0, Number(b.trigger_delay_sec ?? 2)),
        Number(b.sort_order || 0),
        b.is_active !== false,
        animationStyle,
        frequencyCap,
        primaryProductId,
        popupShape,
        displayDurationSec,
      ]
    );

    await syncPopupVoucher({
      id,
      discountType,
      discountValue,
      voucherCode: autoVoucherCode,
      productIds,
      primaryProductId,
      isActive: b.is_active !== false,
    });

    appCache.invalidatePrefix('home');
    res.status(201).json({ id, auto_voucher_code: autoVoucherCode });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Failed to create popup' });
  }
});

router.patch('/cms/popups/:id', requirePermission('cms.banners'), async (req, res) => {
  try {
    const b = req.body as Record<string, unknown>;
    const existingRes = await db.query<Record<string, unknown>>(`SELECT * FROM cms_popups WHERE id = $1 LIMIT 1`, [
      req.params.id,
    ]);
    if (existingRes.rows.length === 0) return res.status(404).json({ error: 'Popup not found' });
    const cur = existingRes.rows[0];

    const isActive = b.is_active !== undefined ? Boolean(b.is_active) : Boolean(cur.is_active);
    const discountType = b.discount_type !== undefined ? String(b.discount_type) : String(cur.discount_type || 'none');
    const discountValue =
      b.discount_value !== undefined ? Math.max(0, Number(b.discount_value || 0)) : Number(cur.discount_value || 0);
    const productIds = Array.isArray(b.product_ids)
      ? b.product_ids.map((x) => String(x).trim()).filter(Boolean)
      : ((cur.product_ids as string[]) || []);
    const primaryProductId =
      b.primary_product_id !== undefined
        ? b.primary_product_id
          ? String(b.primary_product_id).trim()
          : null
        : (cur.primary_product_id as string | null);
    const voucherCode =
      b.auto_voucher_code !== undefined
        ? String(b.auto_voucher_code).toUpperCase().replace(/[^A-Z0-9_-]/g, '')
        : String(
            cur.auto_voucher_code ||
              (discountType !== 'none' && discountValue > 0 ? `OFFER${req.params.id.slice(0, 5).toUpperCase()}` : '')
          );

    const allowedAnimations = ['slide_bounce', 'flip_card_3d', 'pulse_glow', 'zoom_fade', 'zoom_pulse', 'live_stream'];
    const animationStyle =
      b.animation_style !== undefined && allowedAnimations.includes(String(b.animation_style))
        ? String(b.animation_style)
        : String(cur.animation_style || 'slide_bounce');
    const frequencyCap =
      b.frequency_cap !== undefined ? String(b.frequency_cap) : String(cur.frequency_cap || 'every_load');
    const allowedShapes = ['card', 'circle', 'mini_corner', 'pill', 'square', 'wide_strip'];
    const popupShape =
      b.popup_shape !== undefined && allowedShapes.includes(String(b.popup_shape))
        ? String(b.popup_shape)
        : String(cur.popup_shape || 'card');
    const allowedSizes = ['xs', 'sm', 'md', 'lg', 'xl'];
    const popupSize =
      b.size !== undefined && allowedSizes.includes(String(b.size)) ? String(b.size) : String(cur.size || 'md');
    const allowedPositions = [
      'center',
      'top_left',
      'top_right',
      'bottom_left',
      'bottom_right',
      'top_banner',
      'bottom_banner',
    ];
    const popupPosition =
      b.position !== undefined && allowedPositions.includes(String(b.position))
        ? String(b.position)
        : String(cur.position || 'center');
    const displayDurationSec =
      b.display_duration_sec !== undefined
        ? Math.max(0, Math.round(Number(b.display_duration_sec || 0)))
        : Math.max(0, Number(cur.display_duration_sec || 0));

    await db.query(
      `UPDATE cms_popups
       SET title = $1, subtitle = $2, badge_text = $3, cta_text = $4, image_url = $5,
           visual_style = $6, size = $7, position = $8, display_page = $9,
           is_live_style = $10, show_email_input = $11, contact_email = $12,
           discount_type = $13, discount_value = $14, auto_voucher_code = $15,
           product_ids = $16::jsonb, trigger_delay_sec = $17, is_active = $18,
           animation_style = $19, frequency_cap = $20, primary_product_id = $21,
           popup_shape = $22, display_duration_sec = $23
       WHERE id = $24`,
      [
        b.title !== undefined ? String(b.title) : cur.title,
        b.subtitle !== undefined ? String(b.subtitle) : cur.subtitle,
        b.badge_text !== undefined ? String(b.badge_text) : cur.badge_text,
        b.cta_text !== undefined ? String(b.cta_text) : cur.cta_text,
        b.image_url !== undefined ? String(b.image_url) : cur.image_url,
        b.visual_style !== undefined ? String(b.visual_style) : cur.visual_style,
        popupSize,
        popupPosition,
        b.display_page !== undefined ? String(b.display_page) : cur.display_page,
        b.is_live_style !== undefined ? Boolean(b.is_live_style) : Boolean(cur.is_live_style),
        b.show_email_input !== undefined ? Boolean(b.show_email_input) : Boolean(cur.show_email_input),
        b.contact_email !== undefined ? String(b.contact_email) : cur.contact_email,
        discountType,
        discountValue,
        voucherCode,
        JSON.stringify(productIds),
        b.trigger_delay_sec !== undefined ? Math.max(0, Number(b.trigger_delay_sec)) : Number(cur.trigger_delay_sec ?? 2),
        isActive,
        animationStyle,
        frequencyCap,
        primaryProductId,
        popupShape,
        displayDurationSec,
        req.params.id,
      ]
    );

    await syncPopupVoucher({
      id: req.params.id,
      discountType,
      discountValue,
      voucherCode,
      productIds,
      primaryProductId,
      isActive,
    });

    appCache.invalidatePrefix('home');
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Failed to update popup' });
  }
});

router.delete('/cms/popups/:id', requirePermission('cms.banners'), async (req, res) => {
  await db.query(`DELETE FROM cms_popups WHERE id = $1`, [req.params.id]);
  res.json({ ok: true });
});

router.get('/cms/pages', async (_req, res) => {
  const rows = await db.query(`SELECT * FROM cms_pages ORDER BY slug ASC`);
  res.json({ pages: rows.rows });
});

router.patch('/cms/pages/:slug', requirePermission('cms.banners'), async (req, res) => {
  const { title_en, title_bn, content_html, is_published } = req.body as Record<string, unknown>;
  await db.query(
    `INSERT INTO cms_pages (slug, title_en, title_bn, content_html, is_published, updated_at)
     VALUES ($1,$2,$3,$4,$5,NOW())
     ON CONFLICT (slug) DO UPDATE SET
       title_en = EXCLUDED.title_en,
       title_bn = EXCLUDED.title_bn,
       content_html = EXCLUDED.content_html,
       is_published = EXCLUDED.is_published,
       updated_at = NOW()`,
    [req.params.slug, title_en || req.params.slug, title_bn || '', sanitizeRichHtml(String(content_html || '')), is_published !== false]
  );
  res.json({ ok: true });
});

// 2.3 Categories, Attributes & Brands
router.get('/categories', async (_req, res) => {
  const [cats, attrs] = await Promise.all([
    db.query(`SELECT * FROM categories ORDER BY sort_order ASC, name_en ASC`),
    db.query(`SELECT * FROM category_attributes ORDER BY name_en ASC`),
  ]);
  res.json({ categories: cats.rows, attributes: attrs.rows });
});

router.post('/categories', requirePermission('categories.manage'), async (req, res) => {
  const { parent_id, name_en, name_bn, slug, icon_url, image_url, seo_description_html, sort_order, is_active } =
    req.body as Record<string, unknown>;
  if (!name_en || !slug) return res.status(400).json({ error: 'Category name and slug required' });
  const id = crypto.randomUUID();
  await db.query(
    `INSERT INTO categories (id, parent_id, name_en, name_bn, slug, icon_url, image_url, seo_description_html, sort_order, is_active)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      id,
      parent_id || null,
      name_en,
      name_bn || '',
      String(slug).toLowerCase().replace(/[^a-z0-9-]/g, '-'),
      icon_url || null,
      image_url || null,
      sanitizeRichHtml(String(seo_description_html || '')),
      Number(sort_order || 0),
      is_active !== false,
    ]
  );
  appCache.invalidatePrefix('bootstrap');
  appCache.invalidatePrefix('home');
  res.status(201).json({ id });
});

router.delete('/categories/:id', requirePermission('categories.manage'), async (req, res) => {
  await db.query(`DELETE FROM categories WHERE id = $1`, [req.params.id]);
  appCache.invalidatePrefix('bootstrap');
  res.json({ ok: true });
});

router.post('/categories/:id/attributes', requirePermission('categories.manage'), async (req, res) => {
  const { name_en, name_bn, input_type, options, is_filterable } = req.body as Record<string, unknown>;
  if (!name_en) return res.status(400).json({ error: 'Attribute name required' });
  const id = crypto.randomUUID();
  await db.query(
    `INSERT INTO category_attributes (id, category_id, name_en, name_bn, input_type, options, is_filterable)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7)`,
    [id, req.params.id, name_en, name_bn || '', input_type || 'select', JSON.stringify(options || []), is_filterable !== false]
  );
  res.status(201).json({ id });
});

router.get('/brands', async (_req, res) => {
  const rows = await db.query(`SELECT * FROM brands ORDER BY name ASC`);
  res.json({ brands: rows.rows });
});

router.post('/brands', requirePermission('brands.manage'), async (req, res) => {
  const { name, slug, logo_url, is_official, is_active } = req.body as Record<string, unknown>;
  if (!name || !slug) return res.status(400).json({ error: 'Brand name and slug required' });
  const id = crypto.randomUUID();
  await db.query(
    `INSERT INTO brands (id, name, slug, logo_url, is_official, is_active) VALUES ($1,$2,$3,$4,$5,$6)`,
    [id, name, String(slug).toLowerCase().replace(/[^a-z0-9-]/g, '-'), logo_url || null, Boolean(is_official), is_active !== false]
  );
  appCache.invalidatePrefix('bootstrap');
  appCache.invalidatePrefix('home');
  res.status(201).json({ id });
});

router.delete('/brands/:id', requirePermission('brands.manage'), async (req, res) => {
  await db.query(`DELETE FROM brands WHERE id = $1`, [req.params.id]);
  appCache.invalidatePrefix('bootstrap');
  res.json({ ok: true });
});

// Products CRUD + Variants + Multi-Images + Bulk CSV
router.get('/products', requirePermission('products.edit'), async (req, res) => {
  const q = String(req.query.q || '').trim();
  const rows = await db.query(
    `SELECT p.*, c.name_en AS category_name, b.name AS brand_name,
            (SELECT primary_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC LIMIT 1) AS primary_image
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     LEFT JOIN brands b ON b.id = p.brand_id
     WHERE ($1 = '' OR p.title_en ILIKE $2 OR p.slug ILIKE $2)
     ORDER BY p.created_at DESC LIMIT 200`,
    [q, `%${q}%`]
  );
  res.json({ products: rows.rows });
});

router.get('/products/:id', requirePermission('products.edit'), async (req, res) => {
  const [prod, imgs, vars] = await Promise.all([
    db.query(`SELECT * FROM products WHERE id = $1 LIMIT 1`, [req.params.id]),
    db.query(`SELECT * FROM product_images WHERE product_id = $1 ORDER BY is_primary DESC, sort_order ASC`, [req.params.id]),
    db.query(`SELECT * FROM product_variants WHERE product_id = $1`, [req.params.id]),
  ]);
  if (prod.rows.length === 0) return res.status(404).json({ error: 'Product not found' });
  res.json({ product: prod.rows[0], images: imgs.rows, variants: vars.rows });
});

router.post('/products', requirePermission('products.create'), async (req, res) => {
  try {
    const p = req.body as Record<string, unknown>;
    if (!p.title_en || !p.base_price) return res.status(400).json({ error: 'Product title and base price required' });
    const id = crypto.randomUUID();
    const slug = String(p.slug || `${String(p.title_en).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${id.slice(0, 5)}`);
    const basePrice = Number(p.base_price);
    const discPrice = p.discount_price ? Number(p.discount_price) : null;
    const discPct = discPrice && discPrice < basePrice ? Math.round(((basePrice - discPrice) / basePrice) * 100) : 0;

    const rawWarranty = String(p.warranty_type || 'none');
    const warrantyType = ['none', 'seller', 'brand', 'international'].includes(rawWarranty)
      ? rawWarranty
      : rawWarranty.includes('brand')
      ? 'brand'
      : rawWarranty.includes('seller')
      ? 'seller'
      : rawWarranty.includes('international')
      ? 'international'
      : 'none';

    const variants = Array.isArray(p.variants) ? (p.variants as Record<string, unknown>[]) : [];
    const totalStock =
      variants.length > 0
        ? variants.reduce((acc, v) => acc + Number(v.stock || 0), 0)
        : Number(p.stock_total || 0);

    await db.withTransaction(async (tx) => {
      await tx.query(
        `INSERT INTO products (
           id, category_id, brand_id, title_en, title_bn, slug, search_keywords, short_highlights, description_html,
           specifications, attribute_values, base_price, discount_price, discount_pct, stock_total,
           warranty_type, warranty_period, return_days, is_cod_available, is_free_delivery,
           is_mall, is_choice, status, shipped_from, weight_grams,
           is_returnable, return_shipping_payer, return_instructions
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28)`,
        [
          id,
          p.category_id || null,
          p.brand_id || null,
          p.title_en,
          p.title_bn || '',
          slug,
          p.search_keywords || '',
          p.short_highlights || '',
          sanitizeRichHtml(String(p.description_html || '')),
          JSON.stringify(p.specifications || []),
          JSON.stringify(p.attribute_values || {}),
          basePrice,
          discPrice,
          discPct,
          totalStock,
          warrantyType,
        p.warranty_period || '',
        Number(p.return_days ?? 7),
        p.is_cod_available !== false,
        Boolean(p.is_free_delivery),
        Boolean(p.is_mall),
        Boolean(p.is_choice),
        p.status || 'published',
        p.shipped_from || 'Dhaka',
        Number(p.weight_grams || 500),
        p.is_returnable !== false,
        p.return_shipping_payer === 'merchant' ? 'merchant' : 'customer',
        String(p.return_instructions || ''),
      ]
    );

    const images = Array.isArray(p.images) ? (p.images as Record<string, unknown>[]) : [];
    for (let i = 0; i < images.length; i++) {
      const img = images[i];
      await tx.query(
        `INSERT INTO product_images (id, product_id, primary_url, backup_url, storage_provider_id, backup_provider_id, sort_order, is_primary)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          crypto.randomUUID(),
          id,
          img.primary_url || img.primaryUrl,
          img.backup_url || img.backupUrl || null,
          img.storage_provider_id || img.primaryProviderId || null,
          img.backup_provider_id || img.backupProviderId || null,
          i,
          i === 0,
        ]
      );
    }

    for (const v of variants) {
      await tx.query(
        `INSERT INTO product_variants (id, product_id, sku, variant_name, attributes, price, discount_price, stock, image_url, is_active)
         VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,true)`,
        [
          crypto.randomUUID(),
          id,
          v.sku || `SKU-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
          v.variant_name || 'Standard',
          JSON.stringify(v.attributes || {}),
          Number(v.price || basePrice),
          v.discount_price ? Number(v.discount_price) : null,
          Number(v.stock || 0),
          v.image_url || null,
        ]
      );
    }
  });

    appCache.invalidatePrefix('home');
    await logAudit(req.admin!.sub, 'PRODUCT_CREATED', 'product', id, { title_en: p.title_en }, getClientIp(req));
    res.status(201).json({ id, slug });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Failed to create product' });
  }
});

router.patch('/products/:id', requirePermission('products.edit'), async (req, res) => {
  try {
    const p = req.body as Record<string, unknown>;
    const basePrice = Number(p.base_price);
    const discPrice = p.discount_price ? Number(p.discount_price) : null;
    const discPct = discPrice && discPrice < basePrice ? Math.round(((basePrice - discPrice) / basePrice) * 100) : 0;

    const rawWarranty = String(p.warranty_type || 'none');
    const warrantyType = ['none', 'seller', 'brand', 'international'].includes(rawWarranty)
      ? rawWarranty
      : rawWarranty.includes('brand')
      ? 'brand'
      : rawWarranty.includes('seller')
      ? 'seller'
      : rawWarranty.includes('international')
      ? 'international'
      : 'none';

    const variants = Array.isArray(p.variants) ? (p.variants as Record<string, unknown>[]) : null;
    const totalStock =
      variants && variants.length > 0
        ? variants.reduce((acc, v) => acc + Number(v.stock || 0), 0)
        : Number(p.stock_total ?? 0);

    await db.withTransaction(async (tx) => {
      await tx.query(
        `UPDATE products SET
           category_id = $1, brand_id = $2, title_en = $3, title_bn = $4, search_keywords = $5, short_highlights = $6,
           description_html = $7, specifications = $8::jsonb, attribute_values = $9::jsonb,
           base_price = $10, discount_price = $11, discount_pct = $12, stock_total = $13,
           warranty_type = $14, warranty_period = $15, return_days = $16, is_cod_available = $17,
           is_free_delivery = $18, is_mall = $19, is_choice = $20, status = $21, shipped_from = $22,
           weight_grams = $23, is_returnable = $24, return_shipping_payer = $25, return_instructions = $26,
           updated_at = NOW()
         WHERE id = $27`,
        [
          p.category_id || null,
          p.brand_id || null,
          p.title_en,
          p.title_bn || '',
          p.search_keywords || '',
          p.short_highlights || '',
          sanitizeRichHtml(String(p.description_html || '')),
          JSON.stringify(p.specifications || []),
          JSON.stringify(p.attribute_values || {}),
          basePrice,
          discPrice,
          discPct,
          totalStock,
          warrantyType,
        p.warranty_period || '',
        Number(p.return_days ?? 7),
        p.is_cod_available !== false,
        Boolean(p.is_free_delivery),
        Boolean(p.is_mall),
        Boolean(p.is_choice),
        p.status || 'published',
        p.shipped_from || 'Dhaka',
        Number(p.weight_grams || 500),
        p.is_returnable !== undefined ? Boolean(p.is_returnable) : true,
        p.return_shipping_payer === 'merchant' ? 'merchant' : 'customer',
        String(p.return_instructions ?? ''),
        req.params.id,
      ]
    );

    if (Array.isArray(p.images)) {
      await tx.query(`DELETE FROM product_images WHERE product_id = $1`, [req.params.id]);
      const images = p.images as Record<string, unknown>[];
      for (let i = 0; i < images.length; i++) {
        const img = images[i];
        await tx.query(
          `INSERT INTO product_images (id, product_id, primary_url, backup_url, sort_order, is_primary)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [crypto.randomUUID(), req.params.id, img.primary_url || img.primaryUrl, img.backup_url || img.backupUrl || null, i, i === 0]
        );
      }
    }

    if (variants) {
      await tx.query(`DELETE FROM product_variants WHERE product_id = $1`, [req.params.id]);
      for (const v of variants) {
        await tx.query(
          `INSERT INTO product_variants (id, product_id, sku, variant_name, attributes, price, discount_price, stock, image_url, is_active)
           VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,true)`,
          [
            crypto.randomUUID(),
            req.params.id,
            v.sku || `SKU-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
            v.variant_name || 'Standard',
            JSON.stringify(v.attributes || {}),
            Number(v.price || basePrice),
            v.discount_price ? Number(v.discount_price) : null,
            Number(v.stock || 0),
            v.image_url || null,
          ]
        );
      }
    }
  });

    appCache.invalidatePrefix('home');
    await logAudit(req.admin!.sub, 'PRODUCT_UPDATED', 'product', req.params.id, { title_en: p.title_en }, getClientIp(req));
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Failed to update product' });
  }
});

router.delete('/products/:id', requirePermission('products.edit'), async (req, res) => {
  try {
    await db.query(`DELETE FROM products WHERE id = $1`, [req.params.id]);
    appCache.invalidatePrefix('home');
    res.json({ ok: true });
  } catch (err) {
    // If referenced by past order_items (ON DELETE RESTRICT), archive instead of crashing
    const msg = (err as Error).message || '';
    if (msg.includes('foreign key') || msg.includes('violates') || (err as { code?: string }).code === '23503') {
      await db.query(`UPDATE products SET status = 'archived', updated_at = NOW() WHERE id = $1`, [req.params.id]);
      appCache.invalidatePrefix('home');
      return res.json({ ok: true, archived: true });
    }
    return res.status(400).json({ error: msg || 'Failed to delete product' });
  }
});

// Bulk CSV Export / Import
router.get('/products-csv/export', requirePermission('products.edit'), async (_req, res) => {
  const rows = await db.query<{
    title_en: string;
    title_bn: string;
    slug: string;
    base_price: string;
    discount_price: string | null;
    stock_total: number;
    status: string;
    shipped_from: string;
  }>(`SELECT title_en, title_bn, slug, base_price, discount_price, stock_total, status, shipped_from FROM products`);

  const header = 'title_en,title_bn,slug,base_price,discount_price,stock_total,status,shipped_from\n';
  const lines = rows.rows.map((r) =>
    [r.title_en, r.title_bn, r.slug, r.base_price, r.discount_price || '', r.stock_total, r.status, r.shipped_from]
      .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
      .join(',')
  );
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="products-export.csv"');
  res.send(header + lines.join('\n'));
});

router.post('/products-csv/import', requirePermission('products.create'), async (req, res) => {
  const { csvText } = req.body as { csvText?: string };
  if (!csvText) return res.status(400).json({ error: 'CSV content required' });
  const lines = csvText.trim().split(/\r?\n/);
  if (lines.length < 2) return res.status(400).json({ error: 'CSV has no data rows' });

  let imported = 0;
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').replace(/""/g, '"').trim());
    const [title_en, title_bn, slug, base_price, discount_price, stock_total, status, shipped_from] = cols;
    if (!title_en || !base_price) continue;
    const id = crypto.randomUUID();
    await db.query(
      `INSERT INTO products (id, title_en, title_bn, slug, base_price, discount_price, stock_total, status, shipped_from)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (slug) DO NOTHING`,
      [
        id,
        title_en,
        title_bn || '',
        slug || `${title_en.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${id.slice(0, 5)}`,
        Number(base_price),
        discount_price ? Number(discount_price) : null,
        Number(stock_total || 0),
        status === 'draft' ? 'draft' : 'published',
        shipped_from || 'Dhaka',
      ]
    );
    imported++;
  }
  appCache.invalidatePrefix('home');
  res.json({ imported });
});

// 2.5 Flash Sales & Vouchers
router.get('/flash-sales', async (_req, res) => {
  const [sales, items] = await Promise.all([
    db.query(`SELECT * FROM flash_sales ORDER BY start_time DESC`),
    db.query(
      `SELECT fsi.*, p.title_en, p.base_price FROM flash_sale_items fsi JOIN products p ON p.id = fsi.product_id`
    ),
  ]);
  res.json({ sales: sales.rows, items: items.rows });
});

router.post('/flash-sales', requirePermission('flash_sales.manage'), async (req, res) => {
  const { title, start_time, end_time, items } = req.body as {
    title: string;
    start_time: string;
    end_time: string;
    items: { product_id: string; flash_price: number; stock_limit: number }[];
  };
  if (!title || !start_time || !end_time) return res.status(400).json({ error: 'Title and schedule required' });
  const id = crypto.randomUUID();
  await db.withTransaction(async (tx) => {
    await tx.query(
      `INSERT INTO flash_sales (id, title, start_time, end_time, is_active) VALUES ($1,$2,$3,$4,true)`,
      [id, title, start_time, end_time]
    );
    for (const item of items || []) {
      await tx.query(
        `INSERT INTO flash_sale_items (id, flash_sale_id, product_id, flash_price, stock_limit)
         VALUES ($1,$2,$3,$4,$5)`,
        [crypto.randomUUID(), id, item.product_id, Number(item.flash_price), Number(item.stock_limit || 10)]
      );
    }
  });
  appCache.invalidatePrefix('home');
  res.status(201).json({ id });
});

router.delete('/flash-sales/:id', requirePermission('flash_sales.manage'), async (req, res) => {
  await db.query(`DELETE FROM flash_sales WHERE id = $1`, [req.params.id]);
  appCache.invalidatePrefix('home');
  res.json({ ok: true });
});

router.post('/flash-sales/:id/items', requirePermission('flash_sales.manage'), async (req, res) => {
  const { product_id, flash_price, stock_limit } = req.body as {
    product_id?: string;
    flash_price?: number;
    stock_limit?: number;
  };
  if (!product_id || !flash_price || Number(flash_price) <= 0) {
    return res.status(400).json({ error: 'Listed product and valid flash price are required' });
  }
  const prodExists = await db.query(`SELECT id FROM products WHERE id = $1 LIMIT 1`, [product_id]);
  if (prodExists.rows.length === 0) return res.status(404).json({ error: 'Selected product does not exist' });
  const itemId = crypto.randomUUID();
  await db.query(
    `INSERT INTO flash_sale_items (id, flash_sale_id, product_id, flash_price, stock_limit)
     VALUES ($1,$2,$3,$4,$5)`,
    [itemId, req.params.id, product_id, Number(flash_price), Math.max(1, Number(stock_limit || 10))]
  );
  appCache.invalidatePrefix('home');
  res.status(201).json({ id: itemId });
});

router.delete('/flash-sales/:id/items/:itemId', requirePermission('flash_sales.manage'), async (req, res) => {
  await db.query(`DELETE FROM flash_sale_items WHERE id = $1 AND flash_sale_id = $2`, [req.params.itemId, req.params.id]);
  appCache.invalidatePrefix('home');
  res.json({ ok: true });
});

router.get('/vouchers', async (_req, res) => {
  const rows = await db.query(`SELECT * FROM vouchers ORDER BY expires_at DESC`);
  res.json({ vouchers: rows.rows });
});

router.post('/vouchers', requirePermission('vouchers.manage'), async (req, res) => {
  const v = req.body as Record<string, unknown>;
  if (!v.code || !v.expires_at) return res.status(400).json({ error: 'Voucher code and expiry required' });
  const id = crypto.randomUUID();
  const productIds = Array.isArray(v.applicable_product_ids)
    ? v.applicable_product_ids.map((x) => String(x).trim()).filter(Boolean)
    : [];
  const exists = await db.query(`SELECT 1 FROM vouchers WHERE UPPER(code) = UPPER($1) LIMIT 1`, [String(v.code).trim()]);
  if (exists.rows.length > 0) return res.status(409).json({ error: 'Coupon code already exists' });

  await db.query(
    `INSERT INTO vouchers (id, code, type, value, min_spend, max_discount, usage_limit, per_user_limit, expires_at, is_active, applicable_product_ids)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true,$10::jsonb)`,
    [
      id,
      String(v.code).toUpperCase().trim(),
      v.type || 'fixed',
      Number(v.value || 0),
      Number(v.min_spend || 0),
      v.max_discount !== undefined && v.max_discount !== '' && v.max_discount !== null ? Number(v.max_discount) : null,
      Math.max(1, Number(v.usage_limit || 100)),
      Math.max(1, Number(v.per_user_limit || 1)),
      v.expires_at,
      JSON.stringify(productIds),
    ]
  );
  res.status(201).json({ id });
});

router.patch('/vouchers/:id', requirePermission('vouchers.manage'), async (req, res) => {
  const v = req.body as Record<string, unknown>;
  const hasProducts = Array.isArray(v.applicable_product_ids);
  const productIds = hasProducts
    ? (v.applicable_product_ids as unknown[]).map((x) => String(x).trim()).filter(Boolean)
    : null;
  await db.query(
    `UPDATE vouchers SET
       is_active = COALESCE($1, is_active),
       usage_limit = COALESCE($2, usage_limit),
       per_user_limit = COALESCE($3, per_user_limit),
       applicable_product_ids = COALESCE($4::jsonb, applicable_product_ids)
     WHERE id = $5`,
    [
      typeof v.is_active === 'boolean' ? v.is_active : null,
      v.usage_limit !== undefined ? Math.max(1, Number(v.usage_limit)) : null,
      v.per_user_limit !== undefined ? Math.max(1, Number(v.per_user_limit)) : null,
      productIds ? JSON.stringify(productIds) : null,
      req.params.id,
    ]
  );
  res.json({ ok: true });
});

router.delete('/vouchers/:id', requirePermission('vouchers.manage'), async (req, res) => {
  await db.query(`DELETE FROM vouchers WHERE id = $1`, [req.params.id]);
  res.json({ ok: true });
});

// 2.6 Orders, Manual Verification, Courier Booking & Returns
router.get('/orders', requirePermission('orders.read'), async (req, res) => {
  const status = String(req.query.status || '').trim();
  const rows = await db.query(
    `SELECT o.*, u.name AS customer_name, u.email AS customer_email,
            pt.trx_id, pt.sender_number, pt.status AS trx_status,
            cb.courier_name, cb.consignment_id, cb.tracking_code, cb.courier_status
     FROM orders o
     JOIN users u ON u.id = o.user_id
     LEFT JOIN payment_transactions pt ON pt.order_id = o.id
     LEFT JOIN courier_bookings cb ON cb.order_id = o.id
     WHERE ($1 = '' OR o.order_status = $1)
     ORDER BY o.created_at DESC LIMIT 200`,
    [status]
  );
  const ids = rows.rows.map((r) => (r as { id: string }).id);
  const items = ids.length ? await db.query(`SELECT * FROM order_items WHERE order_id = ANY($1::text[])`, [ids]) : { rows: [] };
  res.json({ orders: rows.rows, items: items.rows });
});

router.patch('/orders/:id', requirePermission('orders.update'), async (req, res) => {
  const { order_status, note } = req.body as { order_status?: string; note?: string };
  if (!order_status) return res.status(400).json({ error: 'order_status required' });

  const oRes = await db.query<{ user_id: string; order_number: string }>(
    `UPDATE orders SET order_status = $1, updated_at = NOW() WHERE id = $2 RETURNING user_id, order_number`,
    [order_status, req.params.id]
  );
  if (oRes.rows.length === 0) return res.status(404).json({ error: 'Order not found' });
  const order = oRes.rows[0];

  await db.query(
    `INSERT INTO order_status_history (id, order_id, status, note, changed_by) VALUES ($1,$2,$3,$4,$5)`,
    [crypto.randomUUID(), req.params.id, order_status, note || `Status updated to ${order_status}`, req.admin!.sub]
  );

  // Award Loyalty Coins upon delivery
  if (order_status === 'delivered') {
    const [ordAmt, loyRes] = await Promise.all([
      db.query<{ total_amount: string }>(`SELECT total_amount FROM orders WHERE id = $1`, [req.params.id]),
      db.query<{ value: Record<string, unknown> }>(`SELECT value FROM site_settings WHERE key = 'loyalty_config' LIMIT 1`),
    ]);
    const rate = Number(loyRes.rows[0]?.value?.coins_per_100_bdt || 1);
    const earned = Math.floor((Number(ordAmt.rows[0]?.total_amount || 0) / 100) * rate);
    if (earned > 0) {
      await db.query(`UPDATE users SET coins_balance = coins_balance + $1 WHERE id = $2`, [earned, order.user_id]);
    }
    await db.query(`UPDATE orders SET payment_status = 'paid' WHERE id = $1 AND payment_status <> 'refunded'`, [req.params.id]);
  }

  // Real-time Notification + Email
  const notifId = crypto.randomUUID();
  await db.query(
    `INSERT INTO notifications (id, user_id, title, body, link, channel) VALUES ($1,$2,$3,$4,'/account/orders','in_app')`,
    [notifId, order.user_id, `Order ${order.order_number}: ${order_status}`, note || `Your order status is now ${order_status}.`]
  );
  realtime.emitToUser(order.user_id, 'notification:new', {
    id: notifId,
    title: `Order ${order.order_number} Updated`,
    body: `Status: ${order_status}`,
  });
  realtime.emitToUser(order.user_id, 'order:status_changed', { orderNumber: order.order_number, status: order_status });
  sendWebPushToUsers([order.user_id], {
    title: `Order ${order.order_number}: ${order_status}`,
    body: note || `Your order status is now ${order_status}.`,
    link: '/account/orders',
  }).catch(() => {});

  const cust = await db.query<{ email: string | null; name: string }>(`SELECT email, name FROM users WHERE id = $1`, [order.user_id]);
  if (cust.rows[0]?.email) {
    renderAndSendTemplate('order_update', cust.rows[0].email, {
      user_name: cust.rows[0].name,
      order_number: order.order_number,
      order_status,
      tracking_url: `${req.headers.origin || ''}/track-order`,
    }).catch(() => {});
  }

  await logAudit(req.admin!.sub, 'ORDER_STATUS_UPDATED', 'order', req.params.id, { order_status }, getClientIp(req));
  res.json({ ok: true });
});

router.post('/orders/:id/verify-payment', requirePermission('orders.update'), async (req, res) => {
  const { decision } = req.body as { decision: 'approve' | 'reject' };
  const status = decision === 'approve' ? 'verified' : 'rejected';
  await db.withTransaction(async (tx) => {
    await tx.query(`UPDATE payment_transactions SET status = $1, verified_by = $2 WHERE order_id = $3`, [
      status,
      req.admin!.sub,
      req.params.id,
    ]);
    if (decision === 'approve') {
      await tx.query(`UPDATE orders SET payment_status = 'paid', order_status = 'confirmed', updated_at = NOW() WHERE id = $1`, [
        req.params.id,
      ]);
    } else {
      await tx.query(`UPDATE orders SET payment_status = 'failed', updated_at = NOW() WHERE id = $1`, [req.params.id]);
    }
  });
  await logAudit(req.admin!.sub, 'PAYMENT_VERIFIED', 'order', req.params.id, { decision }, getClientIp(req));
  res.json({ ok: true });
});

router.post('/orders/:id/book-courier', requirePermission('courier.book'), async (req, res) => {
  const { courier } = req.body as { courier?: 'steadfast' | 'pathao' | 'redx' | 'custom' };
  const oRes = await db.query<{
    id: string;
    order_number: string;
    due_cod_amount: string;
    shipping_address: { full_name: string; phone: string; division: string; district: string; area: string; street_address: string };
  }>(`SELECT id, order_number, due_cod_amount, shipping_address FROM orders WHERE id = $1 LIMIT 1`, [req.params.id]);

  if (oRes.rows.length === 0) return res.status(404).json({ error: 'Order not found' });
  const o = oRes.rows[0];
  const fullAddr = `${o.shipping_address.street_address}, ${o.shipping_address.area}, ${o.shipping_address.district}, ${o.shipping_address.division}`;

  try {
    const booked = await bookParcelWithCourier({
      courier: courier || 'steadfast',
      orderNumber: o.order_number,
      recipientName: o.shipping_address.full_name,
      recipientPhone: o.shipping_address.phone,
      recipientAddress: fullAddr,
      codAmount: Number(o.due_cod_amount || 0),
    });

    await db.withTransaction(async (tx) => {
      await tx.query(
        `INSERT INTO courier_bookings (id, order_id, courier_name, consignment_id, tracking_code, cod_amount, courier_status, booked_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (order_id) DO UPDATE SET
           courier_name = EXCLUDED.courier_name, consignment_id = EXCLUDED.consignment_id,
           tracking_code = EXCLUDED.tracking_code, courier_status = EXCLUDED.courier_status, updated_at = NOW()`,
        [
          crypto.randomUUID(),
          o.id,
          courier || 'steadfast',
          booked.consignmentId,
          booked.trackingCode,
          Number(o.due_cod_amount || 0),
          booked.status,
          req.admin!.sub,
        ]
      );
      await tx.query(`UPDATE orders SET order_status = 'shipped', updated_at = NOW() WHERE id = $1`, [o.id]);
      await tx.query(
        `INSERT INTO order_status_history (id, order_id, status, note, changed_by) VALUES ($1,$2,'shipped',$3,$4)`,
        [crypto.randomUUID(), o.id, `Booked with ${courier || 'steadfast'} (${booked.trackingCode})`, req.admin!.sub]
      );
    });

    await logAudit(req.admin!.sub, 'COURIER_BOOKED', 'order', o.id, { courier, trackingCode: booked.trackingCode }, getClientIp(req));
    res.json({ ok: true, booking: booked });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.get('/returns', requirePermission('returns.manage'), async (_req, res) => {
  const rows = await db.query(
    `SELECT r.*,
            COALESCE(r.order_number, o.order_number) AS order_number,
            o.total_amount,
            COALESCE(r.customer_name, u.name) AS customer_name,
            COALESCE(r.customer_phone, u.phone) AS customer_phone
     FROM returns_refunds r
     LEFT JOIN orders o ON o.id = r.order_id
     LEFT JOIN users u ON u.id = r.user_id
     ORDER BY r.created_at DESC`
  );
  res.json({ returns: rows.rows });
});

router.patch('/returns/:id', requirePermission('returns.manage'), async (req, res) => {
  const { status, admin_note, restock } = req.body as { status: string; admin_note?: string; restock?: boolean };
  const retRes = await db.query<{ order_id: string }>(
    `UPDATE returns_refunds SET status = $1, admin_note = $2 WHERE id = $3 RETURNING order_id`,
    [status, admin_note || '', req.params.id]
  );
  if (retRes.rows.length === 0) return res.status(404).json({ error: 'Return request not found' });

  if (status === 'refunded' || (status === 'approved' && restock)) {
    const oid = retRes.rows[0].order_id;
    await db.query(`UPDATE orders SET order_status = 'returned', payment_status = CASE WHEN $1 = 'refunded' THEN 'refunded' ELSE payment_status END WHERE id = $2`, [
      status,
      oid,
    ]);
    if (restock) {
      const items = await db.query<{ product_id: string; variant_id: string | null; quantity: number }>(
        `SELECT product_id, variant_id, quantity FROM order_items WHERE order_id = $1`,
        [oid]
      );
      for (const item of items.rows) {
        if (item.variant_id) {
          await db.query(`UPDATE product_variants SET stock = stock + $1 WHERE id = $2`, [item.quantity, item.variant_id]);
        }
        await db.query(`UPDATE products SET stock_total = stock_total + $1 WHERE id = $2`, [item.quantity, item.product_id]);
      }
    }
  }
  res.json({ ok: true });
});

// 2.7 Customers, Security Blocks, Reviews, Q&A, Live Support Chat
router.get('/customers', requirePermission('customers.read'), async (_req, res) => {
  const [custs, blocks] = await Promise.all([
    db.query(
      `SELECT u.id, u.name, u.email, u.phone, u.coins_balance, u.is_banned, u.ban_reason, u.created_at,
              COUNT(o.id)::int AS order_count, COALESCE(SUM(o.total_amount), 0)::numeric AS total_spent
       FROM users u LEFT JOIN orders o ON o.user_id = u.id
       WHERE u.role = 'customer'
       GROUP BY u.id ORDER BY u.created_at DESC LIMIT 200`
    ),
    db.query(`SELECT * FROM security_blocks ORDER BY created_at DESC`),
  ]);
  res.json({ customers: custs.rows, blocks: blocks.rows });
});

router.patch('/customers/:id', requirePermission('security.block_user'), async (req, res) => {
  const { is_banned, ban_reason, coins_balance } = req.body as {
    is_banned?: boolean;
    ban_reason?: string;
    coins_balance?: number;
  };
  await db.query(
    `UPDATE users SET
       is_banned = COALESCE($1, is_banned),
       ban_reason = COALESCE($2, ban_reason),
       coins_balance = COALESCE($3, coins_balance),
       updated_at = NOW()
     WHERE id = $4 AND role = 'customer'`,
    [is_banned ?? null, ban_reason ?? null, coins_balance ?? null, req.params.id]
  );
  res.json({ ok: true });
});

router.post('/security/blocks', requirePermission('security.block_user'), async (req, res) => {
  const { type, value, reason } = req.body as { type: 'ip' | 'phone' | 'email'; value: string; reason?: string };
  if (!type || !value) return res.status(400).json({ error: 'Block type and value required' });
  await db.query(
    `INSERT INTO security_blocks (id, type, value, reason, blocked_by) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (value) DO NOTHING`,
    [crypto.randomUUID(), type, value.trim().toLowerCase(), reason || 'Blocked by admin', req.admin!.sub]
  );
  res.status(201).json({ ok: true });
});

router.delete('/security/blocks/:id', requirePermission('security.block_user'), async (req, res) => {
  await db.query(`DELETE FROM security_blocks WHERE id = $1`, [req.params.id]);
  res.json({ ok: true });
});

router.get('/reviews', requirePermission('reviews.moderate'), async (_req, res) => {
  const [reviews, questions] = await Promise.all([
    db.query(
      `SELECT r.*, u.name AS customer_name, p.title_en AS product_title
       FROM reviews r JOIN users u ON u.id = r.user_id JOIN products p ON p.id = r.product_id
       ORDER BY r.created_at DESC LIMIT 100`
    ),
    db.query(
      `SELECT q.*, u.name AS customer_name, p.title_en AS product_title
       FROM product_questions q JOIN users u ON u.id = q.user_id JOIN products p ON p.id = q.product_id
       ORDER BY q.created_at DESC LIMIT 100`
    ),
  ]);
  res.json({ reviews: reviews.rows, questions: questions.rows });
});

router.patch('/reviews/:id', requirePermission('reviews.moderate'), async (req, res) => {
  const { admin_reply, is_approved } = req.body as { admin_reply?: string; is_approved?: boolean };
  const trimmedReply = typeof admin_reply === 'string' ? admin_reply.trim() : null;
  if (typeof admin_reply === 'string' && !trimmedReply) {
    return res.status(400).json({ error: 'Reply text cannot be empty' });
  }
  const updated = await db.query<{ id: string; product_id: string; admin_reply: string | null; is_approved: boolean }>(
    `UPDATE reviews SET admin_reply = COALESCE($1, admin_reply), is_approved = COALESCE($2, is_approved) WHERE id = $3 RETURNING id, product_id, admin_reply, is_approved`,
    [trimmedReply, typeof is_approved === 'boolean' ? is_approved : null, req.params.id]
  );
  if (updated.rows.length === 0) return res.status(404).json({ error: 'Review not found' });

  if (typeof is_approved === 'boolean') {
    const pid = updated.rows[0].product_id;
    await db.query(
      `UPDATE products SET
         rating_count = (SELECT COUNT(*) FROM reviews WHERE product_id = $1 AND is_approved = true),
         rating_avg = COALESCE((SELECT ROUND(AVG(rating)::numeric, 2) FROM reviews WHERE product_id = $1 AND is_approved = true), 0)
       WHERE id = $1`,
      [pid]
    );
    appCache.invalidatePrefix('home');
  }
  res.json({ ok: true, review: updated.rows[0] });
});

router.post('/questions/:id/answer', requirePermission('qa.reply'), async (req, res) => {
  const { answer } = req.body as { answer?: string };
  if (!answer || !answer.trim()) return res.status(400).json({ error: 'Answer text required' });
  const r = await db.query(
    `UPDATE product_questions SET answer = $1, answered_by = $2, answered_at = NOW() WHERE id = $3`,
    [answer.trim(), req.admin!.sub, req.params.id]
  );
  if (r.rowCount === 0) return res.status(404).json({ error: 'Question not found' });
  res.json({ ok: true });
});

router.get('/chat/conversations', requirePermission('chat.reply'), async (_req, res) => {
  const rows = await db.query(
    `SELECT c.*, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone
     FROM chat_conversations c JOIN users u ON u.id = c.customer_id
     ORDER BY c.last_message_at DESC`
  );
  res.json({ conversations: rows.rows });
});

router.get('/chat/conversations/:id/messages', requirePermission('chat.reply'), async (req, res) => {
  const rows = await db.query(
    `SELECT m.*, u.name AS sender_name, u.role AS sender_role, p.title_en AS product_title, p.slug AS product_slug
     FROM chat_messages m JOIN users u ON u.id = m.sender_id LEFT JOIN products p ON p.id = m.product_id
     WHERE m.conversation_id = $1 ORDER BY m.created_at ASC`,
    [req.params.id]
  );
  res.json({ messages: rows.rows });
});

router.post('/chat/conversations/:id/messages', requirePermission('chat.reply'), async (req, res) => {
  const { message } = req.body as { message?: string };
  if (!message || !message.trim()) return res.status(400).json({ error: 'Message required' });

  const convRes = await db.query<{ customer_id: string }>(`SELECT customer_id FROM chat_conversations WHERE id = $1 LIMIT 1`, [
    req.params.id,
  ]);
  if (convRes.rows.length === 0) return res.status(404).json({ error: 'Conversation not found' });

  const msgId = crypto.randomUUID();
  await db.query(
    `INSERT INTO chat_messages (id, conversation_id, sender_id, message) VALUES ($1,$2,$3,$4)`,
    [msgId, req.params.id, req.admin!.sub, message.trim()]
  );
  await db.query(`UPDATE chat_conversations SET last_message = $1, last_message_at = NOW() WHERE id = $2`, [
    message.trim(),
    req.params.id,
  ]);

  const payload = {
    id: msgId,
    conversation_id: req.params.id,
    sender_id: req.admin!.sub,
    sender_name: 'Store Support',
    sender_role: 'admin',
    message: message.trim(),
    created_at: new Date().toISOString(),
  };
  realtime.emitToUser(convRes.rows[0].customer_id, 'chat:message', payload);
  realtime.emitToAdmins('chat:message', payload);
  sendWebPushToUsers([convRes.rows[0].customer_id], {
    title: 'New message from Store Support',
    body: message.trim().slice(0, 140),
    link: '/account/chat',
  }).catch(() => {});
  res.status(201).json({ message: payload });
});

// 2.8 Notifications & Broadcast
router.get('/notifications/broadcasts', requirePermission('notifications.broadcast'), async (_req, res) => {
  const rows = await db.query(`SELECT * FROM broadcast_campaigns ORDER BY created_at DESC LIMIT 50`);
  res.json({ campaigns: rows.rows });
});

router.delete('/notifications/broadcasts/:id', requirePermission('notifications.broadcast'), async (req, res) => {
  await db.query(`DELETE FROM broadcast_campaigns WHERE id = $1`, [req.params.id]);
  res.json({ ok: true });
});

router.post('/notifications/broadcast', requirePermission('notifications.broadcast'), async (req, res) => {
  const {
    title,
    body,
    link,
    target_audience,
    selected_user_ids,
    channels,
    coupon_code,
    coupon_discount_type,
    coupon_discount_value,
    coupon_usage_limit,
    required_product_id,
    free_gift_product_id,
    target_product_ids,
  } = req.body as {
    title: string;
    body: string;
    link?: string;
    target_audience: 'all_customers' | 'selected_customers' | 'admins';
    selected_user_ids?: string[];
    channels: ('in_app' | 'push' | 'email')[];
    coupon_code?: string;
    coupon_discount_type?: 'percent' | 'fixed' | 'free_gift';
    coupon_discount_value?: number;
    coupon_usage_limit?: number;
    required_product_id?: string;
    free_gift_product_id?: string;
    target_product_ids?: string[];
  };
  const safeAudience = target_audience || 'all_customers';
  const safeChannels: ('in_app' | 'push' | 'email')[] = Array.isArray(channels) && channels.length > 0 ? channels : ['in_app'];
  if (!title || !body) return res.status(400).json({ error: 'Title and message body required' });

  // Optional: Automatically provision/sync attached Coupon or BOGO Free Gift Voucher
  const cleanCode = coupon_code ? coupon_code.toUpperCase().trim().replace(/[^A-Z0-9_-]/g, '') : '';
  let attachedGiftTitle: string | null = null;

  if (cleanCode) {
    const expiresAt = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
    const existingVoucher = await db.query<{ id: string }>(`SELECT id FROM vouchers WHERE UPPER(code) = UPPER($1) LIMIT 1`, [cleanCode]);

    if (coupon_discount_type === 'free_gift' || free_gift_product_id) {
      if (free_gift_product_id) {
        const gProd = await db.query<{ title_en: string }>(`SELECT title_en FROM products WHERE id = $1 LIMIT 1`, [free_gift_product_id]);
        attachedGiftTitle = gProd.rows[0]?.title_en || 'Free Gift Item';
      }
      if (existingVoucher.rows.length > 0) {
        await db.query(
          `UPDATE vouchers
           SET type = 'free_gift', value = 0, free_gift_product_id = $1, required_product_id = $2, gift_product_title = $3,
               usage_limit = $4, per_user_limit = 1, is_active = true, expires_at = $5
           WHERE id = $6`,
          [
            free_gift_product_id || null,
            required_product_id || null,
            attachedGiftTitle,
            coupon_usage_limit || 50,
            expiresAt,
            existingVoucher.rows[0].id,
          ]
        );
      } else {
        await db.query(
          `INSERT INTO vouchers (
             id, code, type, value, min_spend, usage_limit, per_user_limit, expires_at,
             is_active, free_gift_product_id, required_product_id, gift_product_title
           ) VALUES ($1,$2,'free_gift',0,0,$3,1,$4,true,$5,$6,$7)`,
          [
            crypto.randomUUID(),
            cleanCode,
            coupon_usage_limit || 50,
            expiresAt,
            free_gift_product_id || null,
            required_product_id || null,
            attachedGiftTitle,
          ]
        );
      }
    } else if (coupon_discount_type === 'percent' || coupon_discount_type === 'fixed') {
      const scopedTargets = Array.isArray(target_product_ids) ? target_product_ids : [];
      if (existingVoucher.rows.length > 0) {
        await db.query(
          `UPDATE vouchers
           SET type = $1, value = $2, usage_limit = $3, per_user_limit = 1, applicable_product_ids = $4::jsonb, is_active = true, expires_at = $5
           WHERE id = $6`,
          [
            coupon_discount_type,
            Number(coupon_discount_value || 0),
            coupon_usage_limit || 50,
            JSON.stringify(scopedTargets),
            expiresAt,
            existingVoucher.rows[0].id,
          ]
        );
      } else {
        await db.query(
          `INSERT INTO vouchers (
             id, code, type, value, min_spend, usage_limit, per_user_limit, expires_at, is_active, applicable_product_ids
           ) VALUES ($1,$2,$3,$4,0,$5,1,$6,true,$7::jsonb)`,
          [
            crypto.randomUUID(),
            cleanCode,
            coupon_discount_type,
            Number(coupon_discount_value || 0),
            coupon_usage_limit || 50,
            expiresAt,
            JSON.stringify(scopedTargets),
          ]
        );
      }
    }
  }

  let targets: { id: string; email: string | null; name: string }[] = [];
  if (safeAudience === 'admins') {
    const r = await db.query<{ id: string; email: string | null; name: string }>(
      `SELECT id, email, name FROM users WHERE role IN ('admin', 'sub_admin') AND is_banned = false`
    );
    targets = r.rows;
  } else if (safeAudience === 'selected_customers' && Array.isArray(selected_user_ids) && selected_user_ids.length > 0) {
    const r = await db.query<{ id: string; email: string | null; name: string }>(
      `SELECT id, email, name FROM users WHERE id = ANY($1::text[]) AND is_banned = false`,
      [selected_user_ids]
    );
    targets = r.rows;
  } else {
    const r = await db.query<{ id: string; email: string | null; name: string }>(
      `SELECT id, email, name FROM users WHERE role = 'customer' AND is_banned = false`
    );
    targets = r.rows;
  }

  let sentCount = 0;
  for (const user of targets) {
    if (safeChannels.includes('in_app')) {
      const nid = crypto.randomUUID();
      await db.query(
        `INSERT INTO notifications (id, user_id, title, body, link, channel) VALUES ($1,$2,$3,$4,$5,'in_app')`,
        [nid, user.id, title, body, link || '/']
      );
      realtime.emitToUser(user.id, 'notification:new', { id: nid, title, body, link: link || '/' });
    }
    if (safeChannels.includes('email') && user.email) {
      await sendEmailWithRotation(user.email, title, `<h3>${title}</h3><p>${body}</p>`).catch(() => {});
    }
    sentCount++;
  }

  let pushResult = { sent: 0, failed: 0 };
  if (safeChannels.includes('push') && targets.length > 0) {
    pushResult = await sendWebPushToUsers(
      targets.map((u) => u.id),
      { title, body, link: link || '/' }
    ).catch(() => ({ sent: 0, failed: 0 }));
  }

  const campaignId = crypto.randomUUID();
  await db.query(
    `INSERT INTO broadcast_campaigns (
       id, title, body, link, target_audience, channels, sent_count, sent_by,
       coupon_code, coupon_discount_type, coupon_discount_value, coupon_usage_limit,
       required_product_id, free_gift_product_id, target_product_ids
     ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb)`,
    [
      campaignId,
      title,
      body,
      link || '',
      safeAudience,
      JSON.stringify(safeChannels),
      sentCount,
      req.admin!.sub,
      cleanCode || null,
      coupon_discount_type || null,
      coupon_discount_value ? Number(coupon_discount_value) : null,
      coupon_usage_limit ? Number(coupon_usage_limit) : null,
      required_product_id || null,
      free_gift_product_id || null,
      JSON.stringify(target_product_ids || []),
    ]
  );

  // Instant Real-Time Broadcast to all storefront visitors
  realtime.broadcastPublic('notification:broadcast', {
    id: campaignId,
    title,
    body,
    link: link || '',
    coupon_code: cleanCode || null,
    coupon_discount_type: coupon_discount_type || null,
    coupon_discount_value: coupon_discount_value || null,
    coupon_usage_limit: coupon_usage_limit || null,
    required_product_id: required_product_id || null,
    free_gift_product_id: free_gift_product_id || null,
    created_at: new Date().toISOString(),
  });

  res.status(201).json({ ok: true, campaignId, sentCount, pushSent: pushResult.sent });
});

export default router;
