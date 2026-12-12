const JSON_HEADERS = { 'Content-Type': 'application/json', Accept: 'application/json' };

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function redirectToLogin() {
  if (window.location.pathname === '/login.html') return;
  const next = encodeURIComponent(`${window.location.pathname}${window.location.search}`);
  window.location.replace(`/login.html?next=${next}`);
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body ? JSON_HEADERS : { Accept: 'application/json' }),
      ...(options.headers || {}),
    },
  });

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json().catch(() => null);
  } else {
    data = await response.text().catch(() => '');
  }

  if (
    response.status === 401 &&
    !path.startsWith('/api/auth/') &&
    !path.startsWith('/api/enrollment/')
  ) {
    redirectToLogin();
    throw new ApiError('Sessão expirada.', 401, 'UNAUTHENTICATED');
  }

  if (!response.ok) {
    throw new ApiError(
      data?.error || `Falha na requisição (${response.status}).`,
      response.status,
      data?.code,
    );
  }

  return data;
}

export const api = {
  get(path) {
    return request(path);
  },
  post(path, body) {
    return request(path, { method: 'POST', body: JSON.stringify(body ?? {}) });
  },
  health() {
    return request('/api/health');
  },
};
