import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
export default function DelegateEmail({ edition, initiallyOpen = false }) {
  const [open, setOpen] = useState(initiallyOpen),
    [preview, setPreview] = useState(null),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(false);
  const dialog = useRef(null),
    base = `/ops/admin/editions/${edition}`;
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setPreview(await api(`${base}/delegate-email`));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [base]);
  useEffect(() => {
    if (open) {
      if (!dialog.current.open) dialog.current.showModal();
      load();
    } else dialog.current.close();
  }, [open, load]);
  return (
    <>
      <button
        className="button small secondary"
        onClick={() => {
          setOpen(true);
          setNotice('');
        }}
      >
        Email delegates
      </button>
      <dialog
        ref={dialog}
        className="awards-editor-dialog ops-import-dialog"
        aria-label="Email delegates"
        onCancel={(e) => {
          if (busy) e.preventDefault();
          else setOpen(false);
        }}
        onClose={() => setOpen(false)}
      >
        <div className="ops-toolbar">
          <h2>Email delegates</h2>
          <button className="button small secondary" disabled={busy} onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
        <p>
          Send the approved QR-sharing email to registered delegates with valid passes in this edition. Paid,
          approved complimentary and eligible manual registrations are included. One email per address;
          earlier sends are not duplicated.
        </p>
        {loading && <p role="status">Loading audience and email preview...</p>}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        {preview && !loading && (
          <>
            <h3>{preview.event_name}</h3>
            <div className="ops-stats">
              {[
                ['Eligible delegates', preview.eligible_delegates],
                ['Unique email addresses', preview.unique_emails],
                ['Remaining to email', preview.remaining],
                ['Already queued', preview.already_queued],
              ].map(([label, value]) => (
                <article key={label}>
                  <strong>{value}</strong>
                  <span>{label}</span>
                </article>
              ))}
            </div>
            <p>
              {preview.missing_email} delegate(s) have no valid email address. Shared email addresses receive
              one message listing the delegate names.
            </p>
            {!preview.email_ready && <p role="alert">Email delivery must be configured before sending.</p>}
            <details open>
              <summary>Approved email preview</summary>
              <h4>{preview.preview.subject}</h4>
              <pre
                style={{
                  whiteSpace: 'pre-wrap',
                  font: 'inherit',
                  lineHeight: 1.65,
                  maxHeight: '40vh',
                  overflow: 'auto',
                  padding: 16,
                  background: '#f7f4f1',
                  borderRadius: 12,
                }}
              >
                {preview.preview.text}
              </pre>
            </details>
            <details>
              <summary>Recipients to email (first 50 of {preview.remaining})</summary>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Delegate</th>
                      <th>Email</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.sample.map((r) => (
                      <tr key={r.email}>
                        <td>{r.name}</td>
                        <td>{r.email}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
            <div className="ops-toolbar">
              <button
                className="button"
                disabled={busy || !preview.email_ready || !preview.remaining}
                onClick={async () => {
                  setBusy(true);
                  setError('');
                  try {
                    const result = await api(`${base}/delegate-email`, {
                      method: 'POST',
                      body: JSON.stringify({ digest: preview.digest }),
                    });
                    setNotice(
                      `${result.queued} individual emails queued. Delivery runs in the background; check the status below.`,
                    );
                    await load();
                  } catch (e) {
                    setError(e.message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? 'Queuing emails...' : `Send to ${preview.remaining} email addresses`}
              </button>
              <button className="button secondary" disabled={busy} onClick={load}>
                Refresh audience & status
              </button>
            </div>
            <h3>Delivery status</h3>
            <p>
              {Object.entries(preview.delivery_counts)
                .map(([status, count]) => `${status}: ${count}`)
                .join(' / ') || 'No emails queued yet.'}
            </p>
            <div className="table-wrap ops-table">
              <table>
                <thead>
                  <tr>
                    <th>Recipient</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.history.map((r) => (
                    <tr key={r.job_id}>
                      <td>{r.recipient}</td>
                      <td>
                        {r.status}
                        {r.last_error_code && <small> / {r.last_error_code}</small>}
                      </td>
                      <td>
                        {r.status === 'failed' && (
                          <button
                            className="button small secondary"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await api(`${base}/notifications/${r.job_id}/retry`, { method: 'POST' });
                                await load();
                              } catch (e) {
                                setError(e.message);
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            Retry delivery
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              <small>
                Queue status is not an inbox or read receipt. Expired provider links must be reissued;
                delegate delivery failures can be retried without creating another campaign.
              </small>
            </p>
          </>
        )}
      </dialog>
    </>
  );
}
