import OperationsParticipantActivity from '../components/OperationsParticipantActivity.jsx';
import OperationsProviderDirectory from '../components/OperationsProviderDirectory.jsx';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import '../components/admin/event-operations.css';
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
export default function RelationshipManagerPortal() {
  const [editions, setEditions] = useState([]),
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
  useEffect(() => {
    let active = true;
    api('/ops/session')
      .then((session) => {
        if (session.role !== 'relationship_manager') throw new Error('Relationship manager access required.');
        return api(`${base}/editions`);
      })
      .then((r) => {
        if (active) {
          setEditions(r);
          setEdition(String(r[0]?.id || ''));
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
    const update = () => {
      if (edition)
        api(`${base}/editions/${edition}/participants?q=${encodeURIComponent(q)}&page=${page}`)
          .then((r) => {
            if (active) setRows(r);
          })
          .catch((e) => {
            if (active) setError(e.message);
          });
    };
    const timer = setTimeout(update, 200),
      poll = setInterval(update, 15000);
    return () => {
      active = false;
      clearTimeout(timer);
      clearInterval(poll);
    };
  }, [edition, page, q]);
  useEffect(() => {
    if (selected && !dialog.current.open) dialog.current.showModal();
    if (!selected && dialog.current.open) dialog.current.close();
  }, [selected]);
  async function open(row) {
    setError('');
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
      setError(e.message);
    }
  }
  return (
    <main className="ops-workspace ops-admin">
      <header className="ops-toolbar">
        <div>
          <p className="eyebrow">India Forum · Relationship manager</p>
          <h1>My delegates</h1>
        </div>
        <button
          className="button small secondary"
          onClick={async () => {
            try {
              await api('/admin/logout', { method: 'POST' });
              navigate('/admin/login');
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
          {error} <a href="/admin/login">Staff / relationship manager login</a>
        </p>
      )}
      <nav className="ops-toolbar" aria-label="Relationship manager sections">
        <button className="button small secondary" onClick={() => setSection('delegates')}>
          My delegates
        </button>
        <button className="button small secondary" onClick={() => setSection('providers')}>
          Approved service providers
        </button>
        <a className="button small secondary" href="/activate-account/">
          Password reset
        </a>
      </nav>
      {section === 'providers' && edition && <OperationsProviderDirectory key={edition} edition={edition} />}
      {section === 'delegates' && (
        <section className="admin-card">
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
          </div>
          <div className="table-wrap ops-table">
            <table>
              <thead>
                <tr>
                  <th>Delegate</th>
                  <th>Company</th>
                  <th>Contact</th>
                  <th>Attendance / engagement</th>
                  <th>Profile</th>
                </tr>
              </thead>
              <tbody>
                {rows.items.map((row) => (
                  <tr key={row.id}>
                    <td>{row.full_name}</td>
                    <td>{row.company}</td>
                    <td>
                      {row.mobile}
                      <br />
                      {row.email}
                    </td>
                    <td>
                      {row.is_inside === 1 ? 'Inside' : row.is_inside === 0 ? 'Outside' : 'Not recorded'}
                      <br />
                      {row.providers_visited} providers · {row.active_meetings} active meetings
                    </td>
                    <td>
                      <button className="button small secondary" onClick={() => open(row)}>
                        View details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.items.length && <p>No assigned delegates in this view.</p>}
          </div>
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
        className="awards-editor-dialog"
        aria-label="Assigned delegate profile"
        onClose={() => setSelected(null)}
      >
        {selected && (
          <>
            <h2>{selected.full_name}</h2>
            {selected.photo_asset_id && (
              <img
                className="ops-profile-photo"
                src={`/api${base}/participants/${selected.id}/photo?v=${selected.photo_asset_id}`}
                alt={selected.full_name}
              />
            )}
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
                } catch (err) {
                  setError(err.message);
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
                      await api(`${base}/participants/${selected.id}/photo`, { method: 'POST', body: data });
                      await open(selected);
                    } catch (err) {
                      setError(err.message);
                    } finally {
                      setBusy(false);
                      e.target.value = '';
                    }
                  }}
                />
              </label>
            )}
            <OperationsParticipantActivity
              role="rm"
              participant={selected}
              timezone={editions.find((e) => String(e.id) === edition)?.timezone}
            />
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
                } catch (err) {
                  setError(err.message);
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
                Follow-up due (ISO with timezone, optional)
                <input name="follow_up_at" placeholder="2027-01-06T10:00:00+05:30" />
              </label>
              <button className="button small" disabled={busy}>
                Add note
              </button>
            </form>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <button className="button small secondary" onClick={() => setSelected(null)}>
              Close
            </button>
          </>
        )}
      </dialog>
    </main>
  );
}
