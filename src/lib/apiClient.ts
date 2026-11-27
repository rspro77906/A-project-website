// Multi-Backend Failover API Client (Doc 00)
// Supports single same-origin backend or comma-separated VITE_API_URLS failover list.

const configuredUrls = (import.meta.env.VITE_API_URLS || '')
  .split(',')
  .map((u: string) => u.trim().replace(/\/$/, ''))
  .filter(Boolean);

const BACKEND_BASES = configuredUrls.length > 0 ? configuredUrls : [''];
let currentIndex = 0;

// Tokens stored strictly in JS memory (HttpOnly cookies handle session persistence across reloads)
let customerMemoryToken: string | null = null;
let adminMemoryToken: string | null = null;

export function setCustomerToken(token: string | null) {
  customerMemoryToken = token;
}

export function getCustomerToken(): string | null {
  return customerMemoryToken;
}

export function setAdminToken(token: string | null) {
  adminMemoryToken = token;
}

export function getAdminToken(): string | null {
  return adminMemoryToken;
}

export interface ApiOptions extends RequestInit {
  isAdmin?: boolean;
  timeoutMs?: number;
}

export async function apiFetch<T = unknown>(endpoint: string, options: ApiOptions = {}): Promise<T> {
  const { isAdmin = false, timeoutMs = 10000, headers, ...rest } = options;
  const method = (rest.method || 'GET').toUpperCase();
  const isIdempotentGet = method === 'GET';
  const attempts = isIdempotentGet ? BACKEND_BASES.length : 1;

  let lastError: Error = new Error('Network error');

  for (let i = 0; i < attempts; i++) {
    const base = BACKEND_BASES[(currentIndex + i) % BACKEND_BASES.length];
    const url = `${base}/api/v1${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

    const reqHeaders = new Headers(headers || {});
    if (!(rest.body instanceof FormData) && !reqHeaders.has('Content-Type')) {
      reqHeaders.set('Content-Type', 'application/json');
    }
    const token = isAdmin ? adminMemoryToken : customerMemoryToken;
    if (token && !reqHeaders.has('Authorization')) {
      reqHeaders.set('Authorization', `Bearer ${token}`);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const resp = await fetch(url, {
        ...rest,
        headers: reqHeaders,
        credentials: 'include',
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (isIdempotentGet && [502, 503, 504].includes(resp.status) && i < attempts - 1) {
        currentIndex = (currentIndex + 1) % BACKEND_BASES.length;
        continue;
      }

      const contentType = resp.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await resp.json() : await resp.text();

      if (!resp.ok) {
        const errMsg = typeof data === 'object' && data && 'error' in data ? String((data as { error: string }).error) : `HTTP ${resp.status}`;
        throw new Error(errMsg);
      }
      return data as T;
    } catch (err) {
      clearTimeout(timer);
      lastError = err as Error;
      if (isIdempotentGet && i < attempts - 1) {
        currentIndex = (currentIndex + 1) % BACKEND_BASES.length;
        continue;
      }
      throw lastError;
    }
  }

  throw lastError;
}

export async function apiDownloadBlob(endpoint: string, fallbackFilename: string, isAdmin = true): Promise<void> {
  const base = BACKEND_BASES[currentIndex % BACKEND_BASES.length] || '';
  const url = `${base}/api/v1${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  const reqHeaders = new Headers();
  const token = isAdmin ? adminMemoryToken : customerMemoryToken;
  if (token) {
    reqHeaders.set('Authorization', `Bearer ${token}`);
  }
  const resp = await fetch(url, {
    method: 'GET',
    headers: reqHeaders,
    credentials: 'include',
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    let msg = `Download failed (HTTP ${resp.status})`;
    try {
      const parsed = JSON.parse(errText) as { error?: string };
      if (parsed.error) msg = parsed.error;
    } catch {
      // ignore non-json error body
    }
    throw new Error(msg);
  }
  const disp = resp.headers.get('content-disposition') || '';
  const match = disp.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] || fallbackFilename;
  const blob = await resp.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

