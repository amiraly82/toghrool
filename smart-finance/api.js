// Same-origin API client reusing Toghrol's existing auth token & /api.php backend.
// Zero external URLs, zero VPN needed.

const TOKEN_STORAGE_KEY = 'toghrool_auth_token';
const API_URL = '/api.php';

export function getAuthToken() {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token) {
  try {
    if (token) window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage restrictions
  }
}

export function hasAuthToken() {
  const t = getAuthToken();
  return Boolean(t && /^[a-f0-9]{64}$/i.test(t.trim()));
}

export async function callApi(action, payload = {}, method = 'POST') {
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'Pragma': 'no-cache'
  };
  const token = getAuthToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
    headers['X-Auth-Token'] = token;
  }

  let url = `${API_URL}?action=${encodeURIComponent(action)}&_t=${Date.now()}`;
  const opts = { method, headers, cache: 'no-store' };

  if (method === 'GET') {
    const qs = new URLSearchParams(payload).toString();
    if (qs) url += `&${qs}`;
  } else {
    // Include _token in POST body only as fallback for shared-host header stripping (never in URL!)
    const bodyObj = { action, ...payload };
    if (token) bodyObj._token = token;
    opts.body = JSON.stringify(bodyObj);
  }

  const res = await fetch(url, opts);
  let data = null;
  try {
    data = await res.json();
  } catch {
    return { status: 'error', code: `HTTP_${res.status}`, message: 'پاسخ نامعتبر از سرور دریافت شد.' };
  }

  if (res.status === 401) {
    if (action !== 'login') {
      window.dispatchEvent(new CustomEvent('sf:unauthorized'));
    }
    return { status: 'error', code: 'UNAUTHORIZED', message: data?.message || 'لطفاً دوباره وارد شوید.' };
  }

  if (res.status === 429) {
    return { status: 'error', code: 'RATE_LIMITED', message: data?.message || 'تعداد تلاش‌ها زیاد است. کمی بعد دوباره امتحان کنید.' };
  }

  if (data?.status === 'success' && data?.token) {
    setAuthToken(data.token);
  }

  return data;
}
