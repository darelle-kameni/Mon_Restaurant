import { API_URL } from './config';

const TOKEN_KEY = 'token';

export class ApiError extends Error {
  constructor(status, message, details) {
    super(message || 'Une erreur est survenue');
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function storeToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* stockage indisponible */
  }
}

export async function api(path, { method = 'GET', body, token, auth = true } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const bearer = token ?? (auth ? getStoredToken() : null);
  if (bearer) headers.Authorization = `Bearer ${bearer}`;

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Impossible de joindre le serveur. Vérifiez votre connexion.');
  }

  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : await response.text().catch(() => '');

  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && payload.error
        ? payload.error
        : typeof payload === 'string' && payload
          ? payload
          : 'Une erreur est survenue';
    if (response.status === 401 && auth) {
      window.dispatchEvent(new CustomEvent('auth:expired'));
    }
    throw new ApiError(response.status, message, payload?.details);
  }
  return payload;
}

export async function apiDownload(path, { token } = {}) {
  const bearer = token ?? getStoredToken();
  const headers = bearer ? { Authorization: `Bearer ${bearer}` } : {};
  const response = await fetch(`${API_URL}${path}`, { headers });
  if (!response.ok) {
    let message = 'Téléchargement impossible';
    try {
      const data = await response.json();
      message = data.error || message;
    } catch {
      /* ignore */
    }
    throw new ApiError(response.status, message);
  }
  return response.blob();
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
