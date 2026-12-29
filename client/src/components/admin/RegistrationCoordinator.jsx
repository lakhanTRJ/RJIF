import { useRef, useState } from 'react';
import { api } from '../../api.js';
export default function RegistrationCoordinator({ row, people, ready, onCreated, onAssigned }) {
  const dialog = useRef(null);
  const [busy, setBusy] = useState(false),
    [name, setName] = useState(''),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  async function choose(value) {
    if (value === '__create__') {
      setError('');
      setName('');
      dialog.current.showModal();
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await api(`/admin/registrations/${row.id}/coordinator`, {
        method: 'PUT',
        body: JSON.stringify({ coordinator_id: value ? Number(value) : null }),
      });
      onAssigned(result);
      setNotice('Saved');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="registration-coordinator-cell">
      <select
        aria-label={`Coordinated by for ${row.company || row.customer_name}`}
        value={row.coordinator_id || ''}
        disabled={busy || !ready}
        onChange={(e) => choose(e.target.value)}
      >
        <option value="">Not assigned</option>
        {people.map((person) => (
          <option key={person.id} value={person.id}>
            {person.name}
          </option>
        ))}
        <option value="__create__">+ Create person...</option>
      </select>
      {busy && <small role="status">Saving...</small>}
      {notice && <small role="status">{notice}</small>}
      {error && <small role="alert">{error}</small>}
      <dialog
        ref={dialog}
        className="awards-editor-dialog"
        aria-label={`Create coordinator for registration ${row.id}`}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <h2>Create coordinator</h2>
        <p>
          The person will be selected for this registration and available in the dropdown for other
          registrations.
        </p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            setNotice('');
            try {
              const result = await api('/admin/registration-coordinators', {
                method: 'POST',
                body: JSON.stringify({ name, order_id: row.id }),
              });
              onCreated(result.person);
              onAssigned(result);
              dialog.current.close();
              setName('');
              setNotice('Saved');
            } catch (err) {
              setError(err.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={busy}>
            <label>
              Person name
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={160}
                autoComplete="off"
              />
            </label>
            <button type="submit" className="button small">
              Create and assign
            </button>
          </fieldset>
        </form>
        {error && <p role="alert">{error}</p>}
        <button
          type="button"
          className="button small secondary"
          disabled={busy}
          onClick={() => {
            dialog.current.close();
            setError('');
          }}
        >
          Cancel
        </button>
      </dialog>
    </div>
  );
}
