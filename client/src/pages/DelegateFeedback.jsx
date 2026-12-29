import { useEffect, useState } from 'react';
import { api } from '../api.js';
export default function DelegateFeedback() {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token') || '';
  const [info, setInfo] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState(false);
  useEffect(() => {
    let active = true;
    api('/ops/public/delegate-feedback/view', { method: 'POST', body: JSON.stringify({ token }) })
      .then((r) => {
        if (active) setInfo(r);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [token]);
  return (
    <main className="admin-shell center">
      <section className="admin-card login-card">
        <h1>Meeting feedback</h1>
        {error && <p role="alert">{error}</p>}
        {done ? (
          <p role="status">Thank you. Your feedback has been recorded.</p>
        ) : (
          info && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  const d = new FormData(e.currentTarget);
                  await api('/ops/public/delegate-feedback/submit', {
                    method: 'POST',
                    body: JSON.stringify({
                      token,
                      rating: Number(d.get('rating')),
                      comments: d.get('comments'),
                    }),
                  });
                  setDone(true);
                } catch (err) {
                  setError(err.message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <p>
                {info.full_name}, how was your meeting with {info.provider}?
              </p>
              <fieldset disabled={busy}>
                <label>
                  Rating
                  <select name="rating" required>
                    <option value="">Choose a rating</option>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n} / 5
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Comments
                  <textarea name="comments" maxLength={4000} />
                </label>
                <button className="button">Submit feedback</button>
              </fieldset>
            </form>
          )
        )}
      </section>
    </main>
  );
}
