import { useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
export default function OperationsManagers({ edition }) {
  const [rows, setRows] = useState([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [selected, setSelected] = useState(null),
    [notice, setNotice] = useState('');
  const dialog = useRef(null);
  const base = `/ops/admin/editions/${edition}`;
  async function reload() {
    setRows(await api(`${base}/managers`));
  }
  useEffect(() => {
    let active = true;
    api(`${base}/managers`)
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
  function edit(row) {
    setError('');
    setSelected(row || {});
    dialog.current.showModal();
  }
  return (
    <section>
      <div className="ops-toolbar">
        <h3>Relationship managers</h3>
        <button className="button small" onClick={() => edit(null)}>
          Add manager
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <div className="table-wrap ops-table">
        <table>
          <thead>
            <tr>
              {['Manager', 'Status', 'Editing', 'Delegates', 'Actions'].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.email}</td>
                <td>{!row.account_active ? 'Activation pending' : row.is_active ? 'Active' : 'Inactive'}</td>
                <td>{row.can_edit_delegates ? 'Allowed' : 'View only'}</td>
                <td>{row.assigned_count}</td>
                <td>
                  <button className="button small secondary" onClick={() => edit(row)}>
                    Edit
                  </button>
                  <button
                    className="button small secondary"
                    onClick={async () => {
                      try {
                        await api(`${base}/account-invitations`, {
                          method: 'POST',
                          body: JSON.stringify({ account_kind: 'staff', account_id: row.id }),
                        });
                        setNotice('Account activation/reset email queued.');
                      } catch (e) {
                        setError(e.message);
                      }
                    }}
                  >
                    Send account link
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>Assign or reassign delegates</h3>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget,
            data = new FormData(form);
          setBusy(true);
          setError('');
          try {
            const participant_ids = String(data.get('participant_ids'))
              .split(/[,\s]+/)
              .filter(Boolean)
              .map(Number);
            await api(`${base}/assignments`, {
              method: 'POST',
              body: JSON.stringify({
                participant_ids,
                manager_user_id: data.get('manager_user_id') ? Number(data.get('manager_user_id')) : null,
                reason: data.get('reason'),
              }),
            });
            form.reset();
            await reload();
            setNotice('Delegate assignments updated.');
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
              Delegate IDs
              <input name="participant_ids" placeholder="IDs shown in Delegate directory" required />
            </label>
            <label>
              Assign to
              <select name="manager_user_id">
                <option value="">Unassign</option>
                {rows
                  .filter((r) => r.is_active && r.account_active)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.email}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Reason
              <input name="reason" required maxLength={1000} />
            </label>
          </div>
          <button className="button small">Save assignments</button>
        </fieldset>
      </form>
      <dialog ref={dialog} className="awards-editor-dialog" aria-label="Relationship manager account">
        {selected && (
          <form
            key={selected.id || 'new'}
            onSubmit={async (e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              setBusy(true);
              setError('');
              try {
                await api(`${base}/managers${selected.id ? `/${selected.id}` : ''}`, {
                  method: selected.id ? 'PUT' : 'POST',
                  body: JSON.stringify({
                    ...Object.fromEntries(data),
                    can_edit_delegates: data.get('can_edit_delegates') === 'on',
                    is_active: data.get('is_active') === 'on',
                  }),
                });
                await reload();
                dialog.current.close();
                setNotice('Manager saved.');
              } catch (err) {
                setError(err.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <h2>{selected.id ? 'Edit manager' : 'Add manager'}</h2>
            <fieldset disabled={busy}>
              <label>
                Full name
                <input name="full_name" defaultValue={selected.profile?.full_name || ''} required />
              </label>
              <label>
                Mobile
                <input name="mobile" defaultValue={selected.profile?.mobile || ''} />
              </label>
              {!selected.id && (
                <>
                  <label>
                    Email
                    <input name="email" type="email" required autoComplete="off" />
                  </label>
                  <p>
                    New accounts receive an individual activation email. Existing accounts keep their
                    password.
                  </p>
                </>
              )}
              <label>
                <input
                  name="can_edit_delegates"
                  type="checkbox"
                  defaultChecked={Boolean(selected.can_edit_delegates)}
                />{' '}
                Allow delegate profile editing
              </label>
              {selected.id && (
                <label>
                  <input name="is_active" type="checkbox" defaultChecked={Boolean(selected.is_active)} />{' '}
                  Active for this edition
                </label>
              )}
              {selected.id && (
                <label>
                  Profile photograph
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="user"
                    onChange={async (e) => {
                      if (!e.target.files?.[0]) return;
                      const body = new FormData();
                      body.set('photo', e.target.files[0]);
                      try {
                        await api(`${base}/staff/${selected.id}/photo`, { method: 'POST', body });
                        setNotice('Private manager photo saved.');
                      } catch (err) {
                        setError(err.message);
                      }
                    }}
                  />
                </label>
              )}
              <button className="button small">Save</button>
              <button type="button" className="button small secondary" onClick={() => dialog.current.close()}>
                Close
              </button>
            </fieldset>
            {error && <p role="alert">{error}</p>}
          </form>
        )}
      </dialog>
    </section>
  );
}
