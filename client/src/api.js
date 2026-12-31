let csrfToken = '';

export async function api(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const isFormData = options.body instanceof FormData;
  const response = await fetch(`/api${path}`, {
    credentials: 'include',
    ...(path.startsWith('/admin/') || path.startsWith('/provider/') || path.startsWith('/ops/')
      ? { cache: 'no-store' }
      : {}),
    headers: {
      ...(!isFormData ? { 'Content-Type': 'application/json' } : {}),
      ...(csrfToken && !['GET', 'HEAD'].includes(method) ? { 'X-CSRF-Token': csrfToken } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  if (body.csrfToken) csrfToken = body.csrfToken;
  return body;
}
