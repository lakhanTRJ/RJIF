import { useState } from 'react';
import { api } from '../../api.js';
export default function RegistrationDelegateNames({ orderId, onSaved }) {
  const [open, setOpen] = useState(false),
    [rows, setRows] = useState([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [reason, setReason] = useState('Correct delegate name spelling');
  async function load() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const data = await api(`/admin/registrations/${orderId}/delegate-names`);
      setRows(data.attendees.map((row) => ({ ...row, original_name: row.full_name })));
    } catch (err) {
      setRows([]);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const changes = rows.filter((row) => row.full_name.trim() !== row.original_name);
  return (
    <section>
      <button
        type="button"
        className="button small secondary"
        disabled={busy}
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          if (!open) load();
        }}
      >
        {open ? 'Close name editor' : 'Edit delegate names'}
      </button>
      {open && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            setNotice('');
            try {
              const result = await api(`/admin/registrations/${orderId}/delegate-names`, {
                method: 'PUT',
                body: JSON.stringify({
                  reason,
                  attendees: changes.map(({ id, full_name, original_name }) => ({
                    id,
                    full_name,
                    original_name,
                  })),
                }),
              });
              setRows(
                rows.map((row) => ({
                  ...row,
                  full_name: row.full_name.trim(),
                  original_name: row.full_name.trim(),
                })),
              );
              setNotice(
                `${result.updated} delegate name(s) corrected. Download the pass again to get the updated name.`,
              );
              onSaved?.();
            } catch (err) {
              setError(err.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <h3>Correct delegate names</h3>
          <p>
            Correct the individual attendee name printed on their pass. The registration contact / billing
            name is separate. Existing QR codes stay the same.
          </p>
          <fieldset disabled={busy} className="ops-import-controls">
            {rows.map((row, index) => (
              <label key={row.id}>
                Delegate {index + 1} - {row.email}
                <input
                  value={row.full_name}
                  required
                  maxLength={255}
                  onChange={(e) =>
                    setRows(rows.map((a) => (a.id === row.id ? { ...a, full_name: e.target.value } : a)))
                  }
                />
              </label>
            ))}
            {!busy && !rows.length && <p>No attendees have been added to this registration.</p>}
            {!!rows.length && (
              <>
                <label>
                  Reason for correction
                  <input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    required
                    maxLength={500}
                  />
                </label>
                <div className="ops-toolbar">
                  <button type="submit" className="button small" disabled={!changes.length}>
                    Save corrected names
                  </button>
                  <button type="button" className="button small secondary" onClick={load}>
                    Reload names
                  </button>
                </div>
              </>
            )}
          </fieldset>
        </form>
      )}
      {busy && <p role="status">Please wait...</p>}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  );
}
