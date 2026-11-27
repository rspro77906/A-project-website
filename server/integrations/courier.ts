import { decryptSecret, isPublicHttpUrl } from '../crypto.ts';
import { db } from '../db/manager.ts';

export interface CourierSecrets {
  steadfast_api_key?: string;
  steadfast_secret_key?: string;
  pathao_client_id?: string;
  pathao_client_secret?: string;
  pathao_username?: string;
  pathao_password?: string;
  pathao_token?: string;
  pathao_store_id?: string;
  pathao_sandbox?: boolean;
  redx_token?: string;
  custom_webhook_url?: string;
}

export async function getCourierSecrets(): Promise<CourierSecrets> {
  const res = await db.query<{ value: Record<string, unknown> }>(
    `SELECT value FROM site_settings WHERE key = 'courier_secrets' LIMIT 1`
  );
  const enc = res.rows[0]?.value?.encrypted;
  if (typeof enc !== 'string' || !enc) return {};
  try {
    return JSON.parse(decryptSecret(enc) || '{}') as CourierSecrets;
  } catch {
    return {};
  }
}

export async function bookParcelWithCourier(opts: {
  courier: 'steadfast' | 'pathao' | 'redx' | 'custom';
  orderNumber: string;
  recipientName: string;
  recipientPhone: string;
  recipientAddress: string;
  codAmount: number;
  note?: string;
}): Promise<{ consignmentId: string; trackingCode: string; status: string }> {
  const secrets = await getCourierSecrets();

  if (opts.courier === 'steadfast') {
    if (!secrets.steadfast_api_key || !secrets.steadfast_secret_key) {
      throw new Error('Steadfast API Key & Secret are not configured in Admin Courier Settings');
    }
    const resp = await fetch('https://portal.packzy.com/api/v1/create_order', {
      method: 'POST',
      headers: {
        'Api-Key': secrets.steadfast_api_key,
        'Secret-Key': secrets.steadfast_secret_key,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        invoice: opts.orderNumber,
        recipient_name: opts.recipientName,
        recipient_phone: opts.recipientPhone,
        recipient_address: opts.recipientAddress,
        cod_amount: Math.round(opts.codAmount),
        note: opts.note || '',
      }),
    });
    const data = (await resp.json()) as {
      status?: number;
      message?: string;
      consignment?: { consignment_id?: number | string; tracking_code?: string; status?: string };
    };
    if (!resp.ok || !data.consignment) {
      throw new Error(data.message || 'Steadfast parcel booking failed');
    }
    return {
      consignmentId: String(data.consignment.consignment_id || ''),
      trackingCode: String(data.consignment.tracking_code || opts.orderNumber),
      status: String(data.consignment.status || 'in_review'),
    };
  }

  if (opts.courier === 'redx') {
    if (!secrets.redx_token) {
      throw new Error('RedX API Access Token is not configured in Admin Courier Settings');
    }
    const resp = await fetch('https://openapi.redx.com.bd/v1.0.0-beta/parcel', {
      method: 'POST',
      headers: {
        'API-ACCESS-TOKEN': `Bearer ${secrets.redx_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        customer_name: opts.recipientName,
        customer_phone: opts.recipientPhone,
        delivery_area: 'Dhaka',
        delivery_area_id: 1,
        customer_address: opts.recipientAddress,
        merchant_invoice_id: opts.orderNumber,
        cash_collection_amount: Math.round(opts.codAmount),
        parcel_weight: 500,
        instruction: opts.note || '',
      }),
    });
    const data = (await resp.json()) as { tracking_id?: string; message?: string };
    if (!resp.ok || !data.tracking_id) {
      throw new Error(data.message || 'RedX parcel booking failed');
    }
    return {
      consignmentId: data.tracking_id,
      trackingCode: data.tracking_id,
      status: 'pickup-pending',
    };
  }

  if (opts.courier === 'pathao') {
    if (!secrets.pathao_store_id) {
      throw new Error('Pathao Store ID is not configured in Admin Courier Settings');
    }
    const baseUrl = secrets.pathao_sandbox
      ? 'https://courier-api-sandbox.pathao.com'
      : 'https://api-hermes.pathao.com';

    let accessToken = secrets.pathao_token || '';
    if (!accessToken) {
      if (!secrets.pathao_client_id || !secrets.pathao_client_secret || !secrets.pathao_username || !secrets.pathao_password) {
        throw new Error('Pathao Token or Client ID/Secret/Username/Password must be configured in Admin Courier Settings');
      }
      const tokenResp = await fetch(`${baseUrl}/aladdin/api/v1/issue-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          client_id: secrets.pathao_client_id,
          client_secret: secrets.pathao_client_secret,
          username: secrets.pathao_username,
          password: secrets.pathao_password,
          grant_type: 'password',
        }),
      });
      const tokenData = (await tokenResp.json()) as { access_token?: string; message?: string };
      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.message || 'Pathao authentication failed');
      }
      accessToken = tokenData.access_token;
    }

    // Resolve recipient_city and recipient_zone via Pathao directory API
    let recipientCity = 1; // Dhaka default
    let recipientZone = 1;
    try {
      const cityResp = await fetch(`${baseUrl}/aladdin/api/v1/city-list`, {
        headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      });
      const cityJson = (await cityResp.json()) as { data?: { data?: { city_id: number; city_name: string }[] } };
      const cities = cityJson.data?.data || [];
      const addrLower = opts.recipientAddress.toLowerCase();
      const matchedCity = cities.find((c) => addrLower.includes(c.city_name.toLowerCase())) || cities[0];
      if (matchedCity) {
        recipientCity = matchedCity.city_id;
        const zoneResp = await fetch(`${baseUrl}/aladdin/api/v1/cities/${recipientCity}/zone-list`, {
          headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
        });
        const zoneJson = (await zoneResp.json()) as { data?: { data?: { zone_id: number; zone_name: string }[] } };
        const zones = zoneJson.data?.data || [];
        const matchedZone = zones.find((z) => addrLower.includes(z.zone_name.toLowerCase())) || zones[0];
        if (matchedZone) recipientZone = matchedZone.zone_id;
      }
    } catch {
      // Fall back to default city/zone IDs
    }

    const orderResp = await fetch(`${baseUrl}/aladdin/api/v1/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        store_id: Number(secrets.pathao_store_id),
        merchant_order_id: opts.orderNumber,
        recipient_name: opts.recipientName,
        recipient_phone: opts.recipientPhone,
        recipient_address: opts.recipientAddress,
        recipient_city: recipientCity,
        recipient_zone: recipientZone,
        delivery_type: 48,
        item_type: 2,
        item_quantity: 1,
        item_weight: 0.5,
        amount_to_collect: Math.round(opts.codAmount),
        special_instruction: opts.note || '',
      }),
    });
    const orderData = (await orderResp.json()) as {
      message?: string;
      data?: { consignment_id?: string; order_status?: string };
    };
    if (!orderResp.ok || !orderData.data?.consignment_id) {
      throw new Error(orderData.message || 'Pathao parcel booking failed');
    }
    return {
      consignmentId: orderData.data.consignment_id,
      trackingCode: orderData.data.consignment_id,
      status: String(orderData.data.order_status || 'Pending'),
    };
  }

  // Custom / Own Rider webhook or local fleet dispatch
  if (secrets.custom_webhook_url && secrets.custom_webhook_url.trim()) {
    const webhookUrl = secrets.custom_webhook_url.trim();
    if (!isPublicHttpUrl(webhookUrl)) {
      throw new Error('Custom courier webhook URL must be a valid public http(s) URL');
    }
    const resp = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order_number: opts.orderNumber,
        recipient_name: opts.recipientName,
        recipient_phone: opts.recipientPhone,
        recipient_address: opts.recipientAddress,
        cod_amount: Math.round(opts.codAmount),
        note: opts.note || '',
      }),
    });
    if (!resp.ok) {
      throw new Error(`Custom courier webhook returned status ${resp.status}`);
    }
    const data = (await resp.json().catch(() => ({}))) as {
      consignment_id?: string;
      tracking_code?: string;
      status?: string;
    };
    return {
      consignmentId: data.consignment_id || `CUSTOM-${opts.orderNumber}`,
      trackingCode: data.tracking_code || `TRK-${opts.orderNumber}`,
      status: data.status || 'dispatched',
    };
  }

  return {
    consignmentId: `LOCAL-${opts.orderNumber}`,
    trackingCode: `TRK-${opts.orderNumber}`,
    status: 'dispatched',
  };
}
