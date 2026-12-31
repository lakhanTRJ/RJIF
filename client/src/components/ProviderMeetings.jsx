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
    [page, setPage] = useState(1);
  const dialog = useRef(null);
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
    setMessage('Visit captured. Add or update your notes.');
    setSelected(result.meeting);
  }, [result]);
  useEffect(() => {
    setMessage('');
    setError('');
  }, [section]);
  useEffect(() => {
    if (selected && !dialog.current.open) dialog.current.showModal();
    if (!selected && dialog.current.open) dialog.current.close();
  }, [selected]);
  const completed = meetings.filter((row) => row.ended_at);
  const pending = completed.filter((row) => !row.feedback?.trim());
  const filtered = completed.filter(
    (row) =>
      `${row.full_name} ${row.company}`.toLowerCase().includes(search.toLowerCase()) &&
      (filter === 'all' || (filter === 'pending' ? !row.feedback?.trim() : Boolean(row.feedback?.trim()))),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / 8)),
    currentPage = Math.min(page, pages);
  const recentCards = (
    <div className="provider-active-list">
      {completed.slice(0, 4).map((meeting) => (
        <article key={meeting.id}>
          <div>
            <strong>{meeting.full_name}</strong>
            <small>{meeting.company}</small>
            <small>Captured {when(meeting.started_at)}</small>
          </div>
          <button disabled={busy} onClick={() => setSelected(meeting)}>
            Take notes
          </button>
        </article>
      ))}
      {!completed.length && <p>No visits captured yet. Scan a visitor to get started.</p>}
    </div>
  );
  return (
    <>
      {['overview', 'scan', 'notes'].includes(section) && (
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
              ['Visits captured', completed.length, 'notes'],
              ['With notes', completed.length - pending.length, 'notes'],
              ['Notes to add', pending.length, 'notes'],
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
            {recentCards}
            <div className="provider-overview-footer">
              <span>Keep meeting notes and follow-ups together.</span>
              <button className="provider-secondary" onClick={() => onNavigate('notes')}>
                Take notes
              </button>
            </div>
          </section>
        </>
      )}
      {section === 'scan' && (
        <section className="provider-meetings">
          <div className="provider-section-heading">
            <h2>Recent visitors</h2>
            <span>Synced across your devices</span>
          </div>
          {recentCards}
        </section>
      )}
      {section === 'notes' && (
        <section className="provider-meetings">
          <div className="provider-section-heading">
            <div>
              <h2>Meeting notes</h2>
              <p>{pending.length} meetings without notes</p>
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
                <option value="pending">Notes to add</option>
                <option value="saved">With notes</option>
              </select>
            </label>
          </div>
          <div className="provider-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Retailer</th>
                  <th>Captured</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice((currentPage - 1) * 8, currentPage * 8).map((meeting) => (
                  <tr key={meeting.id}>
                    <td data-label="Retailer">
                      <strong>{meeting.full_name}</strong>
                      <small>{meeting.company}</small>
                    </td>
                    <td data-label="Captured">{when(meeting.started_at)} IST</td>
                    <td data-label="Notes">
                      <button
                        type="button"
                        onClick={() => {
                          setError('');
                          setSelected(meeting);
                        }}
                      >
                        {meeting.feedback?.trim() ? 'View / edit notes' : 'Take notes'}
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
        aria-label="Take notes"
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
              const notes = data.get('notes');
              setBusy(true);
              setError('');
              try {
                await api(`/provider/meetings/${selected.id}/notes`, {
                  method: 'PUT',
                  body: JSON.stringify({ notes }),
                });
                setSelected(null);
                setMessage('Notes saved and available to the organiser.');
                await Promise.all([refresh(), onSaved()]);
              } catch (e) {
                setError(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <h2>Take notes</h2>
            <p>
              {selected.full_name} · {selected.company}
            </p>
            <label>
              Meeting notes
              <textarea
                name="notes"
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
            <button disabled={busy}>{busy ? 'Saving…' : 'Save notes'}</button>
            <button type="button" disabled={busy} onClick={() => setSelected(null)}>
              Add later
            </button>
          </form>
        )}
      </dialog>
    </>
  );
}
