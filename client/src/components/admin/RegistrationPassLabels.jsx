import { useState } from 'react';
import { api } from '../../api.js';
import PassLabelEditor from './PassLabelEditor.jsx';
export default function RegistrationPassLabels({ orderId, onSaved }) {
  const [open, setOpen] = useState(false),
    [items, setItems] = useState([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return (
    <section>
      <button
        type="button"
        className="button small secondary"
        disabled={busy}
        onClick={async () => {
          setOpen(!open);
          if (!open) {
            setBusy(true);
            setError('');
            try {
              const result = await api(`/admin/registrations/${orderId}/pass-labels`);
              setItems(result.items);
            } catch (err) {
              setItems([]);
              setError(err.message);
            } finally {
              setBusy(false);
            }
          }
        }}
      >
        {open ? 'Close pass labels' : 'Edit pass labels'}
      </button>
      {open && (
        <div>
          <h3>Printed labels for attendees</h3>
          {items.map((item) => (
            <PassLabelEditor
              key={`${item.id}-${item.label}`}
              initial={item}
              endpoint={`/admin/registrations/${orderId}/attendees/${item.id}/pass-label`}
              onSaved={onSaved}
            />
          ))}
          {!busy && !items.length && !error && <p>No attendees have been added yet.</p>}
        </div>
      )}
      {busy && <p role="status">Loading attendees...</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
