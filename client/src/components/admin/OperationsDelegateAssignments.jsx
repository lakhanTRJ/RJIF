import { useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
export default function OperationsDelegateAssignments({
  edition,
  managers,
  initialManagerId,
  onClose,
  onSaved,
}) {
  const dialog = useRef(null),
    [q, setQ] = useState(''),
    [search, setSearch] = useState(''),
    [manager, setManager] = useState('unassigned'),
    [type, setType] = useState('all'),
    [page, setPage] = useState(1),
    [revision, setRevision] = useState(0),
    [result, setResult] = useState({ items: [], total: 0 }),
    [selected, setSelected] = useState({}),
    [target, setTarget] = useState(initialManagerId || ''),
    [reason, setReason] = useState('Delegate allocation'),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const base = `/ops/admin/editions/${edition}`;
  const query = new URLSearchParams({ q: search, manager, type, page: String(page) }).toString();
  const ids = Object.keys(selected);
  useEffect(() => {
    dialog.current.showModal();
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(q.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [q]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api(`${base}/assignment-candidates?${query}`)
      .then((data) => {
        if (active) setResult(data);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [base, query, revision]);
  function choose(rows) {
    setSelected((previous) => {
      const next = { ...previous };
      for (const row of rows) next[row.id] = row.manager_user_id || null;
      return next;
    });
  }
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await api(`${base}/assignments`, {
        method: 'POST',
        body: JSON.stringify({
          participant_ids: ids.map(Number),
          manager_user_id: target === 'unassign' ? null : Number(target),
          reason,
          expected_assignments: ids.map((id) => ({
            participant_id: Number(id),
            manager_user_id: selected[id],
          })),
        }),
      });
      setSelected({});
      setRevision((r) => r + 1);
      setNotice(`${response.changed} delegate assignments updated.`);
      try {
        await onSaved();
      } catch {
        setNotice('Assignments saved. Close and reopen this section to refresh manager totals.');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const label = (r) => r.profile?.full_name || r.email;
  return (
    <dialog
      ref={dialog}
      className="awards-editor-dialog ops-import-dialog"
      aria-label="Assign delegates"
      onCancel={(e) => {
        if (busy) e.preventDefault();
        else onClose();
      }}
    >
      <div className="ops-toolbar">
        <h2>Assign delegates</h2>
        <button type="button" className="button small secondary" disabled={busy} onClick={onClose}>
          Close
        </button>
      </div>
      <p>
        Find delegates by name, company, email or mobile. Select several delegates and assign them together.
      </p>
      <fieldset disabled={busy}>
        <div className="ops-fields">
          <label>
            Search delegates
            <input
              value={q}
              maxLength={120}
              placeholder="Name, company, email or mobile"
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <label>
            Current relationship manager
            <select
              value={manager}
              onChange={(e) => {
                setManager(e.target.value);
                setPage(1);
              }}
            >
              <option value="unassigned">Unassigned delegates</option>
              <option value="all">All delegates</option>
              {managers.map((r) => (
                <option key={r.id} value={r.id}>
                  {label(r)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Registration type
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All types</option>
              {['paid', 'complimentary', 'manual'].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="ops-toolbar">
          <span>
            {result.total} matching delegates; {ids.length} selected
          </span>
          <button
            type="button"
            className="button small secondary"
            disabled={
              loading ||
              !result.items.length ||
              ids.length + result.items.filter((r) => !Object.hasOwn(selected, r.id)).length > 500
            }
            onClick={() => choose(result.items)}
          >
            Select this page
          </button>
          <button
            type="button"
            className="button small secondary"
            disabled={loading || !result.total || result.total > 500}
            onClick={async () => {
              setBusy(true);
              try {
                const data = await api(`${base}/assignment-candidates?${query}&selection=all`);
                setSelected(Object.fromEntries(data.items.map((r) => [r.id, r.manager_user_id || null])));
              } catch (e) {
                setError(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Select all matching
          </button>
          <button type="button" className="button small secondary" onClick={() => setSelected({})}>
            Clear selection
          </button>
          <button
            type="button"
            className="button small secondary"
            onClick={() => {
              setSelected({});
              setRevision((r) => r + 1);
            }}
          >
            Refresh and clear selection
          </button>
        </div>
        <p>
          <small>Selections stay selected when searching or changing pages. Maximum 500 per batch.</small>
        </p>
        <div
          className="table-wrap ops-import-results"
          style={{ maxHeight: '42vh', overflow: 'auto' }}
          aria-busy={loading}
        >
          <table>
            <thead>
              <tr>
                <th>Select</th>
                <th>Delegate</th>
                <th>Company</th>
                <th>Registration</th>
                <th>Current RM</th>
              </tr>
            </thead>
            <tbody>
              {!loading &&
                result.items.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${row.full_name}`}
                        checked={Object.hasOwn(selected, row.id)}
                        disabled={!Object.hasOwn(selected, row.id) && ids.length >= 500}
                        onChange={(e) => {
                          if (e.target.checked) choose([row]);
                          else
                            setSelected((previous) => {
                              const next = { ...previous };
                              delete next[row.id];
                              return next;
                            });
                        }}
                      />
                    </td>
                    <td>
                      {row.full_name}
                      <br />
                      <small>
                        {row.email}
                        <br />
                        {row.mobile}
                      </small>
                    </td>
                    <td>
                      {row.company}
                      <br />
                      <small>{row.city}</small>
                    </td>
                    <td>
                      {row.registration_type}
                      <br />
                      <small>{row.approval_status}</small>
                    </td>
                    <td>{row.manager_name || row.manager_email || 'Unassigned'}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          {loading ? (
            <p role="status">Loading delegates...</p>
          ) : (
            !result.items.length && <p>No delegates match these filters.</p>
          )}
        </div>
        <div className="ops-toolbar">
          <button
            type="button"
            className="button small secondary"
            disabled={loading || page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </button>
          <span>
            Page {page} of {Math.max(1, Math.ceil(result.total / 30))}
          </span>
          <button
            type="button"
            className="button small secondary"
            disabled={loading || page * 30 >= result.total}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
        <form onSubmit={save}>
          <div className="ops-fields">
            <label>
              Assign selected delegates to
              <select value={target} required onChange={(e) => setTarget(e.target.value)}>
                <option value="">Choose a relationship manager</option>
                {managers
                  .filter((r) => r.is_active && r.account_active)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {label(r)}
                    </option>
                  ))}
                <option value="unassign">Remove RM assignment</option>
              </select>
            </label>
            <label>
              Reason
              <input value={reason} required maxLength={1000} onChange={(e) => setReason(e.target.value)} />
            </label>
          </div>
          <button className="button small" disabled={!ids.length || !target}>
            {busy ? 'Saving...' : `Save assignments (${ids.length})`}
          </button>
        </form>
      </fieldset>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
    </dialog>
  );
}
