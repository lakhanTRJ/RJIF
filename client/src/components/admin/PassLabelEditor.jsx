import { useState } from 'react';
import { api } from '../../api.js';
const labels = ['Delegate', 'Speaker', 'Exhibitor', 'Partner'];
export default function PassLabelEditor({ endpoint, initial, onSaved }) {
  const [data, setData] = useState(initial || null),
    [open, setOpen] = useState(Boolean(initial)),
    [label, setLabel] = useState(initial?.label || ''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  async function load() {
    setBusy(true);
    setError('');
    try {
      const row = await api(endpoint);
      setData(row);
      setLabel(row.label);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      {!initial && (
        <button
          type="button"
          className="button small secondary"
          disabled={busy}
          onClick={() => {
            setOpen(!open);
            if (!open) load();
          }}
        >
          {open ? 'Close pass label' : 'Edit pass label'}
        </button>
      )}
      {open && data && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            setNotice('');
            try {
              const result = await api(endpoint, {
                method: 'PUT',
                body: JSON.stringify({ label, original_label: data.label }),
              });
              setData({ ...data, label: result.label });
              setLabel(result.label);
              setNotice('Pass label saved. Download the PDF again to see the new label.');
              onSaved?.();
            } catch (err) {
              setError(err.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={busy}>
            <legend>{data.full_name || 'Printed pass label'}</legend>
            <label>
              Pass label
              <select
                value={labels.includes(label) ? label : '__custom__'}
                onChange={(e) => {
                  setLabel(e.target.value === '__custom__' ? '' : e.target.value);
                  setNotice('');
                }}
              >
                {labels.map((value) => (
                  <option key={value}>{value}</option>
                ))}
                <option value="__custom__">Other / custom label</option>
              </select>
            </label>
            {!labels.includes(label) && (
              <label>
                Custom label
                <input
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  required
                  maxLength={40}
                  placeholder="For example: VIP, Media, Organiser"
                />
              </label>
            )}
            <p>
              This changes the text printed on the pass. QR code, payment and access permissions stay the
              same.
            </p>
            <button className="button small" type="submit" disabled={!label.trim() || label === data.label}>
              Save pass label
            </button>
          </fieldset>
        </form>
      )}
      {busy && <p role="status">Please wait...</p>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
