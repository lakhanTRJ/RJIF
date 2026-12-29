import OperationsAddDelegate from './OperationsAddDelegate.jsx';
import OperationsParticipantActivity from '../OperationsParticipantActivity.jsx';
import OperationsSettings from './OperationsSettings.jsx';
import OperationsProviders from './OperationsProviders.jsx';
import OperationsDashboard from './OperationsDashboard.jsx';
import OperationsPassControls from './OperationsPassControls.jsx';
import OperationsManagers from './OperationsManagers.jsx';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
import './event-operations.css';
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
const title = (key) => key.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
export default function EventOperations() {
  const [editions, setEditions] = useState([]),
    [edition, setEdition] = useState(''),
    [directory, setDirectory] = useState({ items: [], total: 0 }),
    [search, setSearch] = useState(''),
    [category, setCategory] = useState('delegate'),
    [approval, setApproval] = useState(''),
    [page, setPage] = useState(1),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [selected, setSelected] = useState(null),
    [notes, setNotes] = useState([]),
    [preview, setPreview] = useState(null),
    [orders, setOrders] = useState(''),
    [tab, setTab] = useState('overview');
  const editionDialog = useRef(null),
    profileDialog = useRef(null),
    importDialog = useRef(null);
  async function loadEditions() {
    await api('/ops/session');
    const rows = await api('/ops/admin/editions');
    setEditions(rows);
    setEdition((value) => value || (rows.length ? String(rows[0].id) : ''));
  }
  async function load() {
    if (edition)
      setDirectory(
        await api(
          `/ops/admin/editions/${edition}/participants?q=${encodeURIComponent(search)}&page=${page}&category=${category}&approval=${approval}`,
        ),
      );
  }
  useEffect(() => {
    let active = true;
    api('/ops/session')
      .then(() => api('/ops/admin/editions'))
      .then((rows) => {
        if (active) {
          setEditions(rows);
          setEdition((value) => value || (rows.length ? String(rows[0].id) : ''));
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (!edition || tab !== 'delegates') return;
      api(
        `/ops/admin/editions/${edition}/participants?q=${encodeURIComponent(search)}&page=${page}&category=${category}&approval=${approval}`,
      )
        .then((rows) => {
          if (active) setDirectory(rows);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [edition, search, page, tab, category, approval]);
  useEffect(() => {
    if (selected && !profileDialog.current.open) profileDialog.current.showModal();
    if (!selected && profileDialog.current.open) profileDialog.current.close();
  }, [selected]);
  async function openProfile(row) {
    setError('');
    try {
      const [profile, history] = await Promise.all([
        api(`/ops/admin/participants/${row.id}`),
        api(`/ops/admin/participants/${row.id}/notes`),
      ]);
      setSelected(profile);
      setNotes(history);
    } catch (e) {
      setError(e.message);
    }
  }
  const current = editions.find((row) => String(row.id) === edition);
  const sourceIds = () =>
    orders
      .split(/[,\s]+/)
      .filter(Boolean)
      .map(Number);
  return (
    <div className="ops-admin ops-console">
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <div className="ops-toolbar ops-event-switcher">
        <label>
          Event edition
          <select
            value={edition}
            onChange={(e) => {
              setEdition(e.target.value);
              setPage(1);
              setSearch('');
              setPreview(null);
            }}
          >
            <option value="">Select edition</option>
            {editions.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name} · {row.forum} · {row.edition_key}
              </option>
            ))}
          </select>
        </label>
        <button className="button small" onClick={() => editionDialog.current.showModal()}>
          Create draft edition
        </button>
      </div>
      {current && (
        <>
          <div className="ops-event-context">
            <span>{current.venue}</span>
            <span>{current.timezone}</span>
            <span className={`ops-status ops-status-${current.status}`}>{current.status}</span>
            {!current.ops_enabled && <span>Activation pending</span>}
          </div>
          <nav className="ops-section-nav" aria-label="Event management sections">
            {[
              ['overview', 'Overview'],
              ['delegates', 'Delegates'],
              ['providers', 'Service providers'],
              ['managers', 'Relationship managers'],
              ['settings', 'Settings'],
              ['audits', 'Audit log'],
            ].map(([key, label]) => (
              <button
                key={key}
                className={tab === key ? 'is-active' : ''}
                aria-pressed={tab === key}
                onClick={() => setTab(key)}
              >
                {label}
              </button>
            ))}
          </nav>
          {tab === 'settings' ? (
            <OperationsSettings key={edition} edition={edition} onUpdated={loadEditions} />
          ) : tab === 'providers' ? (
            <OperationsProviders key={edition} edition={edition} onParticipant={openProfile} />
          ) : tab === 'overview' ? (
            <OperationsDashboard
              key={edition}
              edition={edition}
              timezone={current?.timezone || 'Asia/Kolkata'}
            />
          ) : tab === 'managers' ? (
            <OperationsManagers key={edition} edition={edition} />
          ) : tab === 'audits' ? (
            <AuditList key={edition} edition={edition} timezone={current?.timezone} />
          ) : (
            <>
              <div className="ops-toolbar">
                <OperationsAddDelegate
                  edition={edition}
                  onCreated={async (row) => {
                    await load();
                    await openProfile(row);
                  }}
                />
                <label>
                  Category
                  <select
                    value={category}
                    onChange={(e) => {
                      setCategory(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">All participants</option>
                    <option value="delegate">Delegates</option>
                    <option value="provider_representative">Representatives</option>
                  </select>
                </label>
                <label>
                  Approval
                  <select
                    value={approval}
                    onChange={(e) => {
                      setApproval(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">All statuses</option>
                    <option value="pending">Pending</option>
                    <option value="approved">Approved</option>
                    <option value="revoked">Revoked</option>
                  </select>
                </label>
                <label>
                  Search delegates
                  <input
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Name, company, email or mobile"
                  />
                </label>
                <button
                  className="button small secondary"
                  onClick={() => {
                    setPreview(null);
                    setOrders('');
                    importDialog.current.showModal();
                  }}
                >
                  Import registrations
                </button>
              </div>
              <div className="table-wrap ops-table">
                <table>
                  <thead>
                    <tr>
                      {['Delegate', 'Company', 'Source', 'Payment', 'Profile', 'Details'].map((label) => (
                        <th key={label}>{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {directory.items.map((row) => (
                      <tr key={row.id}>
                        <td>
                          #{row.id} — {row.full_name}
                        </td>
                        <td>{row.company}</td>
                        <td>{row.registration_type}</td>
                        <td>{row.payment_status || 'Not linked to payment'}</td>
                        <td>{row.photo_asset_id ? 'Photo saved' : 'Photo missing'}</td>
                        <td>
                          <button className="button small secondary" onClick={() => openProfile(row)}>
                            View / edit
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!directory.items.length && <p>No participants match this view.</p>}
              </div>
              <div className="ops-pagination">
                <span>{directory.total} participants</span>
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
                  disabled={page * 30 >= directory.total}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            </>
          )}
        </>
      )}
      <dialog ref={editionDialog} className="awards-editor-dialog" aria-label="Create event edition">
        <h2>Create draft event edition</h2>
        <p>
          Use UTC timestamps or include an explicit offset, for example 2027-01-06T08:00:00+05:30. Creating a
          draft does not activate the new gate or booth workflow.
        </p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            setBusy(true);
            setError('');
            try {
              const row = await api('/ops/admin/editions', {
                method: 'POST',
                body: JSON.stringify(Object.fromEntries(new FormData(form))),
              });
              await loadEditions();
              setEdition(String(row.id));
              editionDialog.current.close();
              form.reset();
              setNotice('Draft edition created.');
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
                Forum
                <select name="forum">
                  <option value="india">India Forum</option>
                  <option value="south">South Forum</option>
                </select>
              </label>
              {['edition_key', 'name', 'venue', 'timezone', 'starts_at', 'ends_at'].map((key) => (
                <label key={key}>
                  {title(key)}
                  <input name={key} required defaultValue={key === 'timezone' ? 'Asia/Kolkata' : ''} />
                </label>
              ))}
            </div>
            <button className="button small">Create draft</button>
            <button
              type="button"
              className="button small secondary"
              onClick={() => editionDialog.current.close()}
            >
              Close
            </button>
          </fieldset>
          {error && <p role="alert">{error}</p>}
        </form>
      </dialog>
      <dialog ref={importDialog} className="awards-editor-dialog" aria-label="Import delegate registrations">
        <h2>Import existing registrations</h2>
        <p>
          Select the exact source order IDs from Registrations. A preview is required; existing participant
          profiles are kept when an import is repeated.
        </p>
        <label>
          Source order IDs
          <textarea
            value={orders}
            onChange={(e) => {
              setOrders(e.target.value);
              setPreview(null);
            }}
            placeholder="12, 13, 14"
          />
        </label>
        <button
          disabled={busy}
          className="button small"
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              setPreview(
                await api(`/ops/admin/editions/${edition}/import/preview`, {
                  method: 'POST',
                  body: JSON.stringify({ source_order_ids: sourceIds() }),
                }),
              );
            } catch (e) {
              setError(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Preview
        </button>
        {preview && (
          <>
            <p>
              {preview.total} participant(s) selected for {current?.name}.
            </p>
            <div className="table-wrap ops-table">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Company</th>
                    <th>Payment</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.items.slice(0, 20).map((row) => (
                    <tr key={row.attendee_id}>
                      <td>
                        #{row.id} — {row.full_name}
                      </td>
                      <td>{row.company}</td>
                      <td>{row.payment_status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button
              className="button small"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  const result = await api(`/ops/admin/editions/${edition}/import/confirm`, {
                    method: 'POST',
                    body: JSON.stringify({ source_order_ids: preview.source_order_ids }),
                  });
                  setNotice(`${result.imported} imported; ${result.existing} existing profiles retained.`);
                  importDialog.current.close();
                  await load();
                } catch (e) {
                  setError(e.message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Confirm import
            </button>
          </>
        )}
        <button type="button" className="button small secondary" onClick={() => importDialog.current.close()}>
          Close
        </button>
        {error && <p role="alert">{error}</p>}
      </dialog>
      <dialog
        ref={profileDialog}
        className="awards-editor-dialog"
        aria-label="Delegate profile"
        onClose={() => setSelected(null)}
        onCancel={() => setSelected(null)}
      >
        {selected && (
          <>
            <h2>{selected.full_name}</h2>
            <p>
              {selected.company} · {selected.category}
            </p>
            {selected.photo_asset_id && (
              <img
                className="ops-photo"
                src={`/api/ops/admin/participants/${selected.id}/photo?v=${selected.photo_asset_id}`}
                alt={selected.full_name}
              />
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setError('');
                try {
                  await api(`/ops/admin/participants/${selected.id}`, {
                    method: 'PUT',
                    body: JSON.stringify(
                      (() => {
                        const data = Object.fromEntries(new FormData(e.currentTarget));
                        for (const key of ['service_interests', 'product_interests'])
                          if (data[key] !== undefined)
                            data[key] = String(data[key])
                              .split('\n')
                              .map((s) => s.trim())
                              .filter(Boolean);
                        return data;
                      })(),
                    ),
                  });
                  await load();
                  setNotice('Delegate profile saved.');
                  setSelected(null);
                } catch (err) {
                  setError(err.message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <fieldset disabled={busy}>
                <div className="ops-fields">
                  {fields.map((key) => (
                    <label key={key}>
                      {title(key)}
                      <input name={key} defaultValue={selected[key] || ''} required={key === 'full_name'} />
                    </label>
                  ))}
                </div>
                <div className="ops-fields">
                  {['service_interests', 'product_interests'].map((key) => (
                    <label key={key}>
                      {title(key)} (one per line)
                      <textarea name={key} rows={3} defaultValue={(selected[key] || []).join('\n')} />
                    </label>
                  ))}
                </div>
                <button className="button small">Save profile</button>
              </fieldset>
            </form>
            <label>
              Upload photograph or capture on mobile
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                capture="user"
                disabled={busy}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setBusy(true);
                  setError('');
                  try {
                    const body = new FormData();
                    body.append('photo', file);
                    await api(`/ops/admin/participants/${selected.id}/photo`, { method: 'POST', body });
                    await openProfile(selected);
                    await load();
                    setNotice('Private delegate photo saved.');
                  } catch (err) {
                    setError(err.message);
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            </label>
            <OperationsPassControls
              key={selected.id}
              participant={selected}
              onUpdated={() => openProfile(selected)}
            />
            <OperationsParticipantActivity role="admin" participant={selected} timezone={current?.timezone} />
            <h3>Internal notes</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                setBusy(true);
                setError('');
                try {
                  await api(`/ops/admin/participants/${selected.id}/notes`, {
                    method: 'POST',
                    body: JSON.stringify(Object.fromEntries(new FormData(form))),
                  });
                  form.reset();
                  setNotes(await api(`/ops/admin/participants/${selected.id}/notes`));
                } catch (err) {
                  setError(err.message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <textarea name="body" required maxLength={4000} />
              <label>
                Follow-up due (ISO timestamp with timezone, optional)
                <input name="follow_up_at" placeholder="2027-01-06T10:00:00+05:30" />
              </label>
              <button disabled={busy} className="button small">
                Add note
              </button>
            </form>
            <div className="ops-note-list">
              {notes.map((note) => (
                <article key={note.id}>
                  <strong>{note.author_email}</strong>
                  <p>{note.body}</p>
                  <p>
                    {note.status}
                    {note.follow_up_at
                      ? ` · Due ${new Date(note.follow_up_at).toLocaleString('en-IN', { timeZone: current?.timezone || 'Asia/Kolkata' })}`
                      : ''}
                  </p>
                  {note.status === 'open' && (
                    <button
                      className="button small secondary"
                      onClick={async () => {
                        try {
                          await api(`/ops/admin/participants/${selected.id}/notes/${note.id}`, {
                            method: 'PUT',
                            body: JSON.stringify({
                              body: note.body,
                              status: 'completed',
                              follow_up_at: note.follow_up_at,
                            }),
                          });
                          setNotes(await api(`/ops/admin/participants/${selected.id}/notes`));
                        } catch (e) {
                          setError(e.message);
                        }
                      }}
                    >
                      Mark follow-up complete
                    </button>
                  )}
                </article>
              ))}
            </div>
            {error && <p role="alert">{error}</p>}
            <button className="button small secondary" onClick={() => setSelected(null)}>
              Close
            </button>
          </>
        )}
      </dialog>
    </div>
  );
}
function AuditList({ edition, timezone }) {
  const [rows, setRows] = useState([]),
    [error, setError] = useState(''),
    [page, setPage] = useState(1);
  useEffect(() => {
    api(`/ops/admin/audits?event_id=${edition}&page=${page}`)
      .then(setRows)
      .catch((e) => setError(e.message));
  }, [edition, page]);
  return (
    <>
      {error && <p role="alert">{error}</p>}
      <div className="table-wrap ops-table">
        <table>
          <thead>
            <tr>
              <th>Action</th>
              <th>Actor</th>
              <th>Reason</th>
              <th>Entity</th>
              <th>Recorded at</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.action}</td>
                <td>{row.actor}</td>
                <td>{row.reason || '�'}</td>
                <td>
                  {row.entity_type} #{row.entity_id}
                </td>
                <td>
                  {new Date(row.created_at).toLocaleString('en-IN', { timeZone: timezone || 'Asia/Kolkata' })}{' '}
                  {timezone}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="ops-toolbar">
        <button className="button small secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>
          Previous
        </button>
        <span>Page {page}</span>
        <button
          className="button small secondary"
          disabled={rows.length < 100}
          onClick={() => setPage(page + 1)}
        >
          Next
        </button>
      </div>
    </>
  );
}
