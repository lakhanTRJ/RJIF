import { useEffect, useState } from 'react';
import { api } from '../api.js';
export default function OperationsParticipantActivity({ role, participant, timezone = 'Asia/Kolkata' }) {
  const [activity, setActivity] = useState(null),
    [error, setError] = useState(''),
    [link, setLink] = useState(''),
    [busy, setBusy] = useState(false);
  const base = `/ops/${role}/participants/${participant.id}`;
  useEffect(() => {
    let active = true;
    api(`${base}/activity`)
      .then((r) => {
        if (active) setActivity(r);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [base]);
  const time = (value) =>
    new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone }).format(
      new Date(value),
    );
  return (
    <section>
      <h3>Event activity</h3>
      {error && <p role="alert">{error}</p>}
      {activity && (
        <>
          <p>
            {activity.providers_visited} service providers visited · {activity.meetings.length} visit records
          </p>
          <div className="table-wrap ops-table">
            <table>
              <thead>
                <tr>
                  <th>Provider</th>
                  <th>Booth</th>
                  <th>Status</th>
                  <th>Captured</th>
                  <th>Provider notes</th>
                  {role === 'admin' && <th>Optional retailer feedback</th>}
                </tr>
              </thead>
              <tbody>
                {activity.meetings.map((m) => (
                  <tr key={m.id}>
                    <td data-label="Provider">{m.provider}</td>
                    <td data-label="Booth">{m.booth_code}</td>
                    <td data-label="Status">
                      {m.status === 'completed'
                        ? 'Captured'
                        : m.status === 'in_progress'
                          ? 'Earlier open record'
                          : 'Cancelled'}
                    </td>
                    <td data-label="Captured">{time(m.started_at)}</td>
                    <td data-label="Provider notes" style={{ whiteSpace: 'pre-wrap' }}>
                      {m.notes || 'No notes yet'}
                    </td>
                    {role === 'admin' && (
                      <td>
                        {m.status === 'completed' && (
                          <button
                            className="button small secondary"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setError('');
                              try {
                                const r = await api(`${base}/meetings/${m.id}/feedback-link`, {
                                  method: 'POST',
                                });
                                setLink(r.url);
                              } catch (e) {
                                setError(e.message);
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            Create feedback link
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {link && (
            <p>
              <a href={link} target="_blank" rel="noreferrer">
                Open individual feedback link
              </a>{' '}
              <button
                className="button small secondary"
                onClick={() =>
                  navigator.clipboard
                    .writeText(link)
                    .catch(() => setError('Open the link and copy its address.'))
                }
              >
                Copy link
              </button>
            </p>
          )}
          {role === 'admin' && (
            <details>
              <summary>Optional: record feedback provided by the retailer</summary>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  try {
                    const d = new FormData(e.currentTarget);
                    await api(`${base}/meetings/${d.get('meeting_id')}/delegate-feedback`, {
                      method: 'POST',
                      body: JSON.stringify({ rating: Number(d.get('rating')), comments: d.get('comments') }),
                    });
                    e.target.reset();
                    setLink('');
                    setError('Retailer feedback recorded.');
                  } catch (err) {
                    setError(err.message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <label>
                  Completed meeting
                  <select name="meeting_id" required>
                    <option value="">Select meeting</option>
                    {activity.meetings
                      .filter((m) => m.status === 'completed')
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.provider} · {time(m.started_at)}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Retailer rating
                  <select name="rating" required>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Retailer comments
                  <textarea name="comments" maxLength={4000} />
                </label>
                <button className="button small" disabled={busy}>
                  Record feedback
                </button>
              </form>
            </details>
          )}
          <details>
            <summary>Attendance history</summary>
            <div className="ops-notes">
              {activity.attendance.map((a, i) => (
                <p key={i}>
                  {time(a.occurred_at)} · {a.direction} · {a.source}
                </p>
              ))}
            </div>
          </details>
        </>
      )}
    </section>
  );
}
