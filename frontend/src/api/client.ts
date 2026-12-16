export const API_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:3001';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly rawBody: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    rawBody: Record<string, unknown>,
    details?: unknown
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.rawBody = rawBody;
    this.details = details;
  }
}

let sessionExpiredHandler: (() => void) | null = null;

export function setSessionExpiredHandler(fn: () => void) {
  sessionExpiredHandler = fn;
}

export function getToken(): string | null {
  return localStorage.getItem('imdx_token');
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let body: Record<string, unknown> = {};
    try {
      body = await res.json();
    } catch {
      body = { code: 'HTTP_ERROR', message: res.statusText };
    }

    const code = String(body.code || 'HTTP_ERROR');
    const message = String(body.message || res.statusText);

    if (res.status === 401 && code === 'SESSION_EXPIRED' && sessionExpiredHandler) {
      sessionExpiredHandler();
    }

    throw new ApiError(res.status, code, message, body, body.details);
  }

  return (await res.json()) as T;
}
