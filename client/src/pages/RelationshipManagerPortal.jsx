import OperationsParticipantActivity from '../components/OperationsParticipantActivity.jsx';
import OperationsProviderDirectory from '../components/OperationsProviderDirectory.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import '../components/admin/event-operations.css';
import './relationship-manager.css';
const fields = [
  'full_name',
  'designation',
  'company',
  'email',
  'mobile',
  'whatsapp',
  'city',
  'state',
  'country',
  'business_category',
];
const label = (key) => key.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
function DelegatePhoto({ row, base, large = false }) {
  const [failed, setFailed] = useState('');
  const src = `/api${base}/participants/${row.id}/photo?v=${row.photo_asset_id}`;
  return row.photo_asset_id && failed !== src ? (
    <img
      className={large ? 'rm-avatar rm-avatar-large' : 'rm-avatar'}
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(src)}
    />
  ) : (
    <span
      className={large ? 'rm-avatar rm-initials rm-avatar-large' : 'rm-avatar rm-initials'}
      aria-hidden="true"
    >
      {row.full_name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((n) => n[0])
        .join('')}
    </span>
  );
}
export default function RelationshipManagerPortal() {
  const [editions, setEditions] = useState([]),
    [access, setAccess] = useState('checking'),
    [retry, setRetry] = useState(0),
    [loading, setLoading] = useState(false),
    [opening, setOpening] = useState(null),
    [notice, setNotice] = useState(''),
    [profileTab, setProfileTab] = useState('profile'),
    [edition, setEdition] = useState(''),
    [rows, setRows] = useState({ items: [], total: 0 }),
    [page, setPage] = useState(1),
    [q, setQ] = useState(''),
    [section, setSection] = useState('delegates'),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [selected, setSelected] = useState(null),
    [notes, setNotes] = useState([]);
  const dialog = useRef(null),
    navigate = useNavigate();
  const base = '/ops/rm';
  const failure = useCallback(
    (e) => {
      if (e.status === 401) {
        setAccess('checking');
        setSelected(null);
        setRows({ items: [], total: 0 });
        navigate('/relationship-manager/login', { replace: true });
      } else if (e.status === 403) {
        setSelected(null);
        setRows({ items: [], total: 0 });
        setAccess('denied');
      } else setError(e.message);
    },
    [navigate],
  );
  useEffect(() => {
    let active = true;
    api('/ops/session')
      .then((session) => {
        if (session.role !== 'relationship_manager') {
          if (active) setAccess('denied');
          return null;
        }
        return api(`${base}/editions`);
      })
      .then((r) => {
        if (active && r) {
          setAccess('ready');
          setError('');
          setEditions(r);
          setEdition(String(r[0]?.id || ''));
        }
      })
      .catch((e) => {
        if (active) {
          setAccess('error');
          failure(e);
        }
      });
    return () => {
      active = false;
    };
  }, [failure, retry]);
  useEffect(() => {
    let active = true;
    const update = () => {
      if (edition && access === 'ready') {
        api(`${base}/editions/${edition}/participants?q=${encodeURIComponent(q)}&page=${page}`)
          .then((r) => {
            if (active) {
              setRows(r);
              setLoading(false);
            }
          })
          .catch((e) => {
            if (active) {
              setLoading(false);
              failure(e);
            }
          });
      }
    };
    if (edition && access === 'ready') setLoading(true);
    const timer = setTimeout(update, 200),
      poll = setInterval(update, 15000);
    return () => {
      active = false;
      clearTimeout(timer);
      clearInterval(poll);
    };
  }, [edition, page, q, access, failure]);
  useEffect(() => {
    if (!dialog.current) return;
    if (selected && !dialog.current.open) dialog.current.showModal();
    if (!selected && dialog.current.open) dialog.current.close();
  }, [selected]);
  async function open(row) {
    setError('');
    setNotice('');
    setOpening(row.id);
    try {
      const [profile, history] = await Promise.all([
        api(`${base}/participants/${row.id}`),
        api(`${base}/participants/${row.id}/notes`),
      ]);
      setSelected(profile);
      setRows((previous) => ({
        ...previous,
        items: previous.items.map((row) => (row.id === profile.id ? { ...row, ...profile } : row)),
      }));
      setNotes(history);
    } catch (e) {
      failure(e);
    } finally {
      setOpening(null);
    }
  }
  if (access !== 'ready')
    return (
      <main className="rm-login">
        <section className="rm-login-card">
          <img className="rm-logo" src="/reference/2027/india-forum-pass-logo.png" alt="India Forum" />
          <h1>
            {access === 'checking'
              ? 'Opening your workspace'
              : access === 'denied'
                ? 'Relationship manager access required'
                : 'Unable to open workspace'}
          </h1>
          {access === 'checking' ? (
            <p role="status">Checking your session...</p>
          ) : (
            <>
              <p role="alert">
                {access === 'denied'
                  ? 'This account does not have relationship manager access. Contact the event organiser.'
                  : error}
              </p>
              {access === 'error' && (
                <button
                  className="button"
                  onClick={() => {
                    setAccess('checking');
                    setRetry((v) => v + 1);
                  }}
                >
                  Try again
                </button>
              )}
              <a href="/relationship-manager/login">Relationship manager login</a>
            </>
          )}
        </section>
      </main>
    );
  return (
    <main className="ops-workspace ops-admin rm-workspace">
      <header className="ops-toolbar rm-header">
        <img className="rm-logo" src="/reference/2027/india-forum-pass-logo.png" alt="India Forum" />
        <div>
          <p className="eyebrow">India Forum · Relationship manager</p>
          <h1>Your event workspace</h1>
          <p className="rm-muted">Connect, guide and follow up with your delegates.</p>
        </div>
        <button
          className="button small secondary"
          onClick={async () => {
            try {
              await api('/admin/logout', { method: 'POST' });
              navigate('/relationship-manager/login', { replace: true });
            } catch (e) {
              setError(e.message);
            }
          }}
        >
          Log out
        </button>
      </header>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <nav className="rm-tabs" aria-label="Relationship manager sections">
        <button
          className={section === 'delegates' ? 'active' : ''}
          aria-current={section === 'delegates' ? 'page' : undefined}
          onClick={() => setSection('delegates')}
        >
          My delegates
        </button>
        <button
          className={section === 'providers' ? 'active' : ''}
          aria-current={section === 'providers' ? 'page' : undefined}
          onClick={() => setSection('providers')}
        >
          Service providers
        </button>
        <a className="button small secondary" href="/activate-account/">
          Password reset
        </a>
      </nav>
      <section className="admin-card rm-controls">
        <div className="rm-section-heading">
          <div>
            <p className="rm-kicker">
              {editions.find((e) => String(e.id) === edition)?.name || 'EVENT EDITION'}
            </p>
            <h2>{section === 'delegates' ? 'My delegates' : 'Explore service providers'}</h2>
          </div>
          {section === 'delegates' && <span className="rm-count">{rows.total} assigned</span>}
        </div>
        <div className="ops-toolbar">
          <label>
            Event edition
            <select
              value={edition}
              onChange={(e) => {
                setEdition(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Select edition</option>
              {editions.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name} · {row.edition_key}
                </option>
              ))}
            </select>
          </label>
          {section === 'delegates' && (
            <label>
              Search assigned delegates
              <input
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
                placeholder="Name, company, email or mobile"
              />
            </label>
          )}
        </div>
      </section>
      {notice && (
        <p role="status" className="rm-notice">
          {notice}
        </p>
      )}
      {!editions.length && (
        <section className="admin-card rm-empty">
          <h2>No event assigned yet</h2>
          <p>Your organiser will assign an event and delegates to your account.</p>
        </section>
      )}
      {section === 'providers' && edition && (
        <OperationsProviderDirectory key={edition} edition={edition} onFailure={failure} />
      )}
      {section === 'delegates' && edition && (
        <section aria-busy={loading}>
          {loading ? (
            <p role="status" className="rm-empty">
              Loading delegates...
            </p>
          ) : (
            <div className="rm-delegates">
              {rows.items.map((row) => (
                <article className="rm-delegate" key={row.id}>
                  <div className="rm-person">
                    <DelegatePhoto row={row} base={base} />
                    <div>
                      <h3>{row.full_name}</h3>
                      <p>{row.company || 'Company not provided'}</p>
                      {row.designation && <small>{row.designation}</small>}
                    </div>
                  </div>
                  <span className={`rm-status ${row.is_inside === 1 ? 'inside' : ''}`}>
                    {row.is_inside === 1
                      ? 'Inside venue'
                      : row.is_inside === 0
                        ? 'Outside venue'
                        : 'Yet to check in'}
                  </span>
                  <div className="rm-engagement">
                    <span>
                      <strong>{row.providers_visited || 0}</strong> providers visited
                    </span>
                    <span>
                      <strong>{row.active_meetings || 0}</strong> active meetings
                    </span>
                  </div>
                  <div className="rm-contact">
                    {row.mobile && <a href={`tel:${row.mobile.replace(/[^+0-9]/g, '')}`}>{row.mobile}</a>}
                    {row.email && <a href={`mailto:${row.email}`}>{row.email}</a>}
                  </div>
                  <button
                    className="button small"
                    disabled={opening !== null}
                    onClick={() => {
                      setProfileTab('profile');
                      open(row);
                    }}
                  >
                    {opening === row.id ? 'Opening...' : 'Profile, meetings & notes'}
                  </button>
                </article>
              ))}
            </div>
          )}
          {!loading && !rows.items.length && (
            <div className="admin-card rm-empty">
              <h3>{q ? 'No matching delegates' : 'No delegates assigned yet'}</h3>
              <p>
                {q
                  ? 'Try another name, company or contact detail.'
                  : 'Your assigned delegates will appear here.'}
              </p>
            </div>
          )}
          <div className="ops-pagination">
            <span>{rows.total} delegates</span>
            <button className="button small secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <span>{page}</span>
            <button
              className="button small secondary"
              disabled={page * 30 >= rows.total}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </section>
      )}
      <dialog
        ref={dialog}
        className="awards-editor-dialog rm-profile-dialog"
        aria-label="Assigned delegate profile"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <>
            <div className="rm-profile-heading">
              <h2>{selected.full_name}</h2>
              <button
                type="button"
                className="button small secondary"
                disabled={busy}
                onClick={() => setSelected(null)}
              >
                Close
              </button>
            </div>
            <nav className="rm-tabs rm-profile-tabs" aria-label="Delegate details sections">
              {['profile', 'activity', 'notes'].map((tab) => (
                <button
                  type="button"
                  key={tab}
                  className={profileTab === tab ? 'active' : ''}
                  aria-current={profileTab === tab ? 'page' : undefined}
                  disabled={busy}
                  onClick={() => setProfileTab(tab)}
                >
                  {tab === 'profile'
                    ? 'Profile'
                    : tab === 'activity'
                      ? 'Attendance & meetings'
                      : 'Notes & follow-ups'}
                </button>
              ))}
            </nav>
            {notice && (
              <p role="status" className="rm-notice">
                {notice}
              </p>
            )}
            {profileTab === 'profile' && (
              <>
                <DelegatePhoto row={selected} base={base} large />
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    setError('');
                    try {
                      const data = Object.fromEntries(new FormData(e.currentTarget));
                      for (const key of ['service_interests', 'product_interests'])
                        if (data[key] !== undefined)
                          data[key] = String(data[key])
                            .split('\n')
                            .map((s) => s.trim())
                            .filter(Boolean);
                      await api(`${base}/participants/${selected.id}`, {
                        method: 'PUT',
                        body: JSON.stringify(data),
                      });
                      await open(selected);
                      setNotice('Delegate profile saved.');
                    } catch (err) {
                      failure(err);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <fieldset disabled={busy || !selected.can_edit_profile}>
                    <div className="ops-fields">
                      {fields.map((key) => (
                        <label key={key}>
                          {label(key)}
                          <input
                            name={key}
                            defaultValue={selected[key] || ''}
                            required={key === 'full_name'}
                            maxLength={['mobile', 'whatsapp'].includes(key) ? 40 : 255}
                          />
                        </label>
                      ))}
                    </div>
                    <button className="button small">Save profile</button>
                  </fieldset>
                </form>
                {selected.can_edit_profile && (
                  <label>
                    Upload / capture profile photo
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      capture="user"
                      disabled={busy}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        setBusy(true);
                        try {
                          const data = new FormData();
                          data.set('photo', file);
                          await api(`${base}/participants/${selected.id}/photo`, {
                            method: 'POST',
                            body: data,
                          });
                          await open(selected);
                        } catch (err) {
                          failure(err);
                        } finally {
                          setBusy(false);
                          e.target.value = '';
                        }
                      }}
                    />
                  </label>
                )}
              </>
            )}
            {profileTab === 'activity' && (
              <OperationsParticipantActivity
                role="rm"
                participant={selected}
                timezone={editions.find((e) => String(e.id) === edition)?.timezone}
              />
            )}
            {profileTab === 'notes' && (
              <>
                <h3>Internal notes</h3>
                <div className="ops-notes">
                  {notes.map((note) => (
                    <p key={note.id}>{note.body}</p>
                  ))}
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    setBusy(true);
                    try {
                      await api(`${base}/participants/${selected.id}/notes`, {
                        method: 'POST',
                        body: JSON.stringify(Object.fromEntries(new FormData(form))),
                      });
                      form.reset();
                      await open(selected);
                      setNotice('Internal note saved.');
                    } catch (err) {
                      failure(err);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <label>
                    Note / follow-up
                    <textarea name="body" maxLength={4000} required />
                  </label>
                  <label>
                    Follow-up due (optional, include timezone)
                    <input name="follow_up_at" placeholder="2027-01-06T10:00:00+05:30" />
                  </label>
                  <button className="button small" disabled={busy}>
                    Add note
                  </button>
                </form>
              </>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <button className="button small secondary" disabled={busy} onClick={() => setSelected(null)}>
              Close
            </button>
          </>
        )}
      </dialog>
    </main>
  );
}
