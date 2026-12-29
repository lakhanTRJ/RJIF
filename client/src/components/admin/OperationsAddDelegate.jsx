import { useRef, useState } from 'react';
import { api } from '../../api.js';
export default function OperationsAddDelegate({ edition, onCreated }) {
  const dialog = useRef(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  return (
    <>
      <button className="button small" onClick={() => dialog.current.showModal()}>
        Add delegate
      </button>
      <dialog ref={dialog} className="awards-editor-dialog" aria-label="Add delegate">
        <h2>Add delegate profile</h2>
        <p>
          For a paid spot registration, record the confirmed payment in Registrations first. This form creates
          a pending profile for review and manual pass approval.
        </p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            try {
              const r = await api(`/ops/admin/editions/${edition}/participants`, {
                method: 'POST',
                body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))),
              });
              e.target.reset();
              dialog.current.close();
              await onCreated(r);
            } catch (err) {
              setError(err.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={busy}>
            <div className="ops-fields">
              {[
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
              ].map((k) => (
                <label key={k}>
                  {k.replaceAll('_', ' ')}
                  <input
                    name={k}
                    required={k === 'full_name'}
                    maxLength={['mobile', 'whatsapp'].includes(k) ? 40 : 255}
                  />
                </label>
              ))}
            </div>
            <button className="button small">Create pending profile</button>
            <button className="button small secondary" type="button" onClick={() => dialog.current.close()}>
              Close
            </button>
          </fieldset>
          {error && <p role="alert">{error}</p>}
        </form>
      </dialog>
    </>
  );
}
