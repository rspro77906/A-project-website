import crypto from 'crypto';
import { Router } from 'express';
import { appCache } from '../cache.ts';
import { sanitizeRichHtml, verifyHmacSignature } from '../crypto.ts';
import { db } from '../db/manager.ts';
import { renderAndSendTemplate } from '../email/manager.ts';
import {
  executeBkashPayment,
  getPaymentSecrets,
  initiateOnlinePayment,
  validateSslcommerzPayment,
  verifyNagadPayment,
} from '../integrations/payments.ts';
import { getVapidPublicKey } from '../realtime/push.ts';
import { realtime } from '../realtime/ws.ts';
import {
  getClientIp,
  isBlockedIdentity,
  rateLimit,
  requireCustomerAuth,
  verifyTurnstileToken,
} from '../security/middleware.ts';
import { uploadImageWithMirror } from '../storage/manager.ts';
import multer from 'multer';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

// Cart
router.get('/cart', requireCustomerAuth, async (req, res) => {
  const rows = await db.query(
    `SELECT ci.id, ci.product_id, ci.variant_id, ci.quantity, ci.is_selected,
            p.title_en, p.title_bn, p.slug, p.base_price, p.discount_price, p.stock_total, p.is_free_delivery, p.is_cod_available, p.weight_grams,
            pv.variant_name, pv.price AS variant_price, pv.discount_price AS variant_discount_price, pv.stock AS variant_stock, pv.image_url AS variant_image,
            (SELECT primary_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC LIMIT 1) AS primary_image,
            (SELECT backup_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC LIMIT 1) AS backup_image
     FROM cart_items ci
     JOIN products p ON p.id = ci.product_id
     LEFT JOIN product_variants pv ON pv.id = ci.variant_id
     WHERE ci.user_id = $1
     ORDER BY ci.created_at DESC`,
    [req.customer!.sub]
  );
  res.json({ items: rows.rows });
});

router.post('/cart/items', requireCustomerAuth, async (req, res) => {
  const { productId, variantId, quantity = 1 } = req.body as {
    productId?: string;
    variantId?: string | null;
    quantity?: number;
  };
  if (!productId || quantity < 1) return res.status(400).json({ error: 'Valid productId and quantity required' });

  const existing = await db.query<{ id: string; quantity: number }>(
    `SELECT id, quantity FROM cart_items
     WHERE user_id = $1 AND product_id = $2 AND ($3::text IS NULL AND variant_id IS NULL OR variant_id = $3)
     LIMIT 1`,
    [req.customer!.sub, productId, variantId || null]
  );

  if (existing.rows.length > 0) {
    await db.query(`UPDATE cart_items SET quantity = quantity + $1, is_selected = true WHERE id = $2`, [
      quantity,
      existing.rows[0].id,
    ]);
  } else {
    await db.query(
      `INSERT INTO cart_items (id, user_id, product_id, variant_id, quantity, is_selected)
       VALUES ($1, $2, $3, $4, $5, true)`,
      [crypto.randomUUID(), req.customer!.sub, productId, variantId || null, quantity]
    );
  }
  res.json({ ok: true });
});

router.post('/cart/merge', requireCustomerAuth, async (req, res) => {
  const { items } = req.body as { items?: { productId: string; variantId?: string | null; quantity: number }[] };
  if (Array.isArray(items)) {
    for (const item of items) {
      if (!item.productId || item.quantity < 1) continue;
      const existing = await db.query<{ id: string }>(
        `SELECT id FROM cart_items WHERE user_id = $1 AND product_id = $2 AND ($3::text IS NULL AND variant_id IS NULL OR variant_id = $3) LIMIT 1`,
        [req.customer!.sub, item.productId, item.variantId || null]
      );
      if (existing.rows.length > 0) {
        await db.query(`UPDATE cart_items SET quantity = quantity + $1 WHERE id = $2`, [item.quantity, existing.rows[0].id]);
      } else {
        await db.query(
          `INSERT INTO cart_items (id, user_id, product_id, variant_id, quantity, is_selected) VALUES ($1, $2, $3, $4, $5, true)`,
          [crypto.randomUUID(), req.customer!.sub, item.productId, item.variantId || null, item.quantity]
        );
      }
    }
  }
  res.json({ ok: true });
});

router.patch('/cart/items/:id', requireCustomerAuth, async (req, res) => {
  const { quantity, isSelected } = req.body as { quantity?: number; isSelected?: boolean };
  if (quantity !== undefined && quantity < 1) return res.status(400).json({ error: 'Quantity must be at least 1' });
  await db.query(
    `UPDATE cart_items SET
       quantity = COALESCE($1, quantity),
       is_selected = COALESCE($2, is_selected)
     WHERE id = $3 AND user_id = $4`,
    [quantity ?? null, isSelected ?? null, req.params.id, req.customer!.sub]
  );
  res.json({ ok: true });
});

router.delete('/cart/items/:id', requireCustomerAuth, async (req, res) => {
  await db.query(`DELETE FROM cart_items WHERE id = $1 AND user_id = $2`, [req.params.id, req.customer!.sub]);
  res.json({ ok: true });
});

// Voucher validation (supports storewide, product-specific & BOGO free_gift coupons)
router.post('/vouchers/validate', requireCustomerAuth, async (req, res) => {
  const { code, subtotal, items } = req.body as {
    code?: string;
    subtotal?: number;
    items?: { productId: string; price?: number; unit_price?: number; quantity?: number }[];
  };
  if (!code) return res.status(400).json({ error: 'Voucher code required' });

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
  }>(
    `SELECT id, code, type, value, min_spend, max_discount, usage_limit, used_count, per_user_limit,
            COALESCE(applicable_product_ids, '[]'::jsonb) AS applicable_product_ids,
            free_gift_product_id, required_product_id, gift_product_title
     FROM vouchers WHERE UPPER(code) = UPPER($1) AND is_active = true AND starts_at <= NOW() AND expires_at >= NOW() LIMIT 1`,
    [code.trim()]
  );

  if (vRes.rows.length === 0) return res.status(404).json({ error: 'Voucher code invalid or expired' });
  const v = vRes.rows[0];
  if (v.used_count >= v.usage_limit) return res.status(400).json({ error: 'Voucher usage limit reached' });

  const userUsed = await db.query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt FROM orders WHERE user_id = $1 AND UPPER(voucher_code) = UPPER($2) AND order_status <> 'cancelled'`,
    [req.customer!.sub, v.code]
  );
  if (Number(userUsed.rows[0]?.cnt || 0) >= v.per_user_limit) {
    return res.status(400).json({ error: 'You have already reached the per-user limit for this voucher' });
  }

  let checkItems = Array.isArray(items) && items.length > 0 ? items : [];
  if (checkItems.length === 0) {
    const cartRows = await db.query<{
      product_id: string;
      quantity: number;
      base_price: string;
      discount_price: string | null;
      variant_price: string | null;
      variant_discount_price: string | null;
    }>(
      `SELECT ci.product_id, ci.quantity, p.base_price, p.discount_price,
              pv.price AS variant_price, pv.discount_price AS variant_discount_price
       FROM cart_items ci
       JOIN products p ON p.id = ci.product_id
       LEFT JOIN product_variants pv ON pv.id = ci.variant_id
       WHERE ci.user_id = $1 AND ci.is_selected = true`,
      [req.customer!.sub]
    );
    checkItems = cartRows.rows.map((r) => ({
      productId: r.product_id,
      price: Number(r.variant_discount_price ?? r.variant_price ?? r.discount_price ?? r.base_price),
      quantity: r.quantity,
    }));
  }

  // Handle Buy 1 Get 1 Free / Free Gift Coupon
  if (v.type === 'free_gift' || v.free_gift_product_id) {
    if (v.required_product_id && !checkItems.some((it) => it.productId === v.required_product_id)) {
      const reqProd = await db.query<{ title_en: string }>(`SELECT title_en FROM products WHERE id = $1 LIMIT 1`, [v.required_product_id]);
      const reqTitle = reqProd.rows[0]?.title_en || 'required product';
      return res.status(400).json({ error: `This Free Gift coupon requires having "${reqTitle}" in your order.` });
    }

    let freeGiftProduct: Record<string, unknown> | null = null;
    if (v.free_gift_product_id) {
      const gRes = await db.query<Record<string, unknown>>(
        `SELECT p.id, p.title_en, p.title_bn, p.slug, p.base_price,
                (SELECT primary_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC LIMIT 1) AS primary_image
         FROM products p WHERE p.id = $1 LIMIT 1`,
        [v.free_gift_product_id]
      );
      if (gRes.rows[0]) freeGiftProduct = gRes.rows[0];
    }

    let calcSubtotal = 0;
    for (const it of checkItems) {
      const qty = Math.max(1, Number(it.quantity || 1));
      let unitPrice = Number(it.price ?? it.unit_price ?? 0);
      if (!unitPrice && it.productId) {
        const pRes = await db.query<{ base_price: string; discount_price: string | null }>(
          `SELECT base_price, discount_price FROM products WHERE id = $1 LIMIT 1`,
          [it.productId]
        );
        if (pRes.rows[0]) unitPrice = Number(pRes.rows[0].discount_price ?? pRes.rows[0].base_price);
      }
      calcSubtotal += unitPrice * qty;
    }

    return res.json({
      voucher: v,
      isFreeGift: true,
      freeGiftProduct,
      discountAmount: 0,
      eligibleSubtotal: Math.round(calcSubtotal || Number(subtotal || 0)),
      freeShipping: false,
    });
  }

  const scopedIds = Array.isArray(v.applicable_product_ids) ? v.applicable_product_ids : [];
  let eligibleSubtotal = 0;

  if (checkItems.length > 0) {
    for (const it of checkItems) {
      const qty = Math.max(1, Number(it.quantity || 1));
      let unitPrice = Number(it.price ?? it.unit_price ?? 0);
      if (!unitPrice && it.productId) {
        const pRes = await db.query<{ base_price: string; discount_price: string | null }>(
          `SELECT base_price, discount_price FROM products WHERE id = $1 LIMIT 1`,
          [it.productId]
        );
        if (pRes.rows[0]) unitPrice = Number(pRes.rows[0].discount_price ?? pRes.rows[0].base_price);
      }
      if (scopedIds.length === 0 || scopedIds.includes(it.productId)) {
        eligibleSubtotal += unitPrice * qty;
      }
    }
    if (scopedIds.length > 0 && eligibleSubtotal <= 0) {
      return res.status(400).json({ error: 'This coupon is only valid for specific selected product(s) not in your order.' });
    }
  } else {
    if (scopedIds.length > 0) {
      return res.status(400).json({ error: 'Please select eligible item(s) to apply this product coupon.' });
    }
    eligibleSubtotal = Number(subtotal || 0);
  }

  if (eligibleSubtotal < Number(v.min_spend)) {
    return res.status(400).json({ error: `Minimum spend of ৳${v.min_spend} on eligible item(s) required` });
  }

  let discount = 0;
  if (v.type === 'fixed') discount = Math.min(eligibleSubtotal, Number(v.value));
  else if (v.type === 'percent') {
    discount = (eligibleSubtotal * Number(v.value)) / 100;
    if (v.max_discount && discount > Number(v.max_discount)) discount = Number(v.max_discount);
    discount = Math.min(eligibleSubtotal, discount);
  }

  res.json({
    voucher: v,
    discountAmount: Math.round(discount),
    eligibleSubtotal: Math.round(eligibleSubtotal),
    freeShipping: v.type === 'free_shipping',
  });
});

// Checkout & Order Creation with ATOMIC STOCK LOCKING (Doc 02 & 08)
router.post('/orders', requireCustomerAuth, rateLimit(5, 60_000, 'place_order'), async (req, res) => {
  const userId = req.customer!.sub;
  const ip = getClientIp(req);
  const {
    addressId,
    shippingAddress,
    items,
    voucherCode,
    useCoins,
    paymentMethod,
    manualTrxId,
    manualSenderNumber,
    turnstileToken,
  } = req.body as {
    addressId?: string;
    shippingAddress?: {
      full_name: string;
      phone: string;
      division: string;
      district: string;
      area: string;
      street_address: string;
    };
    items: { productId: string; variantId?: string | null; quantity: number }[];
    voucherCode?: string;
    useCoins?: boolean;
    paymentMethod: 'cod' | 'cod_partial_advance' | 'bkash' | 'nagad' | 'sslcommerz' | 'manual_mfs';
    manualTrxId?: string;
    manualSenderNumber?: string;
    turnstileToken?: string;
  };

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Checkout items cannot be empty' });
  }

  const turnstileOk = await verifyTurnstileToken(turnstileToken, ip);
  if (!turnstileOk) return res.status(400).json({ error: 'Security verification failed' });

  // Resolve shipping address
  let finalAddress = shippingAddress;
  if (addressId) {
    const addrRes = await db.query<typeof shippingAddress & { id: string }>(
      `SELECT full_name, phone, division, district, area, street_address FROM addresses WHERE id = $1 AND user_id = $2 LIMIT 1`,
      [addressId, userId]
    );
    if (addrRes.rows.length > 0) finalAddress = addrRes.rows[0];
  }
  if (!finalAddress || !finalAddress.phone || !finalAddress.street_address) {
    return res.status(400).json({ error: 'Complete shipping address and phone number are required' });
  }

  // Automatically save address to customer's address book for future 1-click automatic checkout (like Daraz)
  if (!addressId && shippingAddress) {
    const newAddrId = crypto.randomUUID();
    await db.query(
      `INSERT INTO addresses (id, user_id, full_name, phone, division, district, area, street_address, is_default)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)
       ON CONFLICT DO NOTHING`,
      [
        newAddrId,
        userId,
        shippingAddress.full_name,
        shippingAddress.phone,
        shippingAddress.division,
        shippingAddress.district,
        shippingAddress.area,
        shippingAddress.street_address,
      ]
    ).catch(() => {});
    await db.query(
      `UPDATE users SET phone = COALESCE(NULLIF(phone, ''), $1) WHERE id = $2`,
      [shippingAddress.phone, userId]
    ).catch(() => {});
  }

  const blocked = await isBlockedIdentity({ ip, phone: finalAddress.phone });
  if (blocked) return res.status(403).json({ error: blocked });

  // Velocity Check & Fraud Risk Score
  const [secRes, payCfgRes, loyaltyRes, velocityRes, returnHistoryRes] = await Promise.all([
    db.query<{ value: Record<string, unknown> }>(`SELECT value FROM site_settings WHERE key = 'auth_security_config' LIMIT 1`),
    db.query<{ value: Record<string, unknown> }>(`SELECT value FROM site_settings WHERE key = 'payment_config' LIMIT 1`),
    db.query<{ value: Record<string, unknown> }>(`SELECT value FROM site_settings WHERE key = 'loyalty_config' LIMIT 1`),
    db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM orders
       WHERE (customer_ip = $1 OR shipping_address->>'phone' = $2)
       AND created_at > NOW() - INTERVAL '1 hour'`,
      [ip, finalAddress.phone.trim()]
    ),
    db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM orders
       WHERE shipping_address->>'phone' = $1 AND order_status IN ('returned', 'cancelled')`,
      [finalAddress.phone.trim()]
    ),
  ]);

  const secCfg = secRes.rows[0]?.value || {};
  const payCfg = payCfgRes.rows[0]?.value || {};
  const loyaltyCfg = loyaltyRes.rows[0]?.value || {};
  const maxPerHour = Number(secCfg.max_cod_orders_per_hour || 3);
  const recentOrders = Number(velocityRes.rows[0]?.cnt || 0);
  if ((paymentMethod === 'cod' || paymentMethod === 'cod_partial_advance') && recentOrders >= maxPerHour) {
    return res.status(429).json({ error: 'Order velocity limit reached for this phone/IP. Please try again later.' });
  }

  const riskScore = Number(returnHistoryRes.rows[0]?.cnt || 0) * 35 + recentOrders * 15;
  const highRiskThreshold = Number(secCfg.high_risk_return_threshold || 2);
  if (
    payCfg.cod_partial_advance_enabled &&
    paymentMethod === 'cod' &&
    (payCfg.cod_advance_mode === 'all_cod' || Number(returnHistoryRes.rows[0]?.cnt || 0) >= highRiskThreshold)
  ) {
    return res.status(400).json({
      error: 'Delivery charge advance payment is required for Cash on Delivery on this order.',
      requireAdvance: true,
    });
  }

  if (paymentMethod === 'manual_mfs' && (!manualTrxId || !manualSenderNumber)) {
    return res.status(400).json({ error: 'Sender number and Transaction ID (TrxID) are required for Manual MFS' });
  }

  // Sort items by productId+variantId ascending to prevent SQL row lock deadlocks
  const sortedItems = [...items].sort((a, b) =>
    `${a.productId}:${a.variantId || ''}`.localeCompare(`${b.productId}:${b.variantId || ''}`)
  );

  // Delivery fee lookup from DB (exact match first, then intelligent Region/City fallback)
  const zoneRes = await db.query<{ base_fee: string; per_kg_fee: string; cod_available: boolean }>(
    `SELECT base_fee, per_kg_fee, cod_available FROM delivery_zones
     WHERE LOWER(division) = LOWER($1) AND LOWER(district) = LOWER($2) LIMIT 1`,
    [finalAddress.division || 'Dhaka', finalAddress.district || 'Dhaka Metro']
  );
  const distLower = String(finalAddress.district || '').toLowerCase();
  const divLower = String(finalAddress.division || '').toLowerCase();
  const areaLower = String(finalAddress.area || '').toLowerCase();
  const isDhakaSuburbUpazila = ['savar', 'keraniganj', 'dhamrai', 'dohar', 'nawabganj', 'সাভার', 'কেরাণীগঞ্জ', 'ধামরাই', 'দোহার', 'নবাবগঞ্জ']
    .some((u) => areaLower.includes(u) || distLower.includes(u));
  const fallbackFee =
    distLower.includes('dhaka - north') || distLower.includes('dhaka - south') || distLower.includes('dhaka metro')
      ? 60
      : (distLower === 'dhaka' || distLower.includes('dhaka'))
      ? (isDhakaSuburbUpazila || distLower.includes('suburb') ? 90 : 60)
      : divLower === 'dhaka'
      ? 100
      : 120;
  const zoneFee = zoneRes.rows[0] ? Number(zoneRes.rows[0].base_fee) : fallbackFee;
  if (zoneRes.rows[0] && !zoneRes.rows[0].cod_available && paymentMethod === 'cod') {
    return res.status(400).json({ error: 'Cash on Delivery is not available in this delivery zone' });
  }

  const orderId = crypto.randomUUID();
  const orderNumber = `ORD-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomInt(1000, 9999)}`;

  try {
    const orderResult = await db.withTransaction(async (tx) => {
      let subtotal = 0;
      let allFreeDelivery = true;
      const lineSnapshots: {
        productId: string;
        variantId: string | null;
        title: string;
        variantName: string | null;
        image: string | null;
        unitPrice: number;
        quantity: number;
      }[] = [];

      for (const reqItem of sortedItems) {
        if (reqItem.quantity < 1) throw new Error('INVALID_QTY');

        const prodRes = await tx.query<{
          id: string;
          title_en: string;
          base_price: string;
          discount_price: string | null;
          is_free_delivery: boolean;
          status: string;
        }>(`SELECT id, title_en, base_price, discount_price, is_free_delivery, status FROM products WHERE id = $1 LIMIT 1`, [
          reqItem.productId,
        ]);

        if (prodRes.rows.length === 0 || prodRes.rows[0].status !== 'published') {
          throw new Error('PRODUCT_UNAVAILABLE');
        }
        const prod = prodRes.rows[0];
        if (!prod.is_free_delivery) allFreeDelivery = false;

        let unitPrice = Number(prod.discount_price ?? prod.base_price);
        let variantName: string | null = null;
        let variantImage: string | null = null;

        if (reqItem.variantId) {
          // Atomic variant stock lock
          const lockVar = await tx.query<{
            id: string;
            variant_name: string;
            price: string;
            discount_price: string | null;
            image_url: string | null;
          }>(
            `UPDATE product_variants SET stock = stock - $1
             WHERE id = $2 AND product_id = $3 AND stock >= $1
             RETURNING id, variant_name, price, discount_price, image_url`,
            [reqItem.quantity, reqItem.variantId, reqItem.productId]
          );
          if (lockVar.rowCount === 0) throw new Error('OUT_OF_STOCK');
          const v = lockVar.rows[0];
          unitPrice = Number(v.discount_price ?? v.price);
          variantName = v.variant_name;
          variantImage = v.image_url;

          await tx.query(`UPDATE products SET stock_total = GREATEST(0, stock_total - $1), sold_count = sold_count + $1 WHERE id = $2`, [
            reqItem.quantity,
            reqItem.productId,
          ]);
        } else {
          // Atomic product stock lock
          const lockProd = await tx.query<{ id: string }>(
            `UPDATE products SET stock_total = stock_total - $1, sold_count = sold_count + $1
             WHERE id = $2 AND stock_total >= $1
             RETURNING id`,
            [reqItem.quantity, reqItem.productId]
          );
          if (lockProd.rowCount === 0) throw new Error('OUT_OF_STOCK');
        }

        // Check active Flash Sale override price & limit
        const flashRes = await tx.query<{ id: string; flash_price: string }>(
          `UPDATE flash_sale_items fsi SET sold_count = fsi.sold_count + $1
           FROM flash_sales fs
           WHERE fsi.flash_sale_id = fs.id AND fsi.product_id = $2
             AND fs.is_active = true AND fs.start_time <= NOW() AND fs.end_time >= NOW()
             AND (fsi.sold_count + $1) <= fsi.stock_limit
           RETURNING fsi.id, fsi.flash_price`,
          [reqItem.quantity, reqItem.productId]
        );
        if (flashRes.rows.length > 0) {
          unitPrice = Number(flashRes.rows[0].flash_price);
        }

        const imgRes = await tx.query<{ primary_url: string }>(
          `SELECT primary_url FROM product_images WHERE product_id = $1 ORDER BY is_primary DESC LIMIT 1`,
          [reqItem.productId]
        );

        subtotal += unitPrice * reqItem.quantity;
        lineSnapshots.push({
          productId: reqItem.productId,
          variantId: reqItem.variantId || null,
          title: prod.title_en,
          variantName,
          image: variantImage || imgRes.rows[0]?.primary_url || null,
          unitPrice,
          quantity: reqItem.quantity,
        });
      }

      let shippingFee = allFreeDelivery ? 0 : zoneFee;
      let discountAmount = 0;

      let appliedVoucherCode: string | null = null;
      let freeGiftSnapshot: {
        productId: string;
        title: string;
        image: string | null;
        giftNote: string;
      } | null = null;

      if (voucherCode && voucherCode.trim()) {
        const vRes = await tx.query<{
          id: string;
          code: string;
          type: string;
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
        }>(
          `SELECT id, code, type, value, min_spend, max_discount, usage_limit, used_count, per_user_limit,
                  COALESCE(applicable_product_ids, '[]'::jsonb) AS applicable_product_ids,
                  free_gift_product_id, required_product_id, gift_product_title
           FROM vouchers
           WHERE UPPER(code) = UPPER($1) AND is_active = true AND starts_at <= NOW() AND expires_at >= NOW()
           FOR UPDATE`,
          [voucherCode.trim()]
        );
        if (vRes.rows.length === 0) {
          throw new Error('VOUCHER_INVALID:Coupon code is invalid or expired');
        }
        const v = vRes.rows[0];
        if (v.used_count >= v.usage_limit) {
          throw new Error('VOUCHER_INVALID:Coupon usage limit reached');
        }
        const userUsedRes = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::text AS cnt FROM orders WHERE user_id = $1 AND UPPER(voucher_code) = UPPER($2) AND order_status <> 'cancelled'`,
          [userId, v.code]
        );
        if (Number(userUsedRes.rows[0]?.cnt || 0) >= v.per_user_limit) {
          throw new Error('VOUCHER_INVALID:You have already reached the per-person limit for this coupon');
        }

        // BOGO Free Gift handling
        if (v.type === 'free_gift' || v.free_gift_product_id) {
          if (v.required_product_id && !lineSnapshots.some((li) => li.productId === v.required_product_id)) {
            const reqProd = await tx.query<{ title_en: string }>(`SELECT title_en FROM products WHERE id = $1 LIMIT 1`, [v.required_product_id]);
            const reqTitle = reqProd.rows[0]?.title_en || 'required product';
            throw new Error(`VOUCHER_INVALID:This coupon requires purchasing "${reqTitle}"`);
          }

          if (v.free_gift_product_id) {
            const gProdRes = await tx.query<{ id: string; title_en: string; primary_url: string | null }>(
              `SELECT p.id, p.title_en,
                      (SELECT primary_url FROM product_images WHERE product_id = p.id ORDER BY is_primary DESC LIMIT 1) AS primary_url
               FROM products p WHERE p.id = $1 LIMIT 1`,
              [v.free_gift_product_id]
            );
            if (gProdRes.rows.length > 0) {
              const gp = gProdRes.rows[0];
              freeGiftSnapshot = {
                productId: gp.id,
                title: gp.title_en,
                image: gp.primary_url || null,
                giftNote: `Free Gift with Coupon ${v.code}`,
              };
            }
          }
        } else {
          const scopedIds = Array.isArray(v.applicable_product_ids) ? v.applicable_product_ids : [];
          const eligibleSubtotal =
            scopedIds.length === 0
              ? subtotal
              : lineSnapshots
                  .filter((li) => scopedIds.includes(li.productId))
                  .reduce((acc, li) => acc + li.unitPrice * li.quantity, 0);

          if (scopedIds.length > 0 && eligibleSubtotal <= 0) {
            throw new Error('VOUCHER_INVALID:This coupon is only valid for specific selected product(s)');
          }
          if (eligibleSubtotal < Number(v.min_spend)) {
            throw new Error(`VOUCHER_INVALID:Minimum spend of ৳${Number(v.min_spend)} on eligible product(s) required`);
          }

          if (v.type === 'fixed') {
            discountAmount = Math.min(eligibleSubtotal, Number(v.value));
          } else if (v.type === 'percent') {
            discountAmount = (eligibleSubtotal * Number(v.value)) / 100;
            if (v.max_discount && discountAmount > Number(v.max_discount)) discountAmount = Number(v.max_discount);
            discountAmount = Math.min(eligibleSubtotal, discountAmount);
          } else if (v.type === 'free_shipping') {
            shippingFee = 0;
          }
        }

        await tx.query(`UPDATE vouchers SET used_count = used_count + 1 WHERE id = $1`, [v.id]);
        appliedVoucherCode = v.code;
      }

      let coinsUsed = 0;
      if (useCoins) {
        const uRes = await tx.query<{ coins_balance: number }>(`SELECT coins_balance FROM users WHERE id = $1`, [userId]);
        const bal = uRes.rows[0]?.coins_balance || 0;
        const maxPct = Number(loyaltyCfg.max_coins_percent_per_order || 20);
        const maxRedeemValue = Math.floor((subtotal * maxPct) / 100);
        const rate = Number(loyaltyCfg.bdt_per_coin_redeem || 1);
        const maxCoins = Math.floor(maxRedeemValue / rate);
        coinsUsed = Math.min(bal, maxCoins);
        if (coinsUsed > 0) {
          await tx.query(`UPDATE users SET coins_balance = coins_balance - $1 WHERE id = $2`, [coinsUsed, userId]);
          discountAmount += coinsUsed * rate;
        }
      }

      const totalAmount = Math.max(0, Math.round(subtotal + shippingFee - discountAmount));
      const advanceAmount =
        paymentMethod === 'cod_partial_advance'
          ? Math.min(totalAmount, shippingFee > 0 ? shippingFee : Number(payCfg.cod_advance_flat_amount || 100))
          : 0;
      const dueCodAmount =
        paymentMethod === 'cod'
          ? totalAmount
          : paymentMethod === 'cod_partial_advance'
          ? Math.max(0, totalAmount - advanceAmount)
          : 0;

      await tx.query(
        `INSERT INTO orders (
           id, order_number, user_id, shipping_address, subtotal, shipping_fee, discount_amount,
           coins_used, advance_paid_amount, due_cod_amount, total_amount, voucher_code,
           payment_method, payment_status, order_status, risk_score, customer_ip
         ) VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9,$10,$11,$12,$13,'unpaid','pending',$14,$15)`,
        [
          orderId,
          orderNumber,
          userId,
          JSON.stringify(finalAddress),
          subtotal,
          shippingFee,
          discountAmount,
          coinsUsed,
          0,
          dueCodAmount,
          totalAmount,
          appliedVoucherCode,
          paymentMethod,
          riskScore,
          ip,
        ]
      );

      for (const li of lineSnapshots) {
        await tx.query(
          `INSERT INTO order_items (id, order_id, product_id, variant_id, title_snapshot, variant_snapshot, image_snapshot, unit_price, quantity, is_free_gift, gift_note)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,false,null)`,
          [crypto.randomUUID(), orderId, li.productId, li.variantId, li.title, li.variantName, li.image, li.unitPrice, li.quantity]
        );
      }

      if (freeGiftSnapshot) {
        await tx.query(
          `INSERT INTO order_items (id, order_id, product_id, variant_id, title_snapshot, variant_snapshot, image_snapshot, unit_price, quantity, is_free_gift, gift_note)
           VALUES ($1,$2,$3,null,$4,null,$5,0,1,true,$6)`,
          [
            crypto.randomUUID(),
            orderId,
            freeGiftSnapshot.productId,
            `[FREE GIFT] ${freeGiftSnapshot.title}`,
            freeGiftSnapshot.image,
            freeGiftSnapshot.giftNote,
          ]
        );
      }

      await tx.query(
        `INSERT INTO order_status_history (id, order_id, status, note, changed_by) VALUES ($1,$2,'pending',$3,$4)`,
        [crypto.randomUUID(), orderId, 'Order placed by customer', userId]
      );

      if (paymentMethod === 'manual_mfs' && manualTrxId) {
        await tx.query(
          `INSERT INTO payment_transactions (id, order_id, gateway, trx_id, sender_number, amount, status)
           VALUES ($1,$2,'manual_mfs',$3,$4,$5,'pending')`,
          [crypto.randomUUID(), orderId, manualTrxId.trim(), manualSenderNumber?.trim() || '', totalAmount]
        );
      }

      // Clear purchased cart items
      await tx.query(`DELETE FROM cart_items WHERE user_id = $1 AND is_selected = true`, [userId]);

      return { orderNumber, totalAmount, advanceAmount, dueCodAmount };
    });

    appCache.invalidatePrefix('home');

    // Notify Admins & Customer in real time
    const notifId = crypto.randomUUID();
    await db.query(
      `INSERT INTO notifications (id, user_id, title, body, link, channel)
       VALUES ($1, $2, $3, $4, $5, 'in_app')`,
      [
        notifId,
        userId,
        `Order ${orderResult.orderNumber} Placed`,
        `Your order totaling ৳${orderResult.totalAmount} has been placed.`,
        `/account/orders`,
      ]
    );
    realtime.emitToUser(userId, 'notification:new', {
      id: notifId,
      title: `Order ${orderResult.orderNumber} Placed`,
      body: `Total: ৳${orderResult.totalAmount}`,
    });
    realtime.emitToAdmins('order:status_changed', {
      orderNumber: orderResult.orderNumber,
      status: 'pending',
      totalAmount: orderResult.totalAmount,
    });
    realtime.broadcastPublic('flash_sale:stock_updated', { orderNumber: orderResult.orderNumber });

    const userRow = await db.query<{ email: string | null; name: string }>(`SELECT email, name FROM users WHERE id = $1`, [userId]);
    if (userRow.rows[0]?.email) {
      renderAndSendTemplate('order_update', userRow.rows[0].email, {
        user_name: userRow.rows[0].name,
        order_number: orderResult.orderNumber,
        order_status: 'Pending Confirmation',
        tracking_url: `${req.headers.origin || ''}/track-order`,
      }).catch(() => {});
    }

    // If online gateway payment requested, initiate redirect URL
    let paymentRedirectUrl: string | undefined;
    if (paymentMethod === 'bkash' || paymentMethod === 'nagad' || paymentMethod === 'sslcommerz') {
      const chargeAmount = orderResult.totalAmount;
      const gwRes = await initiateOnlinePayment({
        gateway: paymentMethod,
        orderNumber: orderResult.orderNumber,
        amount: chargeAmount,
        customerName: finalAddress.full_name,
        customerPhone: finalAddress.phone,
        customerEmail: userRow.rows[0]?.email || '',
        clientIp: ip,
      });
      paymentRedirectUrl = gwRes.redirectUrl;
    }

    res.status(201).json({
      ok: true,
      orderNumber: orderResult.orderNumber,
      totalAmount: orderResult.totalAmount,
      paymentRedirectUrl,
    });
  } catch (err) {
    const msg = (err as Error).message;
    if (msg === 'OUT_OF_STOCK') {
      return res.status(409).json({ error: 'Sorry, one or more items just went out of stock.' });
    }
    if (msg.startsWith('VOUCHER_INVALID:')) {
      return res.status(400).json({ error: msg.replace('VOUCHER_INVALID:', '') });
    }
    if (msg.includes('payment_transactions_trx_id_key') || msg.includes('unique')) {
      return res.status(409).json({ error: 'This Transaction ID (TrxID) has already been used.' });
    }
    res.status(400).json({ error: msg || 'Order placement failed' });
  }
});

async function recordVerifiedGatewayPayment(
  orderNumber: string,
  gateway: string,
  trxId: string,
  rawResponse: Record<string, unknown>
) {
  await db.query(
    `UPDATE orders SET payment_status = 'paid', order_status = 'confirmed', updated_at = NOW() WHERE order_number = $1`,
    [orderNumber]
  );
  const oRes = await db.query<{ id: string; total_amount: string }>(
    `SELECT id, total_amount FROM orders WHERE order_number = $1 LIMIT 1`,
    [orderNumber]
  );
  if (oRes.rows[0]) {
    await db.query(
      `INSERT INTO payment_transactions (id, order_id, gateway, trx_id, amount, status, gateway_raw_response)
       VALUES ($1,$2,$3,$4,$5,'verified',$6::jsonb) ON CONFLICT DO NOTHING`,
      [crypto.randomUUID(), oRes.rows[0].id, gateway, trxId, oRes.rows[0].total_amount, JSON.stringify(rawResponse)]
    );
  }
}

// Browser redirect callbacks from bKash / Nagad
router.get('/payments/webhook/:gateway', async (req, res) => {
  const gateway = req.params.gateway;
  const orderNumber = String(req.query.order || '').trim();
  const safeOrderUrl = orderNumber ? `/order-success/${encodeURIComponent(orderNumber)}` : '/';

  try {
    if (gateway === 'bkash') {
      const paymentID = String(req.query.paymentID || '').trim();
      const status = String(req.query.status || '').toLowerCase();
      if (!orderNumber || !paymentID || status !== 'success') {
        return res.redirect(`${safeOrderUrl}?payment=${status === 'cancel' ? 'cancelled' : 'failed'}`);
      }
      const verified = await executeBkashPayment(paymentID);
      if (verified.verified) {
        await recordVerifiedGatewayPayment(orderNumber, 'bkash', verified.trxId, verified.raw);
        return res.redirect(`${safeOrderUrl}?payment=paid`);
      }
      return res.redirect(`${safeOrderUrl}?payment=failed`);
    }

    if (gateway === 'nagad') {
      const paymentRefId = String(req.query.payment_ref_id || '').trim();
      const status = String(req.query.status || '');
      if (!orderNumber || !paymentRefId || (status && status !== 'Success')) {
        return res.redirect(`${safeOrderUrl}?payment=${status === 'Aborted' ? 'cancelled' : 'failed'}`);
      }
      const verified = await verifyNagadPayment(paymentRefId);
      if (verified.verified) {
        await recordVerifiedGatewayPayment(orderNumber, 'nagad', verified.trxId, verified.raw);
        return res.redirect(`${safeOrderUrl}?payment=paid`);
      }
      return res.redirect(`${safeOrderUrl}?payment=failed`);
    }

    return res.redirect(safeOrderUrl);
  } catch {
    return res.redirect(`${safeOrderUrl}?payment=failed`);
  }
});

// Gateway Webhook & SSLCommerz POST Redirect Handler
router.post('/payments/webhook/:gateway', async (req, res) => {
  const gateway = req.params.gateway;
  const orderNumber = String(req.body?.tran_id || req.query.order || '').trim();
  const isBrowserCallback = Boolean(req.query.order) || String(req.headers.accept || '').includes('text/html');
  const safeOrderUrl = orderNumber ? `/order-success/${encodeURIComponent(orderNumber)}` : '/';

  if (gateway === 'sslcommerz') {
    const valId = String(req.body?.val_id || '').trim();
    if (!valId) {
      return isBrowserCallback
        ? res.redirect(`${safeOrderUrl}?payment=failed`)
        : res.status(400).json({ error: 'Missing SSLCommerz val_id' });
    }
    try {
      const validation = await validateSslcommerzPayment(valId);
      const targetOrder = orderNumber || validation.tranId;
      if (validation.verified && targetOrder) {
        await recordVerifiedGatewayPayment(targetOrder, 'sslcommerz', validation.trxId, validation.raw);
        return isBrowserCallback
          ? res.redirect(`/order-success/${encodeURIComponent(targetOrder)}?payment=paid`)
          : res.json({ ok: true, verified: true });
      }
      return isBrowserCallback
        ? res.redirect(`${safeOrderUrl}?payment=failed`)
        : res.status(400).json({ ok: false, verified: false });
    } catch (err) {
      return isBrowserCallback
        ? res.redirect(`${safeOrderUrl}?payment=failed`)
        : res.status(400).json({ error: (err as Error).message });
    }
  }

  const secrets = await getPaymentSecrets();
  const sig = String(req.headers['x-webhook-signature'] || '');
  if (secrets.webhook_hmac_secret && !verifyHmacSignature(JSON.stringify(req.body), sig, secrets.webhook_hmac_secret)) {
    return res.status(403).json({ error: 'Invalid webhook signature' });
  }
  const trxId = String(req.body?.bank_tran_id || req.body?.trxID || crypto.randomUUID());
  if (orderNumber) {
    await recordVerifiedGatewayPayment(orderNumber, gateway, trxId, (req.body as Record<string, unknown>) || {});
  }
  res.json({ ok: true });
});

router.get('/orders', requireCustomerAuth, async (req, res) => {
  const orders = await db.query(
    `SELECT o.*, cb.courier_name, cb.tracking_code, cb.courier_status
     FROM orders o LEFT JOIN courier_bookings cb ON cb.order_id = o.id
     WHERE o.user_id = $1 ORDER BY o.created_at DESC`,
    [req.customer!.sub]
  );
  const orderIds = orders.rows.map((r) => (r as { id: string }).id);
  const items = orderIds.length
    ? await db.query(
        `SELECT oi.*, p.slug AS product_slug
         FROM order_items oi
         LEFT JOIN products p ON p.id = oi.product_id
         WHERE oi.order_id = ANY($1::text[])`,
        [orderIds]
      )
    : { rows: [] };
  res.json({ orders: orders.rows, items: items.rows });
});

router.get('/orders/:orderNumber', requireCustomerAuth, async (req, res) => {
  const oRes = await db.query(
    `SELECT * FROM orders WHERE order_number = $1 AND user_id = $2 LIMIT 1`,
    [req.params.orderNumber, req.customer!.sub]
  );
  if (oRes.rows.length === 0) return res.status(404).json({ error: 'Order not found' });
  const order = oRes.rows[0] as { id: string };
  const [items, history, courier] = await Promise.all([
    db.query(`SELECT * FROM order_items WHERE order_id = $1`, [order.id]),
    db.query(`SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY created_at ASC`, [order.id]),
    db.query(`SELECT * FROM courier_bookings WHERE order_id = $1 LIMIT 1`, [order.id]),
  ]);
  res.json({ order, items: items.rows, history: history.rows, courier: courier.rows[0] || null });
});

router.post('/orders/:id/cancel', requireCustomerAuth, async (req, res) => {
  const oRes = await db.query<{ id: string; order_status: string }>(
    `SELECT id, order_status FROM orders WHERE id = $1 AND user_id = $2 LIMIT 1`,
    [req.params.id, req.customer!.sub]
  );
  if (oRes.rows.length === 0) return res.status(404).json({ error: 'Order not found' });
  if (!['pending', 'confirmed'].includes(oRes.rows[0].order_status)) {
    return res.status(400).json({ error: 'Order cannot be cancelled after packing/shipping' });
  }
  await db.withTransaction(async (tx) => {
    await tx.query(`UPDATE orders SET order_status = 'cancelled', updated_at = NOW() WHERE id = $1`, [req.params.id]);
    await tx.query(
      `INSERT INTO order_status_history (id, order_id, status, note, changed_by) VALUES ($1,$2,'cancelled','Cancelled by customer',$3)`,
      [crypto.randomUUID(), req.params.id, req.customer!.sub]
    );
    const items = await tx.query<{ product_id: string; variant_id: string | null; quantity: number }>(
      `SELECT product_id, variant_id, quantity FROM order_items WHERE order_id = $1`,
      [req.params.id]
    );
    for (const item of items.rows) {
      if (item.variant_id) {
        await tx.query(`UPDATE product_variants SET stock = stock + $1 WHERE id = $2`, [item.quantity, item.variant_id]);
      }
      await tx.query(`UPDATE products SET stock_total = stock_total + $1, sold_count = GREATEST(0, sold_count - $1) WHERE id = $2`, [
        item.quantity,
        item.product_id,
      ]);
    }
  });
  res.json({ ok: true });
});

router.post('/orders/:id/return', requireCustomerAuth, upload.array('evidence', 4), async (req, res) => {
  const { reason, description } = req.body as { reason?: string; description?: string };
  if (!reason) return res.status(400).json({ error: 'Return reason required' });
  const oRes = await db.query<{ id: string; order_status: string }>(
    `SELECT id, order_status FROM orders WHERE id = $1 AND user_id = $2 LIMIT 1`,
    [req.params.id, req.customer!.sub]
  );
  if (oRes.rows.length === 0) return res.status(404).json({ error: 'Order not found' });
  if (oRes.rows[0].order_status !== 'delivered') {
    return res.status(400).json({ error: 'Returns can only be requested for delivered orders' });
  }

  const evidenceUrls: string[] = [];
  const files = (req.files as Express.Multer.File[]) || [];
  for (const file of files) {
    const up = await uploadImageWithMirror(file.buffer, 'returns');
    evidenceUrls.push(up.primaryUrl);
  }

  await db.query(
    `INSERT INTO returns_refunds (id, order_id, user_id, reason, description, evidence_urls, status)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb,'requested')`,
    [crypto.randomUUID(), req.params.id, req.customer!.sub, reason, description || '', JSON.stringify(evidenceUrls)]
  );
  res.status(201).json({ ok: true });
});

// Wishlist
router.get('/wishlist', requireCustomerAuth, async (req, res) => {
  const rows = await db.query(
    `SELECT p.id, p.title_en, p.title_bn, p.slug, p.base_price, p.discount_price, p.discount_pct, p.rating_avg, p.rating_count, p.sold_count,
            (SELECT primary_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC LIMIT 1) AS primary_image,
            (SELECT backup_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC LIMIT 1) AS backup_image
     FROM wishlists w JOIN products p ON p.id = w.product_id
     WHERE w.user_id = $1 ORDER BY w.created_at DESC`,
    [req.customer!.sub]
  );
  res.json({ items: rows.rows });
});

router.post('/wishlist/:productId', requireCustomerAuth, async (req, res) => {
  const exists = await db.query(
    `SELECT 1 FROM wishlists WHERE user_id = $1 AND product_id = $2 LIMIT 1`,
    [req.customer!.sub, req.params.productId]
  );
  if (exists.rows.length > 0) {
    await db.query(`DELETE FROM wishlists WHERE user_id = $1 AND product_id = $2`, [req.customer!.sub, req.params.productId]);
    return res.json({ wished: false });
  }
  await db.query(`INSERT INTO wishlists (user_id, product_id) VALUES ($1, $2)`, [req.customer!.sub, req.params.productId]);
  res.json({ wished: true });
});

// Addresses
router.get('/account/addresses', requireCustomerAuth, async (req, res) => {
  const rows = await db.query(`SELECT * FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, created_at DESC`, [
    req.customer!.sub,
  ]);
  res.json({ addresses: rows.rows });
});

router.post('/account/addresses', requireCustomerAuth, async (req, res) => {
  const { full_name, phone, division, district, area, street_address, label, is_default } = req.body as Record<string, unknown>;
  if (!full_name || !phone || !street_address) return res.status(400).json({ error: 'Address fields required' });
  const id = crypto.randomUUID();
  if (is_default) {
    await db.query(`UPDATE addresses SET is_default = false WHERE user_id = $1`, [req.customer!.sub]);
  }
  await db.query(
    `INSERT INTO addresses (id, user_id, full_name, phone, division, district, area, street_address, label, is_default)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [id, req.customer!.sub, full_name, phone, division || 'Dhaka', district || 'Dhaka Metro', area || '', street_address, label || 'home', Boolean(is_default)]
  );
  res.status(201).json({ id });
});

router.delete('/account/addresses/:id', requireCustomerAuth, async (req, res) => {
  await db.query(`DELETE FROM addresses WHERE id = $1 AND user_id = $2`, [req.params.id, req.customer!.sub]);
  res.json({ ok: true });
});

router.patch('/account/profile', requireCustomerAuth, async (req, res) => {
  const { name, phone } = req.body as { name?: string; phone?: string };
  await db.query(
    `UPDATE users SET name = COALESCE($1, name), phone = COALESCE($2, phone), updated_at = NOW() WHERE id = $3`,
    [name?.trim() || null, phone?.trim() || null, req.customer!.sub]
  );
  res.json({ ok: true });
});

router.post('/account/avatar', requireCustomerAuth, upload.single('avatar'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Avatar image required' });
  const up = await uploadImageWithMirror(req.file.buffer, 'avatars');
  await db.query(`UPDATE users SET avatar_url = $1, updated_at = NOW() WHERE id = $2`, [up.primaryUrl, req.customer!.sub]);
  res.json({ avatarUrl: up.primaryUrl });
});

// Reviews & Questions
router.post('/products/:id/reviews', requireCustomerAuth, upload.array('images', 3), async (req, res) => {
  const { rating, comment } = req.body as { rating?: number | string; comment?: string };
  const numRating = Number(rating);
  if (!numRating || numRating < 1 || numRating > 5 || !comment) {
    return res.status(400).json({ error: 'Valid rating (1-5) and comment required' });
  }
  const imgUrls: string[] = [];
  for (const file of (req.files as Express.Multer.File[]) || []) {
    const up = await uploadImageWithMirror(file.buffer, 'reviews');
    imgUrls.push(up.primaryUrl);
  }
  await db.query(
    `INSERT INTO reviews (id, product_id, user_id, rating, comment, images) VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
    [crypto.randomUUID(), req.params.id, req.customer!.sub, numRating, sanitizeRichHtml(comment), JSON.stringify(imgUrls)]
  );
  // Recalculate rating_avg & rating_count
  await db.query(
    `UPDATE products SET
       rating_count = (SELECT COUNT(*) FROM reviews WHERE product_id = $1 AND is_approved = true),
       rating_avg = COALESCE((SELECT ROUND(AVG(rating)::numeric, 2) FROM reviews WHERE product_id = $1 AND is_approved = true), 0)
     WHERE id = $1`,
    [req.params.id]
  );
  appCache.invalidatePrefix('home');
  res.status(201).json({ ok: true });
});

router.post('/products/:id/questions', requireCustomerAuth, async (req, res) => {
  const { question } = req.body as { question?: string };
  if (!question || question.trim().length < 3) return res.status(400).json({ error: 'Question required' });
  await db.query(
    `INSERT INTO product_questions (id, product_id, user_id, question) VALUES ($1,$2,$3,$4)`,
    [crypto.randomUUID(), req.params.id, req.customer!.sub, question.trim()]
  );
  res.status(201).json({ ok: true });
});

// Customer Live Support Chat
router.get('/chat/conversation', requireCustomerAuth, async (req, res) => {
  let conv = await db.query<{ id: string }>(
    `SELECT id FROM chat_conversations WHERE customer_id = $1 LIMIT 1`,
    [req.customer!.sub]
  );
  if (conv.rows.length === 0) {
    const id = crypto.randomUUID();
    await db.query(`INSERT INTO chat_conversations (id, customer_id) VALUES ($1, $2)`, [id, req.customer!.sub]);
    conv = { rows: [{ id }], rowCount: 1 };
  }
  const convId = conv.rows[0].id;
  const msgs = await db.query(
    `SELECT m.*, u.name AS sender_name, u.role AS sender_role,
            p.title_en AS product_title, p.slug AS product_slug, p.base_price AS product_price
     FROM chat_messages m
     JOIN users u ON u.id = m.sender_id
     LEFT JOIN products p ON p.id = m.product_id
     WHERE m.conversation_id = $1 ORDER BY m.created_at ASC`,
    [convId]
  );
  res.json({ conversationId: convId, messages: msgs.rows });
});

router.post('/chat/messages', requireCustomerAuth, async (req, res) => {
  const { message, productId } = req.body as { message?: string; productId?: string | null };
  if (!message || !message.trim()) return res.status(400).json({ error: 'Message required' });

  let conv = await db.query<{ id: string }>(`SELECT id FROM chat_conversations WHERE customer_id = $1 LIMIT 1`, [
    req.customer!.sub,
  ]);
  if (conv.rows.length === 0) {
    const cid = crypto.randomUUID();
    await db.query(`INSERT INTO chat_conversations (id, customer_id) VALUES ($1, $2)`, [cid, req.customer!.sub]);
    conv = { rows: [{ id: cid }], rowCount: 1 };
  }
  const convId = conv.rows[0].id;
  const msgId = crypto.randomUUID();

  await db.query(
    `INSERT INTO chat_messages (id, conversation_id, sender_id, message, product_id) VALUES ($1,$2,$3,$4,$5)`,
    [msgId, convId, req.customer!.sub, message.trim(), productId || null]
  );
  await db.query(`UPDATE chat_conversations SET last_message = $1, last_message_at = NOW() WHERE id = $2`, [
    message.trim(),
    convId,
  ]);

  const payload = {
    id: msgId,
    conversation_id: convId,
    sender_id: req.customer!.sub,
    sender_name: req.customer!.name || 'Customer',
    sender_role: 'customer',
    message: message.trim(),
    product_id: productId || null,
    created_at: new Date().toISOString(),
  };
  realtime.emitToAdmins('chat:message', payload);
  realtime.emitToUser(req.customer!.sub, 'chat:message', payload);
  res.status(201).json({ message: payload });
});

// Notifications
router.get('/notifications', requireCustomerAuth, async (req, res) => {
  const rows = await db.query(
    `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 40`,
    [req.customer!.sub]
  );
  res.json({ notifications: rows.rows });
});

router.patch('/notifications/:id/read', requireCustomerAuth, async (req, res) => {
  await db.query(`UPDATE notifications SET is_read = true WHERE id = $1 AND user_id = $2`, [
    req.params.id,
    req.customer!.sub,
  ]);
  res.json({ ok: true });
});

router.get('/notifications/vapid-public-key', async (_req, res) => {
  const publicKey = await getVapidPublicKey();
  res.json({ publicKey });
});

router.post('/notifications/push-subscribe', requireCustomerAuth, async (req, res) => {
  const { endpoint, keys } = req.body as { endpoint?: string; keys?: Record<string, string> };
  if (!endpoint) return res.status(400).json({ error: 'Endpoint required' });
  await db.query(
    `INSERT INTO push_subscriptions (id, user_id, endpoint, keys_json) VALUES ($1,$2,$3,$4::jsonb)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, keys_json = EXCLUDED.keys_json`,
    [crypto.randomUUID(), req.customer!.sub, endpoint, JSON.stringify(keys || {})]
  );
  res.json({ ok: true });
});

router.delete('/notifications/push-subscribe', requireCustomerAuth, async (req, res) => {
  const { endpoint } = req.body as { endpoint?: string };
  if (endpoint) {
    await db.query(`DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2`, [
      endpoint,
      req.customer!.sub,
    ]);
  }
  res.json({ ok: true });
});

export default router;
