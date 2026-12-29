import { useEffect, useState } from 'react';
export default function OperationsPhoto({ endpoint, body, alt }) {
  const [url, setUrl] = useState('');
  const payload = JSON.stringify(body);
  useEffect(() => {
    const controller = new AbortController();
    let local = '';
    setUrl('');
    fetch(`/api${endpoint}`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(body?.csrfToken ? { 'X-CSRF-Token': body.csrfToken } : {}),
      },
      body: payload,
      signal: controller.signal,
    })
      .then(async (r) => {
        if (!r.ok) return;
        const blob = await r.blob();
        if (!controller.signal.aborted) {
          local = URL.createObjectURL(blob);
          setUrl(local);
        }
      })
      .catch(() => {});
    return () => {
      controller.abort();
      if (local) URL.revokeObjectURL(local);
    };
  }, [endpoint, payload, body?.csrfToken]);
  return url ? <img src={url} alt={alt} className="ops-profile-photo" /> : null;
}
