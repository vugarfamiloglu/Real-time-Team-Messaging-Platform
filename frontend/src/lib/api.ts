import { getToken } from './auth';

export class ApiError extends Error {
  status: number;
  constructor(status: number, msg: string) { super(msg); this.status = status; }
}

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { ...(init.headers as any) };
  if (!(init.body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, { ...init, headers, cache: 'no-store' });
  const text = await res.text();
  const data = text ? safeJson(text) : null;
  if (!res.ok) {
    const msg = (data && (data.error || data.message)) || `request failed (${res.status})`;
    throw new ApiError(res.status, String(msg));
  }
  return data as T;
}
function safeJson(s: string) { try { return JSON.parse(s); } catch { return s; } }

export const api = {
  get:   <T = any>(p: string) => req<T>(p, { method: 'GET' }),
  post:  <T = any>(p: string, body?: any) => req<T>(p, { method: 'POST', body: JSON.stringify(body ?? {}) }),
  postForm: <T = any>(p: string, body: FormData) => req<T>(p, { method: 'POST', body }),
  patch: <T = any>(p: string, body?: any) => req<T>(p, { method: 'PATCH', body: JSON.stringify(body ?? {}) }),
  del:   (p: string) => req<void>(p, { method: 'DELETE' }),
};
