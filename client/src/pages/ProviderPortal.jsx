import ProviderMeetings from '../components/ProviderMeetings.jsx';
import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { api } from '../api.js';
import { useNavigate } from 'react-router-dom';
import './ProviderPortal.css';
import './provider-workspace.css';
export default function ProviderPortal() {
  const routerNavigate = useNavigate();
  const accountView = new URLSearchParams(window.location.search).get('section') === 'account';
  const [user, setUser] = useState(null),
    [loading, setLoading] = useState(true),
    [leads, setLeads] = useState([]),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [camera, setCamera] = useState(false),
    [selected, setSelected] = useState(null),
    [meetingResult, setMeetingResult] = useState(null),
    [search, setSearch] = useState(''),
    [leadPage, setLeadPage] = useState(1),
    [section, setSection] = useState(accountView ? 'profile' : 'overview');
  const scanRequest = useRef(null);
  const leadDialog = useRef(null);
  useEffect(() => {
    if (!leadDialog.current) return;
    if (selected && !leadDialog.current.open) leadDialog.current.showModal();
    if (!selected && leadDialog.current.open) leadDialog.current.close();
  }, [selected]);
  const video = useRef(null),
    stream = useRef(null),
    frame = useRef(null),
    scanning = useRef(false),
    mounted = useRef(true);
  const load = () => api('/provider/leads').then(setLeads);
  useEffect(() => {
    mounted.current = true;
    api('/provider/session')
      .then((u) => {
        if (u.operationsReady && !accountView) {
          routerNavigate('/provider/operations/', { replace: true });
          return;
        }
        setUser(u);
        if (!u.operationsReady) return load();
      })
      .catch((e) => {
        if (e.status !== 401) setError(e.message);
      })
      .finally(() => setLoading(false));
    return () => {
      mounted.current = false;
      stream.current?.getTracks().forEach((t) => t.stop());
      cancelAnimationFrame(frame.current);
    };
  }, [accountView, routerNavigate]);
  function stop() {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    cancelAnimationFrame(frame.current);
    setCamera(false);
  }
  async function scan(value, manual = false) {
    if (scanning.current) return;
    scanning.current = true;
    stop();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const scanKey = JSON.stringify([manual, value]);
      if (scanRequest.current?.key !== scanKey)
        scanRequest.current = { key: scanKey, id: crypto.randomUUID() };
      const lead = await api('/provider/scan', {
        method: 'POST',
        body: JSON.stringify({
          ...(manual ? { pass_number: value } : { value }),
          consent: true,
          capture_only: true,
          request_id: scanRequest.current.id,
        }),
      });
      scanRequest.current = null;
      setSelected(null);
      setMeetingResult(lead);
      setMessage('');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      scanning.current = false;
      setBusy(false);
    }
  }
  async function start() {
    setError('');
    setBusy(true);
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      if (!mounted.current) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = media;
      video.current.srcObject = media;
      await video.current.play();
      setCamera(true);
      const canvas = document.createElement('canvas'),
        ctx = canvas.getContext('2d', { willReadFrequently: true });
      let last = 0;
      const tick = (now) => {
        if (!stream.current) return;
        if (now - last > 250 && video.current.readyState >= 2) {
          last = now;
          canvas.width = Math.min(800, video.current.videoWidth);
          canvas.height = Math.round((video.current.videoHeight * canvas.width) / video.current.videoWidth);
          ctx.drawImage(video.current, 0, 0, canvas.width, canvas.height);
          const image = ctx.getImageData(0, 0, canvas.width, canvas.height),
            code = jsQR(image.data, image.width, image.height);
          if (code) {
            scan(code.data);
            return;
          }
        }
        frame.current = requestAnimationFrame(tick);
      };
      frame.current = requestAnimationFrame(tick);
    } catch (e) {
      stop();
      setError(
        `Camera unavailable. Allow camera access over HTTPS, or enter the Pass ID printed below the QR code. ${e.message}`,
      );
    } finally {
      setBusy(false);
    }
  }
  function navigate(next) {
    stop();
    setLeadPage(1);
    setSelected(null);
    setError('');
    setMessage('');
    setSection(next);
  }
  async function logout() {
    stop();
    setBusy(true);
    try {
      await api('/provider/logout', { method: 'POST' });
      setUser(null);
      setLeads([]);
      setSelected(null);
      setSection('overview');
      setError('');
      setMessage('');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (loading)
    return (
      <main className="provider-portal">
        <p>Loading…</p>
      </main>
    );
  if (!user)
    return (
      <main className="provider-portal provider-login provider-refresh">
        <img
          className="provider-login-logo"
          src="/reference/2027/india-forum-pass-logo.png"
          alt="Retail Jeweller India Forum"
        />
        <p className="provider-kicker">EXHIBITOR WORKSPACE</p>
        <h1>Welcome back</h1>
        <p>Sign in with the service provider account supplied by the organiser.</p>
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            try {
              await api('/provider/login', {
                method: 'POST',
                body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))),
              });
              const u = await api('/provider/session');
              if (u.operationsReady && !accountView) {
                routerNavigate('/provider/operations/', { replace: true });
                return;
              }
              setUser(u);
              if (!u.operationsReady) await load();
            } catch (err) {
              setError(err.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Email
            <input name="email" type="email" autoComplete="username" required />
          </label>
          <label>
            Password
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          <button disabled={busy}>{busy ? 'Signing in...' : 'Sign in to your booth'}</button>
          <a className="provider-reset-link" href="/activate-account/">
            Forgot password?
          </a>
        </form>
      </main>
    );
  const filtered = leads.filter((l) =>
    [l.full_name, l.company, l.email, l.phone].some((v) =>
      String(v || '')
        .toLowerCase()
        .includes(search.toLowerCase()),
    ),
  );
  return (
    <main className="provider-portal provider-dashboard provider-refresh">
      <aside className="provider-sidebar">
        <div className="provider-brand">
          <img src="/reference/2027/india-forum-pass-logo.png" alt="Retail Jeweller India Forum" />
          <span>Service provider</span>
        </div>
        <p className="provider-sidebar-company">
          {user.company || 'Service provider'}
          <small>
            Booth {user.booth_code} · {user.event_year}
          </small>
        </p>
        <nav aria-label="Provider dashboard">
          {user.eventOperations && <a href="/provider/operations/">Event operations</a>}
          {(user.operationsReady
            ? [['profile', 'My account']]
            : [
                ['overview', 'Overview'],
                ['scan', 'Scan visitor'],
                ['leads', 'My leads'],
                ['notes', 'Take notes'],
                ['profile', 'My profile'],
              ]
          ).map(([key, label]) => (
            <button
              key={key}
              disabled={busy}
              aria-current={section === key ? 'page' : undefined}
              onClick={() => navigate(key)}
            >
              {label}
              {key === 'leads' && <span>{leads.length}</span>}
            </button>
          ))}
          <button disabled={busy} className="provider-logout" onClick={logout}>
            Logout
          </button>
        </nav>
      </aside>
      <div className="provider-workspace">
        <header>
          <div>
            <h1>
              {
                {
                  overview: 'Your booth at a glance',
                  scan: 'Scan visitor',
                  leads: 'My leads',
                  notes: 'Take notes',
                  profile: 'My profile',
                }[section]
              }
            </h1>
            <p>
              {user.company || 'Service provider'} · Booth {user.booth_code} · India Forum {user.event_year}
            </p>
          </div>
        </header>
        {error && (
          <p role="alert" className="provider-error">
            {error}
          </p>
        )}
        {message && <p role="status">{message}</p>}
        {!user.operationsReady && (
          <ProviderMeetings
            result={meetingResult}
            onSaved={load}
            section={section}
            leadCount={leads.length}
            onNavigate={navigate}
          />
        )}
        {section === 'scan' && (
          <section>
            <h2>Scan once to capture a visit</h2>
            <p>Scan once, then take notes. Scanning saves the visitor’s contact details for your company.</p>
            <video
              ref={video}
              autoPlay
              playsInline
              muted
              style={{ display: camera ? 'block' : 'none', width: '100%', maxHeight: 340 }}
            />
            {camera ? (
              <button onClick={stop}>Stop camera</button>
            ) : (
              <button disabled={busy} onClick={start}>
                Start camera
              </button>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                scan(new FormData(e.currentTarget).get('pass_number'), true);
                e.currentTarget.reset();
              }}
            >
              <label>
                Or enter Pass ID
                <input
                  name="pass_number"
                  required
                  maxLength="100"
                  autoComplete="off"
                  placeholder="RJIF-2027-XXXXXXXXXX"
                />
              </label>
              <p>Enter the Pass ID printed below the QR code on the delegate pass.</p>
              <button disabled={busy || camera}>Scan pass</button>
            </form>
          </section>
        )}
        {section === 'profile' && (
          <section>
            <h2>Account details</h2>
            <dl className="provider-profile">
              {[
                ['Company', user.company],
                ['Booth', user.booth_code],
                ['Event', `India Forum ${user.event_year}`],
                ['Login email', user.email],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value || '—'}</dd>
                </div>
              ))}
            </dl>
            <p>
              Contact the organiser to update your booth or login email. If you have forgotten your password,
              ask the organiser to reset it.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                setBusy(true);
                setError('');
                setMessage('');
                try {
                  await api('/provider/password', {
                    method: 'POST',
                    body: JSON.stringify(Object.fromEntries(new FormData(form))),
                  });
                  form.reset();
                  stop();
                  setUser(null);
                  setLeads([]);
                  setSelected(null);
                  setSection('overview');
                  setMessage('Password updated. Please log in with your new password.');
                } catch (err) {
                  setError(err.message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <h2>Change password</h2>
              <label>
                Current password
                <input name="current_password" type="password" autoComplete="current-password" required />
              </label>
              <label>
                New password
                <input
                  name="new_password"
                  type="password"
                  autoComplete="new-password"
                  minLength="12"
                  required
                />
              </label>
              <label>
                Confirm new password
                <input
                  name="confirm_password"
                  type="password"
                  autoComplete="new-password"
                  minLength="12"
                  required
                />
              </label>
              <p>Use at least 12 characters. You will need to log in again after saving.</p>
              <button disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button>
            </form>
          </section>
        )}
        <dialog
          ref={leadDialog}
          className="provider-feedback-dialog"
          aria-label="Visitor details"
          onCancel={() => setSelected(null)}
          onClose={() => setSelected(null)}
        >
          {selected && (
            <div>
              <h2>{selected.full_name}</h2>
              <p>{selected.company}</p>
              <p>
                {selected.email} · {selected.phone}
              </p>
              <p>View and update meeting notes in the Take notes tab.</p>
              {selected.notes && (
                <p style={{ whiteSpace: 'pre-wrap' }}>
                  <strong>Latest meeting notes:</strong>
                  <br />
                  {selected.notes}
                </p>
              )}
              <button type="button" onClick={() => setSelected(null)}>
                Close details
              </button>
            </div>
          )}
        </dialog>
        {section === 'leads' && (
          <section>
            <h2>My leads ({leads.length})</h2>
            <p>Visitors who shared their details with your company at this event appear here.</p>
            <a className="provider-download" href="/api/provider/leads.xlsx">
              Download Excel
            </a>
            <label>
              Search your leads
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setLeadPage(1);
                }}
              />
            </label>
            {!leads.length && <p>No visitors scanned yet.</p>}
            <div className="provider-leads provider-lead-list">
              {filtered
                .slice(
                  (Math.min(leadPage, Math.max(1, Math.ceil(filtered.length / 8))) - 1) * 8,
                  Math.min(leadPage, Math.max(1, Math.ceil(filtered.length / 8))) * 8,
                )
                .map((l) => (
                  <button key={l.id} className="provider-lead" onClick={() => setSelected(l)}>
                    <strong>{l.full_name}</strong>
                    <span>{l.company}</span>
                    <small>
                      {l.notes?.trim() ? 'Feedback available · View details' : 'View visitor details'}
                    </small>
                    <small>
                      {l.email} · {l.phone}
                    </small>
                  </button>
                ))}
            </div>
            {filtered.length > 8 && (
              <div className="provider-pagination">
                <button disabled={leadPage <= 1} onClick={() => setLeadPage((page) => page - 1)}>
                  Previous
                </button>
                <span>
                  Page {Math.min(leadPage, Math.max(1, Math.ceil(filtered.length / 8)))} of{' '}
                  {Math.ceil(filtered.length / 8)}
                </span>
                <button
                  disabled={leadPage >= Math.ceil(filtered.length / 8)}
                  onClick={() => setLeadPage((page) => page + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
