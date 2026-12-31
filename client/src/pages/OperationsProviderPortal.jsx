import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useNavigate } from 'react-router-dom';
import './provider-workspace.css';
import OperationsScanner from '../components/OperationsScanner.jsx';
import OperationsPhoto from '../components/OperationsPhoto.jsx';
import './ProviderPortal.css';
import '../components/admin/event-operations.css';
const profileFields = [
  'company_name',
  'description',
  'address',
  'contact_person',
  'designation',
  'email',
  'mobile',
  'whatsapp',
  'website',
  'social_links',
  'service_categories',
  'products_services',
];
const title = (key) => key.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
export default function OperationsProviderPortal() {
  const [session, setSession] = useState(null),
    [membership, setMembership] = useState(''),
    [section, setSection] = useState('overview'),
    [data, setData] = useState({ items: [], totals: [] }),
    [page, setPage] = useState(1),
    [status, setStatus] = useState('in_progress'),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [preview, setPreview] = useState(null),
    [credential, setCredential] = useState(''),
    [feedback, setFeedback] = useState(null),
    [station, setStation] = useState(''),
    [stations, setStations] = useState([]),
    [cancelling, setCancelling] = useState(null);
  const navigate = useNavigate();
  const cancelDialog = useRef(null),
    feedbackDialog = useRef(null),
    pending = useRef(null),
    current = session?.memberships.find((m) => String(m.id) === membership);
  const base = current
    ? `/ops/provider/editions/${current.event_id}/companies/${current.organisation_id}`
    : '';
  useEffect(() => {
    let active = true;
    api('/ops/provider/session')
      .then((r) => {
        if (active) {
          setSession(r);
          setMembership(String(r.memberships[0]?.id || ''));
        }
      })
      .catch((e) => {
        if (active) {
          if (e.status === 401) navigate('/provider/', { replace: true });
          else setError(e.message);
        }
      });
    return () => {
      active = false;
    };
  }, [navigate]);
  const reload = useCallback(async () => {
    if (base) setData(await api(`${base}/meetings?status=${status}&page=${page}`));
  }, [base, status, page]);
  useEffect(() => {
    let active = true;
    async function update() {
      try {
        if (base) {
          const r = await api(`${base}/meetings?status=${status}&page=${page}`);
          if (active) setData(r);
        }
      } catch (e) {
        if (active) setError(e.message);
      }
    }
    update();
    const timer = setInterval(update, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [base, status, page]);
  useEffect(() => {
    if (!feedbackDialog.current) return;
    if (feedback && !feedbackDialog.current.open) feedbackDialog.current.showModal();
    if (!feedback && feedbackDialog.current.open) feedbackDialog.current.close();
  }, [feedback]);
  useEffect(() => {
    if (!cancelDialog.current) return;
    if (cancelling) cancelDialog.current.showModal();
    else cancelDialog.current.close();
  }, [cancelling]);
  useEffect(() => {
    let active = true;
    setStation('');
    if (base)
      api(`${base}/stations`)
        .then((r) => {
          if (active) setStations(r);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    return () => {
      active = false;
    };
  }, [base, preview]);
  async function action(name, extra) {
    if (!current) return;
    const payload = { event_id: current.event_id, membership_id: current.id, ...extra },
      key = JSON.stringify([name, payload]);
    if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
    const result = await api(`/ops/provider/meetings/${name}`, {
      method: 'POST',
      body: JSON.stringify({ ...payload, request_key: pending.current.id }),
    });
    pending.current = null;
    return result;
  }
  async function scan(value) {
    setBusy(true);
    setError('');
    setPreview(null);
    try {
      const r = await api('/ops/provider/meetings/preview', {
        method: 'POST',
        body: JSON.stringify({ event_id: current.event_id, membership_id: current.id, credential: value }),
      });
      setCredential(value);
      setPreview(r);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const time = (value) =>
    value
      ? new Intl.DateTimeFormat('en-IN', {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: current?.timezone || 'Asia/Kolkata',
        }).format(new Date(value))
      : '—';
  if (!session)
    return (
      <main className="provider-portal provider-login provider-refresh">
        <img
          className="provider-login-logo"
          src="/reference/2027/india-forum-pass-logo.png"
          alt="India Forum"
        />
        <h1>Opening your workspace</h1>
        {error ? (
          <>
            <p role="alert">{error}</p>
            <a href="/provider/">Service provider login</a>
          </>
        ) : (
          <p role="status">Checking your session...</p>
        )}
      </main>
    );
  return (
    <main className="provider-portal provider-dashboard ops-admin provider-refresh">
      <aside className="provider-sidebar">
        <img
          src="/reference/2027/india-forum-pass-logo.png"
          alt="India Forum"
          style={{ width: '100%', background: 'white', padding: 8, boxSizing: 'border-box' }}
        />
        <h2>Your booth workspace</h2>
        <nav aria-label="Event operations">
          {['overview', 'scan', 'meetings', 'profile', 'representatives'].map((key) => (
            <button
              key={key}
              aria-current={section === key ? 'page' : undefined}
              onClick={() => {
                setSection(key);
                setPreview(null);
                setError('');
              }}
            >
              {key === 'meetings' ? 'Meetings & notes' : key === 'scan' ? 'Scan visitor' : title(key)}
            </button>
          ))}
          <a href="/provider/">Account &amp; password</a>
          <button
            onClick={async () => {
              try {
                await api('/provider/logout', { method: 'POST' });
                window.location.assign('/provider/');
              } catch (e) {
                setError(e.message);
              }
            }}
          >
            Log out
          </button>
        </nav>
      </aside>
      <div className="provider-workspace">
        <header>
          <p className="eyebrow">Walk-in Buyer–Seller Meetings</p>
          <h1>
            {section === 'overview'
              ? 'Your booth at a glance'
              : section === 'meetings'
                ? 'Meetings & notes'
                : title(section)}
          </h1>
          <label>
            Event and booth
            <select
              value={membership}
              onChange={(e) => {
                setMembership(e.target.value);
                setPreview(null);
                setPage(1);
              }}
            >
              {session?.memberships.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · {m.booth_code}
                </option>
              ))}
            </select>
          </label>
        </header>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        {!session && (
          <p>
            <a href="/provider/">Log in to your service provider account</a>
          </p>
        )}
        {session && !current && <p>Your event operator membership has not been assigned yet.</p>}
        {current && (
          <>
            {section === 'overview' && (
              <section className="provider-card">
                <p className="provider-kicker">BOOTH {current.booth_code}</p>
                <h2>Make every conversation count</h2>
                <p>Scan a visitor, start a meeting and capture notes for your next follow-up.</p>
                <div className="ops-stats">
                  {['in_progress', 'completed', 'cancelled'].map((s) => (
                    <article key={s}>
                      <strong>{data.totals.find((t) => t.status === s)?.total || 0}</strong>
                      <span>{title(s)}</span>
                    </article>
                  ))}
                </div>
                <p>
                  Booth {current.booth_code} · Operator capacity: {current.capacity ?? 'Unlimited'}
                </p>
                <button className="button" onClick={() => setSection('scan')}>
                  Scan visitor
                </button>
              </section>
            )}
            {section === 'scan' && (
              <section className="provider-card">
                <OperationsScanner disabled={busy} onScan={scan} />
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    scan(new FormData(e.currentTarget).get('credential'));
                  }}
                >
                  <label>
                    Pass ID or QR link
                    <input name="credential" required />
                  </label>
                  <button className="button small secondary" disabled={busy}>
                    Find delegate
                  </button>
                </form>
                {preview && (
                  <article className="ops-scan-preview">
                    {preview.participant.photo_asset_id && (
                      <OperationsPhoto
                        endpoint="/ops/provider/photos/delegate"
                        body={{
                          event_id: current.event_id,
                          membership_id: current.id,
                          credential,
                          csrfToken: session.csrfToken,
                        }}
                        alt={preview.participant.full_name}
                      />
                    )}
                    <h2>{preview.participant.full_name}</h2>
                    <p>
                      {preview.participant.company} · {preview.participant.designation}
                    </p>
                    <p>
                      Interests:{' '}
                      {[
                        ...preview.participant.service_interests,
                        ...preview.participant.product_interests,
                      ].join(', ') || 'Not supplied'}
                    </p>
                    <p>{preview.history.length} previous meeting record(s) with your organisation</p>
                    {stations.length > 0 && (
                      <label>
                        Meeting station
                        <select value={station} onChange={(e) => setStation(e.target.value)}>
                          <option value="">No specific station</option>
                          {stations.map((s) => (
                            <option key={s.name} value={s.name} disabled={Boolean(s.occupied)}>
                              {s.name}
                              {s.occupied ? ' � occupied' : ''}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    <button
                      className="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setError('');
                        try {
                          const r = await action('start', { credential, station: station || null });
                          setPreview(null);
                          setNotice(
                            r.result === 'already_in_progress'
                              ? 'This delegate already has a meeting at your booth.'
                              : 'Meeting started.',
                          );
                          setSection('meetings');
                          setStatus('in_progress');
                          await reload();
                        } catch (e) {
                          setError(e.message);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      Start meeting
                    </button>
                  </article>
                )}
              </section>
            )}
            {section === 'meetings' && (
              <section className="provider-card">
                <div className="ops-toolbar">
                  {['in_progress', 'completed', 'cancelled'].map((s) => (
                    <button
                      key={s}
                      className={`button small ${status === s ? '' : 'secondary'}`}
                      onClick={() => {
                        setStatus(s);
                        setPage(1);
                      }}
                    >
                      {title(s)}
                    </button>
                  ))}
                  <a
                    className="button small secondary"
                    href={`/api/ops/provider/editions/${current.event_id}/companies/${current.organisation_id}/reports/meetings.xlsx`}
                  >
                    Download Excel
                  </a>
                </div>
                <div className="table-wrap ops-table">
                  <table>
                    <thead>
                      <tr>
                        {['Delegate', 'Company', 'Started', 'Duration', 'Notes', 'Actions'].map((t) => (
                          <th key={t}>{t}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((m) => (
                        <tr key={m.id}>
                          <td data-label="Delegate">{m.full_name}</td>
                          <td data-label="Company">{m.company}</td>
                          <td data-label="Started">{time(m.started_at)}</td>
                          <td data-label="Duration">
                            {m.duration_seconds === null
                              ? 'In progress'
                              : `${Math.round(m.duration_seconds / 60)} min`}
                          </td>
                          <td data-label="Notes">{m.notes?.trim() ? 'Notes saved' : 'No notes yet'}</td>
                          <td data-label="Actions">
                            {m.status === 'in_progress' ? (
                              <>
                                <button
                                  className="button small"
                                  disabled={busy}
                                  onClick={async () => {
                                    setBusy(true);
                                    setError('');
                                    try {
                                      await action('complete', { meeting_id: m.id });
                                      await reload();
                                      setFeedback(m);
                                    } catch (e) {
                                      setError(e.message);
                                    } finally {
                                      setBusy(false);
                                    }
                                  }}
                                >
                                  Complete meeting
                                </button>
                                <button
                                  className="button small secondary"
                                  disabled={busy}
                                  onClick={() => setCancelling(m)}
                                >
                                  Cancel meeting
                                </button>
                              </>
                            ) : (
                              <button className="button small secondary" onClick={() => setFeedback(m)}>
                                Take notes
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!data.items.length && <p>No meetings in this view.</p>}
                </div>
                <div className="ops-pagination">
                  <button
                    className="button small secondary"
                    disabled={page <= 1}
                    onClick={() => setPage(page - 1)}
                  >
                    Previous
                  </button>
                  <span>Page {page}</span>
                  <button
                    className="button small secondary"
                    disabled={data.items.length < 15}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </button>
                </div>
              </section>
            )}
            {section === 'profile' && <ProviderProfile key={base} base={base} />}
            {section === 'representatives' && <Representatives key={base} base={base} current={current} />}
          </>
        )}
      </div>
      <dialog
        ref={cancelDialog}
        className="awards-editor-dialog"
        aria-label="Cancel meeting"
        onClose={() => setCancelling(null)}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const reason = new FormData(e.currentTarget).get('reason');
            setBusy(true);
            setError('');
            try {
              await action('cancel', { meeting_id: cancelling.id, reason });
              setCancelling(null);
              await reload();
              setNotice('Meeting cancelled.');
            } catch (err) {
              setError(err.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <h2>Cancel meeting</h2>
          <p>{cancelling?.full_name}</p>
          <label>
            Reason
            <textarea name="reason" required maxLength={1000} />
          </label>
          <button className="button small" disabled={busy}>
            Confirm cancellation
          </button>
          <button
            className="button small secondary"
            type="button"
            disabled={busy}
            onClick={() => setCancelling(null)}
          >
            Keep meeting
          </button>
          {error && <p role="alert">{error}</p>}
        </form>
      </dialog>
      <dialog
        ref={feedbackDialog}
        className="awards-editor-dialog"
        aria-label="Take notes"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClose={() => setFeedback(null)}
      >
        {feedback && (
          <form
            key={feedback.id}
            onSubmit={async (e) => {
              e.preventDefault();
              const values = Object.fromEntries(new FormData(e.currentTarget));
              setBusy(true);
              setError('');
              try {
                await action('complete', { meeting_id: feedback.id, feedback: values });
                setFeedback(null);
                setNotice('Meeting notes saved.');
                await reload();
              } catch (err) {
                setError(err.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <p className="provider-kicker">MEETING NOTES</p>
            <h2>Take notes</h2>
            <p>
              {feedback.full_name} / {feedback.company}
            </p>
            <fieldset disabled={busy}>
              <p>Capture requirements and next steps. Notes are visible to your company and the organiser.</p>
              <label>
                Meeting notes
                <textarea
                  name="notes"
                  required
                  maxLength={4000}
                  rows={6}
                  defaultValue={feedback.notes || ''}
                  placeholder="What did you discuss? What needs a follow-up?"
                />
              </label>
              <button className="button small">Save notes</button>
              <button type="button" className="button small secondary" onClick={() => setFeedback(null)}>
                Close
              </button>
            </fieldset>
            {error && <p role="alert">{error}</p>}
          </form>
        )}
      </dialog>
    </main>
  );
}
function ProviderProfile({ base }) {
  const [profile, setProfile] = useState(null),
    [assets, setAssets] = useState([]),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    Promise.all([api(`${base}/profile`), api(`${base}/assets`)])
      .then(([p, a]) => {
        if (active) {
          setProfile(p);
          setAssets(a);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [base]);
  return (
    <section className="provider-card">
      <h2>Company profile</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {profile && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            try {
              const p = await api(`${base}/profile`, {
                method: 'PUT',
                body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))),
              });
              setProfile(p);
              setNotice('Submitted for administrator approval.');
            } catch (err) {
              setError(err.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <p>Status: {profile.approval_status}</p>
          <fieldset disabled={busy}>
            <div className="ops-fields">
              {profileFields.map((k) => (
                <label key={k}>
                  {title(k)}
                  <textarea
                    name={k}
                    defaultValue={profile.details[k] || ''}
                    required={k === 'company_name'}
                    maxLength={['description', 'products_services', 'highlights'].includes(k) ? 8000 : 2000}
                  />
                </label>
              ))}
            </div>
            <button className="button small">Submit profile</button>
          </fieldset>
        </form>
      )}
      <h3>Company files</h3>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          setBusy(true);
          try {
            await api(`${base}/assets`, { method: 'POST', body: new FormData(form) });
            setAssets(await api(`${base}/assets`));
            form.reset();
            setNotice('File uploaded privately.');
          } catch (err) {
            setError(err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy}>
          <div className="ops-fields">
            <label>
              File type
              <select name="kind">
                {[
                  'logo',
                  'catalogue',
                  'brochure',
                  'product_photo',
                  'company_photo',
                  'promotional_material',
                ].map((k) => (
                  <option key={k} value={k}>
                    {title(k)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              File (up to 12 MB)
              <input
                type="file"
                name="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                required
              />
            </label>
          </div>
          <button className="button small secondary">Upload file</button>
        </fieldset>
      </form>
      <div className="ops-table">
        {assets.map((a) => (
          <p key={a.id}>
            {title(a.kind)}: <a href={`/api/ops/provider/assets/${a.id}`}>{a.original_name}</a>
          </p>
        ))}
      </div>
    </section>
  );
}
function Representatives({ base, current }) {
  const [rows, setRows] = useState([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [adding, setAdding] = useState(false),
    [editing, setEditing] = useState(null);
  const dialog = useRef(null);
  useEffect(() => {
    let active = true;
    api(`${base}/representatives`)
      .then((r) => {
        if (active) setRows(r);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [base]);
  useEffect(() => {
    if (adding) dialog.current.showModal();
    else dialog.current.close();
  }, [adding]);
  return (
    <section className="provider-card">
      <div className="ops-toolbar">
        <h2>Attending representatives</h2>
        <button
          className="button small"
          onClick={() => {
            setEditing(null);
            setAdding(true);
          }}
        >
          Add representative
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <p>
        Representatives receive individual event passes after approval. Operator login access is assigned
        separately.
      </p>
      <div className="ops-table">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Status</th>
              <th>Photo</th>
              <th>Pass</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <button
                    className="button small secondary"
                    onClick={() => {
                      setEditing(r);
                      setAdding(true);
                    }}
                  >
                    {r.full_name}
                  </button>
                </td>
                <td>{r.approval_status}</td>
                <td>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    capture="user"
                    disabled={busy}
                    onChange={async (e) => {
                      if (!e.target.files?.[0]) return;
                      setBusy(true);
                      try {
                        const data = new FormData();
                        data.set('file', e.target.files[0]);
                        await api(
                          `/ops/provider/editions/${current.event_id}/representatives/${r.id}/photo`,
                          { method: 'POST', body: data },
                        );
                        setRows(await api(`${base}/representatives`));
                      } catch (err) {
                        setError(err.message);
                      } finally {
                        setBusy(false);
                        e.target.value = '';
                      }
                    }}
                  />
                </td>
                <td>
                  <button
                    className="button small secondary"
                    disabled={busy}
                    onClick={async () => {
                      try {
                        const p = await api(
                          `/ops/provider/editions/${current.event_id}/representatives/${r.id}/pass`,
                        );
                        window.open(p.url, '_blank', 'noopener,noreferrer');
                      } catch (e) {
                        setError(e.message);
                      }
                    }}
                  >
                    View pass
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dialog
        ref={dialog}
        className="awards-editor-dialog"
        aria-label="New representative"
        onClose={() => setAdding(false)}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await api(`${base}/representatives${editing ? `/${editing.id}` : ''}`, {
                method: editing ? 'PUT' : 'POST',
                body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))),
              });
              setRows(await api(`${base}/representatives`));
              e.target.reset();
              setAdding(false);
            } catch (err) {
              setError(err.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <h2>{editing ? 'Edit representative' : 'Add representative'}</h2>
          <fieldset disabled={busy}>
            {['full_name', 'designation', 'company', 'email', 'mobile', 'whatsapp'].map((k) => (
              <label key={k}>
                {title(k)}
                <input
                  key={`${editing?.id || 'new'}-${k}`}
                  name={k}
                  defaultValue={editing?.[k] || ''}
                  required={k === 'full_name'}
                />
              </label>
            ))}
            <button className="button small">Submit for approval</button>
            <button type="button" className="button small secondary" onClick={() => setAdding(false)}>
              Close
            </button>
          </fieldset>
          {error && <p role="alert">{error}</p>}
        </form>
      </dialog>
    </section>
  );
}
