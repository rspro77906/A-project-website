import crypto from 'crypto';
import { config } from '../config.ts';
import { decryptSecret } from '../crypto.ts';
import { db } from '../db/manager.ts';

export interface PaymentGatewaySecrets {
  bkash_app_key?: string;
  bkash_app_secret?: string;
  bkash_username?: string;
  bkash_password?: string;
  bkash_sandbox?: boolean;
  nagad_merchant_id?: string;
  nagad_public_key?: string;
  nagad_private_key?: string;
  nagad_sandbox?: boolean;
  ssl_store_id?: string;
  ssl_store_passwd?: string;
  ssl_store_pass?: string;
  ssl_sandbox?: boolean;
  webhook_hmac_secret?: string;
}

export async function getPaymentSecrets(): Promise<PaymentGatewaySecrets> {
  const res = await db.query<{ value: Record<string, unknown> }>(
    `SELECT value FROM site_settings WHERE key = 'payment_secrets' LIMIT 1`
  );
  const enc = res.rows[0]?.value?.encrypted;
  if (typeof enc !== 'string' || !enc) return {};
  try {
    return JSON.parse(decryptSecret(enc) || '{}') as PaymentGatewaySecrets;
  } catch {
    return {};
  }
}

function normalizePemKey(raw: string, type: 'PUBLIC' | 'PRIVATE'): string {
  const trimmed = raw.replace(/\\n/g, '\n').trim();
  if (trimmed.includes('-----BEGIN')) return trimmed;
  const body = trimmed.replace(/\s+/g, '');
  const lines = body.match(/.{1,64}/g)?.join('\n') || body;
  return `-----BEGIN ${type} KEY-----\n${lines}\n-----END ${type} KEY-----`;
}

function nagadEncryptWithPublicKey(payload: string, publicKeyRaw: string): string {
  const pem = normalizePemKey(publicKeyRaw, 'PUBLIC');
  return crypto
    .publicEncrypt(
      { key: pem, padding: crypto.constants.RSA_PKCS1_PADDING },
      Buffer.from(payload, 'utf8')
    )
    .toString('base64');
}

function nagadSignWithPrivateKey(payload: string, privateKeyRaw: string): string {
  const pem = normalizePemKey(privateKeyRaw, 'PRIVATE');
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(payload);
  signer.end();
  return signer.sign(pem, 'base64');
}

function nagadDecryptWithPrivateKey(encryptedBase64: string, privateKeyRaw: string): string {
  const pem = normalizePemKey(privateKeyRaw, 'PRIVATE');
  return crypto
    .privateDecrypt(
      { key: pem, padding: crypto.constants.RSA_PKCS1_PADDING },
      Buffer.from(encryptedBase64, 'base64')
    )
    .toString('utf8');
}

function formatNagadDateTime(): string {
  const d = new Date(Date.now() + 6 * 3600 * 1000); // Bangladesh UTC+6
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    String(d.getUTCFullYear()) +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    pad(d.getUTCSeconds())
  );
}

async function getBkashToken(secrets: PaymentGatewaySecrets): Promise<{ baseUrl: string; idToken: string }> {
  if (!secrets.bkash_app_key || !secrets.bkash_app_secret || !secrets.bkash_username || !secrets.bkash_password) {
    throw new Error('bKash Merchant API credentials are not configured in Admin Panel');
  }
  const baseUrl = secrets.bkash_sandbox
    ? 'https://tokenized.sandbox.bka.sh/v1.2.0-beta'
    : 'https://tokenized.pay.bka.sh/v1.2.0-beta';

  const grantRes = await fetch(`${baseUrl}/tokenized/checkout/token/grant`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      username: secrets.bkash_username,
      password: secrets.bkash_password,
    },
    body: JSON.stringify({
      app_key: secrets.bkash_app_key,
      app_secret: secrets.bkash_app_secret,
    }),
  });
  const grantData = (await grantRes.json()) as { id_token?: string; statusMessage?: string };
  if (!grantData.id_token) {
    throw new Error(grantData.statusMessage || 'bKash token grant failed');
  }
  return { baseUrl, idToken: grantData.id_token };
}

export async function initiateOnlinePayment(opts: {
  gateway: 'bkash' | 'nagad' | 'sslcommerz';
  orderNumber: string;
  amount: number;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  clientIp?: string;
}): Promise<{ redirectUrl?: string; paymentId?: string; message?: string }> {
  const secrets = await getPaymentSecrets();

  if (opts.gateway === 'bkash') {
    const { baseUrl, idToken } = await getBkashToken(secrets);
    const createRes = await fetch(`${baseUrl}/tokenized/checkout/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: idToken,
        'X-APP-Key': secrets.bkash_app_key!,
      },
      body: JSON.stringify({
        mode: '0011',
        payerReference: opts.customerPhone || opts.orderNumber,
        callbackURL: `${config.appUrl}/api/v1/payments/webhook/bkash?order=${encodeURIComponent(opts.orderNumber)}`,
        amount: String(opts.amount.toFixed(2)),
        currency: 'BDT',
        intent: 'sale',
        merchantInvoiceNumber: opts.orderNumber,
      }),
    });
    const createData = (await createRes.json()) as { bkashURL?: string; paymentID?: string; statusMessage?: string };
    if (!createData.bkashURL) {
      throw new Error(createData.statusMessage || 'bKash checkout creation failed');
    }
    return { redirectUrl: createData.bkashURL, paymentId: createData.paymentID };
  }

  if (opts.gateway === 'sslcommerz') {
    const storePass = secrets.ssl_store_passwd || secrets.ssl_store_pass;
    if (!secrets.ssl_store_id || !storePass) {
      throw new Error('SSLCommerz Store ID / Password not configured in Admin Panel');
    }
    const endpoint = secrets.ssl_sandbox
      ? 'https://sandbox.sslcommerz.com/gwprocess/v4/api.php'
      : 'https://securepay.sslcommerz.com/gwprocess/v4/api.php';

    const params = new URLSearchParams({
      store_id: secrets.ssl_store_id,
      store_passwd: storePass,
      total_amount: String(opts.amount.toFixed(2)),
      currency: 'BDT',
      tran_id: opts.orderNumber,
      success_url: `${config.appUrl}/api/v1/payments/webhook/sslcommerz?status=success&order=${encodeURIComponent(opts.orderNumber)}`,
      fail_url: `${config.appUrl}/order-success/${encodeURIComponent(opts.orderNumber)}?payment=failed`,
      cancel_url: `${config.appUrl}/order-success/${encodeURIComponent(opts.orderNumber)}?payment=cancelled`,
      ipn_url: `${config.appUrl}/api/v1/payments/webhook/sslcommerz`,
      cus_name: opts.customerName,
      cus_email: opts.customerEmail || 'customer@store.local',
      cus_phone: opts.customerPhone,
      cus_add1: 'Bangladesh',
      cus_city: 'Dhaka',
      cus_country: 'Bangladesh',
      shipping_method: 'Courier',
      product_name: `Order ${opts.orderNumber}`,
      product_category: 'E-Commerce',
      product_profile: 'general',
    });

    const resp = await fetch(endpoint, { method: 'POST', body: params });
    const data = (await resp.json()) as { GatewayPageURL?: string; failedreason?: string };
    if (!data.GatewayPageURL) {
      throw new Error(data.failedreason || 'SSLCommerz session initiation failed');
    }
    return { redirectUrl: data.GatewayPageURL };
  }

  if (opts.gateway === 'nagad') {
    if (!secrets.nagad_merchant_id || !secrets.nagad_public_key || !secrets.nagad_private_key) {
      throw new Error('Nagad Merchant ID, PG Public Key & Merchant Private Key are required in Admin Payment Settings');
    }

    const baseUrl = secrets.nagad_sandbox
      ? 'http://sandbox.mynagad.com:10080/remote-payment-gateway-1.0/api/dfs'
      : 'https://api.mynagad.com/api/dfs';

    const dateTime = formatNagadDateTime();
    const challenge = crypto.randomBytes(20).toString('hex');
    const cleanOrderId = opts.orderNumber.replace(/[^a-zA-Z0-9]/g, '').slice(0, 20);
    const sensitiveObj = {
      merchantId: secrets.nagad_merchant_id,
      datetime: dateTime,
      orderId: cleanOrderId,
      challenge,
    };
    const sensitivePlain = JSON.stringify(sensitiveObj);
    const sensitiveData = nagadEncryptWithPublicKey(sensitivePlain, secrets.nagad_public_key);
    const signature = nagadSignWithPrivateKey(sensitivePlain, secrets.nagad_private_key);

    const headers = {
      'Content-Type': 'application/json',
      'X-KM-Api-Version': 'v-0.2.0',
      'X-KM-IP-V4': opts.clientIp && /^\d+\.\d+\.\d+\.\d+$/.test(opts.clientIp) ? opts.clientIp : '103.100.10.1',
      'X-KM-Client-Type': 'PC_WEB',
    };

    const initResp = await fetch(
      `${baseUrl}/check-out/initialize/${encodeURIComponent(secrets.nagad_merchant_id)}/${encodeURIComponent(cleanOrderId)}`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          dateTime,
          sensitiveData,
          signature,
        }),
      }
    );
    const initData = (await initResp.json()) as {
      sensitiveData?: string;
      message?: string;
      devMessage?: string;
    };
    if (!initResp.ok || !initData.sensitiveData) {
      throw new Error(initData.message || initData.devMessage || 'Nagad checkout initialization failed');
    }

    const decryptedInit = JSON.parse(
      nagadDecryptWithPrivateKey(initData.sensitiveData, secrets.nagad_private_key)
    ) as { paymentReferenceId?: string; challenge?: string };

    if (!decryptedInit.paymentReferenceId || !decryptedInit.challenge) {
      throw new Error('Nagad initialization returned invalid response payload');
    }

    const completeSensitiveObj = {
      merchantId: secrets.nagad_merchant_id,
      orderId: cleanOrderId,
      currencyCode: '050',
      amount: String(opts.amount.toFixed(2)),
      challenge: decryptedInit.challenge,
    };
    const completePlain = JSON.stringify(completeSensitiveObj);
    const completeSensitiveData = nagadEncryptWithPublicKey(completePlain, secrets.nagad_public_key);
    const completeSignature = nagadSignWithPrivateKey(completePlain, secrets.nagad_private_key);

    const completeResp = await fetch(
      `${baseUrl}/check-out/complete/${encodeURIComponent(decryptedInit.paymentReferenceId)}`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          sensitiveData: completeSensitiveData,
          signature: completeSignature,
          merchantCallbackURL: `${config.appUrl}/api/v1/payments/webhook/nagad?order=${encodeURIComponent(opts.orderNumber)}`,
          additionalMerchantInfo: { orderNumber: opts.orderNumber },
        }),
      }
    );
    const completeData = (await completeResp.json()) as {
      callBackUrl?: string;
      status?: string;
      message?: string;
    };
    if (!completeResp.ok || !completeData.callBackUrl) {
      throw new Error(completeData.message || 'Nagad checkout completion failed');
    }

    return {
      redirectUrl: completeData.callBackUrl,
      paymentId: decryptedInit.paymentReferenceId,
    };
  }

  throw new Error('Unsupported payment gateway');
}

export async function executeBkashPayment(paymentID: string): Promise<{
  verified: boolean;
  trxId: string;
  amount: number;
  raw: Record<string, unknown>;
}> {
  const secrets = await getPaymentSecrets();
  const { baseUrl, idToken } = await getBkashToken(secrets);
  const resp = await fetch(`${baseUrl}/tokenized/checkout/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: idToken,
      'X-APP-Key': secrets.bkash_app_key!,
    },
    body: JSON.stringify({ paymentID }),
  });
  const data = (await resp.json()) as {
    statusCode?: string;
    transactionStatus?: string;
    trxID?: string;
    amount?: string;
  };
  const verified = data.statusCode === '0000' && data.transactionStatus === 'Completed';
  return {
    verified,
    trxId: String(data.trxID || paymentID),
    amount: Number(data.amount || 0),
    raw: data as Record<string, unknown>,
  };
}

export async function validateSslcommerzPayment(valId: string): Promise<{
  verified: boolean;
  trxId: string;
  tranId: string;
  amount: number;
  raw: Record<string, unknown>;
}> {
  const secrets = await getPaymentSecrets();
  const storePass = secrets.ssl_store_passwd || secrets.ssl_store_pass;
  if (!secrets.ssl_store_id || !storePass) {
    throw new Error('SSLCommerz credentials missing');
  }
  const baseUrl = secrets.ssl_sandbox
    ? 'https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php'
    : 'https://securepay.sslcommerz.com/validator/api/validationserverAPI.php';

  const url = `${baseUrl}?val_id=${encodeURIComponent(valId)}&store_id=${encodeURIComponent(
    secrets.ssl_store_id
  )}&store_passwd=${encodeURIComponent(storePass)}&format=json`;
  const resp = await fetch(url);
  const data = (await resp.json()) as {
    status?: string;
    bank_tran_id?: string;
    tran_id?: string;
    amount?: string;
  };
  const verified = data.status === 'VALID' || data.status === 'VALIDATED';
  return {
    verified,
    trxId: String(data.bank_tran_id || valId),
    tranId: String(data.tran_id || ''),
    amount: Number(data.amount || 0),
    raw: data as Record<string, unknown>,
  };
}

export async function verifyNagadPayment(paymentRefId: string): Promise<{
  verified: boolean;
  trxId: string;
  amount: number;
  raw: Record<string, unknown>;
}> {
  const secrets = await getPaymentSecrets();
  const baseUrl = secrets.nagad_sandbox
    ? 'http://sandbox.mynagad.com:10080/remote-payment-gateway-1.0/api/dfs'
    : 'https://api.mynagad.com/api/dfs';

  const resp = await fetch(`${baseUrl}/verify/payment/${encodeURIComponent(paymentRefId)}`);
  const data = (await resp.json()) as {
    status?: string;
    issuerPaymentRefNo?: string;
    paymentRefId?: string;
    amount?: string;
  };
  const verified = data.status === 'Success';
  return {
    verified,
    trxId: String(data.issuerPaymentRefNo || data.paymentRefId || paymentRefId),
    amount: Number(data.amount || 0),
    raw: data as Record<string, unknown>,
  };
}
