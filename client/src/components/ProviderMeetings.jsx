import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

const when = (value) => new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
export default function ProviderMeetings({ result, onSaved, section, leadCount, onNavigate }) {
  const [meetings, setMeetings] = useState([]),
    [selected, setSelected] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [syncError, setSyncError] = useState(''),
    [message, setMessage] = useState(''),
    [search, setSearch] = useState(''),
    [filter, setFilter] = useState('all'),
    [page, setPage] = useState(1),
    [activePage, setActivePage] = useState(1);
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
    setMessage(result.meeting.ended_at ? 'Meeting ended.' : 'Meeting started.');
    if (result.meeting.ended_at && !result.meeting.feedback_at) setSelected(result.meeting);
  }, [result]);
  useEffect(() => {
    setMessage('');
    setError('');
  }, [section]);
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
      setMessage('Meeting ended.');
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const active = meetings.filter((row) => !row.ended_at);
  const completed = meetings.filter((row) => row.ended_at);
  const pending = completed.filter((row) => !row.feedback_at);
  const rated = completed.filter((row) => row.rating != null);
  const average = rated.length
    ? (rated.reduce((sum, row) => sum + Number(row.rating), 0) / rated.length).toFixed(1)
    : '—';
  const filtered = completed.filter(
    (row) =>
      `${row.full_name} ${row.company}`.toLowerCase().includes(search.toLowerCase()) &&
      (filter === 'all' || (filter === 'pending' ? !row.feedback_at : row.rating != null)),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / 8)),
    currentPage = Math.min(page, pages);
  const activePages = Math.max(1, Math.ceil(active.length / 4));
  const currentActivePage = Math.min(activePage, activePages);
  const activeCards = (
    <>
      <div className="provider-active-list">
        {active.slice((currentActivePage - 1) * 4, currentActivePage * 4).map((meeting) => (
          <article key={meeting.id}>
            <div>
              <strong>{meeting.full_name}</strong>
              <small>{meeting.company}</small>
              <small>
                Started{' '}
                {new Date(meeting.started_at).toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                  timeZone: 'Asia/Kolkata',
                })}{' '}
                IST
              </small>
            </div>
            <button disabled={busy} onClick={() => end(meeting)}>
              End meeting
            </button>
          </article>
        ))}
        {!active.length && <p>No meetings in progress.</p>}
      </div>
      {activePages > 1 && (
        <div className="provider-pagination">
          <button disabled={currentActivePage <= 1} onClick={() => setActivePage(currentActivePage - 1)}>
            Previous meetings
          </button>
          <span>
            Page {currentActivePage} of {activePages}
          </span>
          <button
            disabled={currentActivePage >= activePages}
            onClick={() => setActivePage(currentActivePage + 1)}
          >
            Next meetings
          </button>
        </div>
      )}
    </>
  );
  return (
    <>
      {['overview', 'scan', 'feedback'].includes(section) && (
        <>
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
        </>
      )}
      {section === 'overview' && (
        <>
          <div className="provider-overview-stats">
            {[
              ['My leads', leadCount, 'leads'],
              ['Active meetings', active.length, 'scan'],
              ['Completed meetings', completed.length, 'feedback'],
              ['Feedback pending', pending.length, 'feedback'],
            ].map(([label, count, target]) => (
              <button className="provider-stat" key={label} onClick={() => onNavigate(target)}>
                <span>{label}</span>
                <strong>{count}</strong>
              </button>
            ))}
          </div>
          <section className="provider-meetings">
            <div className="provider-section-heading">
              <h2>Your booth at a glance</h2>
              <button onClick={() => onNavigate('scan')}>Scan visitor</button>
            </div>
            {activeCards}
            <div className="provider-overview-footer">
              <span>
                Average meeting rating:{' '}
                <strong>
                  {average}
                  {rated.length ? '/5' : ''}
                </strong>
              </span>
              <button className="provider-secondary" onClick={() => onNavigate('feedback')}>
                View feedback
              </button>
            </div>
          </section>
        </>
      )}
      {section === 'scan' && (
        <section className="provider-meetings">
          <div className="provider-section-heading">
            <h2>Active meetings ({active.length})</h2>
            <span>Synced across your devices</span>
          </div>
          {activeCards}
        </section>
      )}
      {section === 'feedback' && (
        <section className="provider-meetings">
          <div className="provider-section-heading">
            <div>
              <h2>Meeting feedback</h2>
              <p>
                {pending.length} pending · Average rating {average}
                {rated.length ? '/5' : ''}
              </p>
            </div>
            <a className="provider-download" href="/api/provider/meetings.xlsx">
              Download Excel
            </a>
          </div>
          <div className="provider-feedback-filters">
            <label>
              Search retailer
              <input
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Name or company"
              />
            </label>
            <label>
              Show
              <select
                value={filter}
                onChange={(event) => {
                  setFilter(event.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All meetings</option>
                <option value="pending">Feedback pending</option>
                <option value="rated">Rated meetings</option>
              </select>
            </label>
          </div>
          <div className="provider-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Retailer</th>
                  <th>Meeting ended</th>
                  <th>Duration</th>
                  <th>Rating</th>
                  <th>Feedback</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice((currentPage - 1) * 8, currentPage * 8).map((meeting) => (
                  <tr key={meeting.id}>
                    <td>
                      <strong>{meeting.full_name}</strong>
                      <small>{meeting.company}</small>
                    </td>
                    <td>{when(meeting.ended_at)} IST</td>
                    <td>
                      {Math.floor(Number(meeting.duration_seconds) / 60)}m{' '}
                      {Number(meeting.duration_seconds) % 60}s
                    </td>
                    <td>{meeting.rating == null ? 'Not rated' : `${meeting.rating}/5 ★`}</td>
                    <td>
                      <button
                        type="button"
                        onClick={() => {
                          setError('');
                          setSelected(meeting);
                        }}
                      >
                        {meeting.feedback_at ? 'View / edit' : 'Add feedback'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filtered.length && <p>No meetings match this view.</p>}
          </div>
          {pages > 1 && (
            <div className="provider-pagination">
              <button disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>
                Previous
              </button>
              <span>
                Page {currentPage} of {pages}
              </span>
              <button disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>
                Next
              </button>
            </div>
          )}
        </section>
      )}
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
              const data = new FormData(event.currentTarget);
              const feedback = data.get('feedback');
              const rating = Number(data.get('rating'));
              setBusy(true);
              setError('');
              try {
                await api(`/provider/meetings/${selected.id}/feedback`, {
                  method: 'PUT',
                  body: JSON.stringify({ feedback, rating }),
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
            <fieldset className="provider-rating">
              <legend>Meeting rating</legend>
              <p>1 = Poor · 5 = Excellent</p>
              <div>
                {[1, 2, 3, 4, 5].map((value) => (
                  <label key={value}>
                    <input
                      type="radio"
                      name="rating"
                      value={value}
                      required
                      defaultChecked={Number(selected.rating) === value}
                    />
                    <span>{value} ★</span>
                  </label>
                ))}
              </div>
            </fieldset>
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
    </>
  );
}
