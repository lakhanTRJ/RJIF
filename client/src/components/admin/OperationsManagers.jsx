import { useEffect, useRef, useState } from 'react';
import OperationsDelegateAssignments from './OperationsDelegateAssignments.jsx';
import { api } from '../../api.js';
export default function OperationsManagers({ edition }) {
  const [rows, setRows] = useState([]),
    [assigning, setAssigning] = useState(null),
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
        <button className="button small secondary" onClick={() => setAssigning({ managerId: '' })}>
          Assign delegates
        </button>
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
                <td>
                  {row.profile?.full_name || row.email}
                  <br />
                  <small>{row.email}</small>
                </td>
                <td>{!row.account_active ? 'Activation pending' : row.is_active ? 'Active' : 'Inactive'}</td>
                <td>{row.can_edit_delegates ? 'Allowed' : 'View only'}</td>
                <td>{row.assigned_count}</td>
                <td>
                  <button className="button small secondary" onClick={() => edit(row)}>
                    Edit
                  </button>
                  <button
                    className="button small secondary"
                    onClick={() => setAssigning({ managerId: String(row.id) })}
                  >
                    Assign delegates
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
      {assigning && (
        <OperationsDelegateAssignments
          edition={edition}
          managers={rows}
          initialManagerId={assigning.managerId}
          onClose={() => setAssigning(null)}
          onSaved={reload}
        />
      )}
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
