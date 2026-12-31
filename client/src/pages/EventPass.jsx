import { useEffect, useState } from 'react';
import { api } from '../api.js';
import OperationsPhoto from '../components/OperationsPhoto.jsx';
import '../components/admin/event-operations.css';
export default function EventPass() {
  const [pass, setPass] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token') || '';
  useEffect(() => {
    let active = true;
    api('/ops/public/pass/view', { method: 'POST', body: JSON.stringify({ token }) })
      .then((p) => {
        if (active) setPass(p);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [token]);
  return (
    <main className="ops-pass-shell">
      {error && <p role="alert">{error}</p>}
      {!pass && !error && <p>Loading your pass…</p>}
      {pass && (
        <>
          <article className="ops-digital-pass">
            <header>
              {pass.edition.logo_url ? (
                <img src={pass.edition.logo_url} alt="Retail Jeweller India Forum" />
              ) : (
                <h1>
                  {pass.edition.forum === 'south'
                    ? 'Retail Jeweller South Forum'
                    : 'Retail Jeweller India Forum'}
                </h1>
              )}
              <h2>{pass.edition.name}</h2>
            </header>
            {pass.has_photo && (
              <OperationsPhoto endpoint="/ops/public/pass/photo" body={{ token }} alt={pass.full_name} />
            )}
            <h2>{pass.full_name}</h2>
            <p>{pass.company}</p>
            <p>{pass.designation}</p>
            <strong>
              {(pass.pass_label || (pass.category === 'delegate' ? 'Delegate' : 'Exhibitor')).toUpperCase()}
            </strong>
            <img className="ops-pass-qr" src={pass.qr} alt="Your secure event QR code" />
            <p>{pass.pass_number}</p>
            <footer>
              retailjewellerindiaforum.com
              <br />
              {new Intl.DateTimeFormat('en-IN', {
                dateStyle: 'long',
                timeZone: pass.edition.timezone,
              }).format(new Date(pass.edition.starts_at))}
              <br />
              {pass.edition.venue}
            </footer>
          </article>
          <button
            className="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const response = await fetch('/api/ops/public/pass/pdf', {
                  method: 'POST',
                  credentials: 'include',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ token }),
                });
                if (!response.ok) throw new Error('The pass could not be downloaded.');
                const url = URL.createObjectURL(await response.blob()),
                  a = document.createElement('a');
                a.href = url;
                a.download = `${pass.pass_number}.pdf`;
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              } catch (e) {
                setError(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Download PDF pass
          </button>
        </>
      )}
    </main>
  );
}
