import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

const when = (value) => new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
export default function ProviderMeetings({ result, onSaved }) {
  const [meetings, setMeetings] = useState([]),
    [selected, setSelected] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [syncError, setSyncError] = useState(''),
    [message, setMessage] = useState('');
  const dialog = useRef(null);
  const ending = useRef(new Map());
  async function refresh() {
    setMeetings(await api('/provider/meetings'));
  }
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const rows = await api('/provider/meetings');
        if (active) {
          setMeetings(rows);
          setSyncError('');
        }
      } catch (e) {
        if (active) setSyncError(e.message);
      }
    }
    load();
    const timer = setInterval(load, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    if (!result?.meeting) return;
    setMeetings((rows) => [result.meeting, ...rows.filter((row) => row.id !== result.meeting.id)]);
    setMessage('');
    if (result.meeting.ended_at && !result.meeting.feedback_at) setSelected(result.meeting);
  }, [result]);
  useEffect(() => {
    if (selected && !dialog.current.open) dialog.current.showModal();
    if (!selected && dialog.current.open) dialog.current.close();
  }, [selected]);
  async function end(meeting) {
    setBusy(true);
    setError('');
    setMessage('');
    if (!ending.current.has(meeting.id)) ending.current.set(meeting.id, crypto.randomUUID());
    try {
      const response = await api(`/provider/meetings/${meeting.id}/end`, {
        method: 'POST',
        body: JSON.stringify({ request_id: ending.current.get(meeting.id) }),
      });
      setSelected(response.meeting);
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const active = meetings.filter((row) => !row.ended_at),
    pending = meetings.filter((row) => row.ended_at && !row.feedback_at);
  return (
    <section className="provider-meetings">
      <h2>Active meetings ({active.length}/2)</h2>
      <a className="provider-download" href="/api/provider/meetings.xlsx">
        Download meeting Excel
      </a>
      <p>
        Shared across your company’s devices at this booth. Scan a pass to start; scan that same pass again or
        click End meeting to finish.
      </p>
      {syncError && (
        <p role="alert" className="provider-error">
          Meeting sync: {syncError}
        </p>
      )}
      {error && (
        <p role="alert" className="provider-error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {!active.length && <p>No meetings in progress.</p>}
      <div className="provider-leads">
        {active.map((meeting) => (
          <article key={meeting.id}>
            <h3>{meeting.full_name}</h3>
            <p>{meeting.company}</p>
            <p>Started: {when(meeting.started_at)} IST</p>
            <button disabled={busy} onClick={() => end(meeting)}>
              End meeting
            </button>
          </article>
        ))}
      </div>
      {pending.length > 0 && (
        <>
          <h3>Feedback pending ({pending.length})</h3>
          {pending.map((meeting) => (
            <p key={meeting.id}>
              {meeting.full_name} · {when(meeting.ended_at)} IST{' '}
              <button type="button" disabled={busy} onClick={() => setSelected(meeting)}>
                Add feedback
              </button>
            </p>
          ))}
        </>
      )}
      <details>
        <summary>Meeting history ({meetings.filter((row) => row.ended_at).length})</summary>
        {meetings
          .filter((row) => row.ended_at)
          .map((meeting) => (
            <article key={meeting.id}>
              <h3>
                {meeting.full_name} — {meeting.company}
              </h3>
              <p>
                {when(meeting.started_at)} – {when(meeting.ended_at)} IST ·{' '}
                {Math.floor(Number(meeting.duration_seconds) / 60)} min{' '}
                {Number(meeting.duration_seconds) % 60} sec
              </p>
              <p style={{ whiteSpace: 'pre-wrap' }}>{meeting.feedback || 'Feedback pending'}</p>
              <button type="button" onClick={() => setSelected(meeting)}>
                {meeting.feedback_at ? 'Edit feedback' : 'Add feedback'}
              </button>
            </article>
          ))}
      </details>
      <dialog
        ref={dialog}
        className="provider-feedback-dialog"
        aria-label="Meeting feedback"
        onCancel={(event) => {
          if (busy) event.preventDefault();
          else setSelected(null);
        }}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <form
            key={selected.id}
            onSubmit={async (event) => {
              event.preventDefault();
              const feedback = new FormData(event.currentTarget).get('feedback');
              setBusy(true);
              setError('');
              try {
                await api(`/provider/meetings/${selected.id}/feedback`, {
                  method: 'PUT',
                  body: JSON.stringify({ feedback }),
                });
                setSelected(null);
                setMessage('Meeting feedback saved and available to the organiser.');
                await Promise.all([refresh(), onSaved()]);
              } catch (e) {
                setError(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <h2>Meeting feedback</h2>
            <p>
              {selected.full_name} · {selected.company}
            </p>
            <label>
              Retailer feedback
              <textarea
                name="feedback"
                required
                maxLength={2000}
                defaultValue={selected.feedback || ''}
                placeholder="Requirements, interest in your products, and follow-up needed"
              />
            </label>
            <p>Visible to your company and the organiser.</p>
            {error && (
              <p role="alert" className="provider-error">
                {error}
              </p>
            )}
            <button disabled={busy}>{busy ? 'Saving…' : 'Save feedback'}</button>
            <button type="button" disabled={busy} onClick={() => setSelected(null)}>
              Complete later
            </button>
          </form>
        )}
      </dialog>
    </section>
  );
}
