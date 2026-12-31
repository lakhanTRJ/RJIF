import PassLabelEditor from './PassLabelEditor.jsx';
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
export default function OperationsPassControls({ participant, onUpdated }) {
  const [passes, setPasses] = useState([]),
    [error, setError] = useState(''),
    [link, setLink] = useState(''),
    [busy, setBusy] = useState(false);
  const base = `/ops/admin/participants/${participant.id}`;
  useEffect(() => {
    let active = true;
    api(`${base}/passes`)
      .then((r) => {
        if (active) setPasses(r);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [base]);
  return (
    <section>
      <h3>Registration approval &amp; QR pass</h3>
      <PassLabelEditor key={participant.id} endpoint={`${base}/pass-label`} />
      <p>
        Profile status: {participant.approval_status}. Existing payment confirmation is checked separately.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await api(`${base}/approval`, {
              method: 'POST',
              body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))),
            });
            await onUpdated();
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
              Approval
              <select name="approval_status" defaultValue={participant.approval_status}>
                {['pending', 'approved', 'revoked'].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              Review reason
              <input name="reason" required maxLength={1000} />
            </label>
          </div>
          <button className="button small secondary">Save approval</button>
        </fieldset>
      </form>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            const d = new FormData(e.currentTarget),
              r = await api(`${base}/pass`, {
                method: 'POST',
                body: JSON.stringify({ reissue: d.get('reissue') === 'on', reason: d.get('reason') }),
              });
            setLink(r.url);
            setPasses(await api(`${base}/passes`));
          } catch (err) {
            setError(err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy}>
          <label>
            <input type="checkbox" name="reissue" /> Reissue and revoke previous credentials
          </label>
          <label>
            Reason (required for reissue)
            <input name="reason" maxLength={1000} />
          </label>
          <button className="button small">Issue / retrieve pass</button>
        </fieldset>
      </form>
      {link && (
        <p>
          <a href={link} target="_blank" rel="noreferrer">
            View secure individual pass
          </a>{' '}
          <button
            className="button small secondary"
            onClick={() =>
              navigator.clipboard
                .writeText(link)
                .catch(() => setError('Copy this pass link from the opened page.'))
            }
          >
            Copy link
          </button>
        </p>
      )}
      <div className="ops-toolbar">
        {['email', 'whatsapp'].map((channel) => (
          <button
            key={channel}
            className="button small secondary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError('');
              try {
                await api(`${base}/notify-pass`, { method: 'POST', body: JSON.stringify({ channel }) });
                setError(`Pass ${channel} delivery queued. Check notification history for the result.`);
              } catch (e) {
                setError(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Send pass by {channel}
          </button>
        ))}
      </div>
      <div className="ops-table">
        <table>
          <thead>
            <tr>
              <th>Pass ID</th>
              <th>Status</th>
              <th>Revoke</th>
            </tr>
          </thead>
          <tbody>
            {passes.map((p) => (
              <tr key={p.id}>
                <td>{p.pass_number}</td>
                <td>{p.status}</td>
                <td>
                  {p.status === 'active' && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const reason = new FormData(e.currentTarget).get('reason');
                        setBusy(true);
                        try {
                          await api(`/ops/admin/passes/${p.id}/revoke`, {
                            method: 'POST',
                            body: JSON.stringify({ reason }),
                          });
                          setPasses(await api(`${base}/passes`));
                          setLink('');
                        } catch (err) {
                          setError(err.message);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <input name="reason" placeholder="Revocation reason" required maxLength={1000} />
                      <button className="button small secondary" disabled={busy}>
                        Revoke pass
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
