import OperationsAttendance from './OperationsAttendance.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
const title = (k) => k.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
export default function OperationsDashboard({ edition, timezone }) {
  const [overview, setOverview] = useState(null),
    [mode, setMode] = useState('overview'),
    [rows, setRows] = useState({ items: [], total: 0 }),
    [page, setPage] = useState(1),
    [status, setStatus] = useState('completed'),
    [q, setQ] = useState(''),
    [error, setError] = useState(''),
    [selected, setSelected] = useState(null),
    [history, setHistory] = useState([]),
    [busy, setBusy] = useState(false);
  const dialog = useRef(null);
  const base = `/ops/admin/editions/${edition}`;
  const load = useCallback(async () => {
    const [o, m] = await Promise.all([
      mode === 'overview' ? api(`${base}/overview`) : Promise.resolve(null),
      mode === 'meetings'
        ? api(`${base}/meetings?status=${status}&page=${page}&q=${encodeURIComponent(q)}`)
        : Promise.resolve(null),
    ]);
    if (o) setOverview(o);
    if (m) setRows(m);
  }, [base, status, page, q, mode]);
  useEffect(() => {
    if (!['overview', 'meetings'].includes(mode)) return;
    let active = true;
    const run = () => {
      Promise.all([
        mode === 'overview' ? api(`${base}/overview`) : Promise.resolve(null),
        mode === 'meetings'
          ? api(`${base}/meetings?status=${status}&page=${page}&q=${encodeURIComponent(q)}`)
          : Promise.resolve(null),
      ])
        .then(([o, m]) => {
          if (active) {
            if (o) setOverview(o);
            if (m) setRows(m);
          }
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    };
    const debounce = setTimeout(run, 200),
      timer = setInterval(run, 15000);
    return () => {
      active = false;
      clearTimeout(debounce);
      clearInterval(timer);
    };
  }, [base, status, page, q, mode]);
  useEffect(() => {
    if (selected && !dialog.current.open) dialog.current.showModal();
    if (!selected && dialog.current.open) dialog.current.close();
  }, [selected]);
  const time = (value) =>
    value
      ? new Intl.DateTimeFormat('en-IN', {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: timezone,
        }).format(new Date(value))
      : '—';
  return (
    <section>
      {error && <p role="alert">{error}</p>}
      <div className="ops-toolbar ops-view-nav">
        {['overview', 'attendance', 'meetings', 'retailer feedback', 'reports'].map((m) => (
          <button
            key={m}
            className={`button small ${mode === m ? '' : 'secondary'}`}
            aria-pressed={mode === m}
            onClick={() => setMode(m)}
          >
            {m === 'meetings'
              ? 'Visits & notes'
              : m === 'retailer feedback'
                ? 'Optional retailer feedback'
                : title(m)}
          </button>
        ))}
        <a className="button small secondary" href="/gate/" target="_blank" rel="noreferrer">
          Open gate scanner
        </a>
      </div>
      {mode === 'overview' && overview && (
        <>
          <div className="ops-stats">
            {[
              ['Currently inside', overview.attendance.inside],
              ['Registered delegates', overview.participants.delegates],
              ['Captured visits', overview.meetings.completed],
              ['Notes to add', overview.meetings.notes_pending || 0],
              ['Active passes', overview.passes.active],
              ['Service providers', overview.providers.total],
            ].map(([label, value]) => (
              <article key={label}>
                <strong>{value}</strong>
                <span>{label}</span>
              </article>
            ))}
          </div>
          <details className="ops-more-totals">
            <summary>More event totals</summary>
            <div className="ops-stats ops-secondary-stats">
              {[
                ['Provider representatives', overview.participants.representatives],
                ['Unique attendees', overview.attendance.unique_attendees],
                ['Checked out', overview.attendance.checked_out],
                ['Yet to arrive', overview.attendance.yet_to_arrive],
                ['Cancelled meetings', overview.meetings.cancelled],
                ['BSM delegates', overview.meetings.unique_delegates],
              ].map(([label, value]) => (
                <article key={label}>
                  <strong>{value}</strong>
                  <span>{label}</span>
                </article>
              ))}
            </div>
          </details>
          <details>
            <summary>Attendance by category, day and relationship manager</summary>
            {[
              [
                'Participant category',
                overview.attendance_by_category || [],
                ['category', 'registered', 'unique_attendees', 'inside'],
              ],
              [
                'Event date',
                overview.attendance_by_date || [],
                ['event_date', 'unique_attendees', 'entries', 'exits'],
              ],
              [
                'Relationship manager',
                overview.attendance_by_manager || [],
                ['email', 'assigned', 'unique_attendees', 'inside'],
              ],
            ].map(([heading, items, columns]) => (
              <section key={heading}>
                <h3>{heading}</h3>
                <div className="ops-table">
                  <table>
                    <thead>
                      <tr>
                        {columns.map((key) => (
                          <th key={key}>{title(key)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item, index) => (
                        <tr key={index}>
                          {columns.map((key) => (
                            <td key={key}>
                              {key === 'event_date' ? String(item[key]).slice(0, 10) : item[key]}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </details>
          <div className="ops-section-heading">
            <div>
              <h3>Recent activity</h3>
              <p>Latest check-ins and departures</p>
            </div>
            <span className="ops-live-indicator">Updates every 15 seconds</span>
          </div>
          <div className="ops-table">
            <table>
              <thead>
                <tr>
                  <th>Participant</th>
                  <th>Company</th>
                  <th>Direction</th>
                  <th>Source</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {!overview.recent.length && (
                  <tr>
                    <td colSpan={5} className="ops-empty-state">
                      No attendance activity yet. Check in a participant to get started.
                    </td>
                  </tr>
                )}
                {overview.recent.map((r) => (
                  <tr key={r.id}>
                    <td>{r.full_name}</td>
                    <td>{r.company}</td>
                    <td>{r.direction}</td>
                    <td>{r.source}</td>
                    <td>{time(r.occurred_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {mode === 'meetings' && (
        <>
          <div className="ops-toolbar">
            <label>
              Status
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All statuses</option>
                {['in_progress', 'completed', 'cancelled'].map((s) => (
                  <option key={s} value={s}>
                    {s === 'completed' ? 'Captured' : s === 'in_progress' ? 'Earlier open records' : title(s)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Search
              <input
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
                placeholder="Delegate, company or service provider"
              />
            </label>
          </div>
          <div className="table-wrap ops-table">
            <table>
              <thead>
                <tr>
                  {['Delegate', 'Company', 'Provider', 'Booth', 'Status', 'Captured', 'Notes', 'Details'].map(
                    (t) => (
                      <th key={t}>{t}</th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.items.map((m) => (
                  <tr key={m.id}>
                    <td>{m.full_name}</td>
                    <td>{m.company}</td>
                    <td>{m.provider}</td>
                    <td>{m.booth_code}</td>
                    <td>
                      {m.status === 'completed'
                        ? 'Captured'
                        : m.status === 'in_progress'
                          ? 'Earlier open record'
                          : title(m.status)}
                    </td>
                    <td>{time(m.started_at)}</td>
                    <td>{m.notes?.trim() ? 'Notes saved' : 'No notes yet'}</td>
                    <td>
                      <button
                        className="button small secondary"
                        onClick={async () => {
                          try {
                            setHistory(await api(`${base}/meetings/${m.id}/history`));
                            setSelected(m);
                          } catch (e) {
                            setError(e.message);
                          }
                        }}
                      >
                        View details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="ops-pagination">
            <span>{rows.total} visit records</span>
            <button className="button small secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <span>{page}</span>
            <button
              className="button small secondary"
              disabled={page * 15 >= rows.total}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </>
      )}
      {mode === 'attendance' && <OperationsAttendance key={edition} edition={edition} timezone={timezone} />}
      {mode === 'retailer feedback' && <RetailerFeedback key={edition} base={base} timezone={timezone} />}
      {mode === 'reports' && <ReportDownloads edition={edition} />}
      <dialog
        ref={dialog}
        className="awards-editor-dialog"
        aria-label="Meeting detail and correction"
        onClose={() => setSelected(null)}
      >
        {selected && (
          <>
            <h2>
              {selected.full_name} · {selected.provider}
            </h2>
            <p>
              Booth {selected.booth_code} /{' '}
              {selected.status === 'completed' ? 'Captured' : title(selected.status)} / Operator{' '}
              {selected.operator}
            </p>
            <p>Captured at {time(selected.started_at)}</p>
            <p>Notes: {selected.notes || '—'}</p>
            <>{selected.follow_up && <p>Follow-up: {selected.follow_up}</p>}</>
            <details>
              <summary>Administrative correction</summary>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget,
                    d = new FormData(form);
                  setBusy(true);
                  setError('');
                  try {
                    if (selected.status === 'in_progress')
                      await api(`${base}/meetings/${selected.id}/complete`, {
                        method: 'POST',
                        body: JSON.stringify({
                          request_key: crypto.randomUUID(),
                          cancel: d.get('action') === 'cancel',
                          reason: d.get('reason'),
                        }),
                      });
                    else
                      await api(`${base}/meetings/${selected.id}/correction`, {
                        method: 'PUT',
                        body: JSON.stringify({
                          status: d.get('action') === 'cancel' ? 'cancelled' : undefined,
                          reason: d.get('reason'),
                          feedback: { notes: d.get('notes'), follow_up: d.get('follow_up') },
                        }),
                      });
                    setSelected(null);
                    await load();
                  } catch (err) {
                    setError(err.message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <fieldset disabled={busy}>
                  <label>
                    Action
                    <select name="action">
                      <option value="update">
                        {selected.status === 'in_progress' ? 'Complete meeting' : 'Correct notes'}
                      </option>
                      <option value="cancel">Cancel meeting</option>
                    </select>
                  </label>
                  {selected.status !== 'in_progress' && (
                    <>
                      <label>
                        Notes
                        <textarea name="notes" defaultValue={selected.notes || ''} maxLength={4000} />
                      </label>
                      <label>
                        Follow-up
                        <textarea name="follow_up" defaultValue={selected.follow_up || ''} maxLength={4000} />
                      </label>
                    </>
                  )}
                  <label>
                    Reason
                    <input name="reason" required maxLength={1000} />
                  </label>
                  <button className="button small">Save correction</button>
                </fieldset>
              </form>
            </details>
            <details>
              <summary>Activity history</summary>
              <div className="ops-notes">
                {history.map((h) => (
                  <p key={h.id}>
                    {time(h.created_at)} · {title(h.action)} · {h.reason}
                  </p>
                ))}
              </div>
            </details>
            {error && <p role="alert">{error}</p>}
            <button className="button small secondary" onClick={() => setSelected(null)}>
              Close
            </button>
          </>
        )}
      </dialog>
    </section>
  );
}
export function ReportDownloads({ edition }) {
  const [query, setQuery] = useState('');
  return (
    <section>
      <h3>Reports and exports</h3>
      <form
        className="ops-fields"
        onChange={(e) =>
          setQuery(new URLSearchParams([...new FormData(e.currentTarget)].filter(([, v]) => v)).toString())
        }
      >
        <label>
          From date
          <input name="from" type="date" />
        </label>
        <label>
          To date
          <input name="to" type="date" />
        </label>
        <label>
          Category
          <select name="category">
            <option value="">All participants</option>
            <option value="delegate">Delegates</option>
            <option value="provider_representative">Service provider representatives</option>
          </select>
        </label>
        <label>
          Meeting status
          <select name="status">
            <option value="">All statuses</option>
            {['in_progress', 'completed', 'cancelled'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Provider ID
          <input name="provider_id" type="number" min="1" />
        </label>
        <label>
          Booth code
          <input name="booth" />
        </label>
        <label>
          Relationship manager ID
          <input name="manager_id" type="number" min="1" />
        </label>
        <label>
          Outcome
          <input name="outcome" />
        </label>
      </form>
      <div className="table-wrap ops-table">
        <table>
          <thead>
            <tr>
              <th>Report</th>
              <th>Excel</th>
              <th>CSV</th>
            </tr>
          </thead>
          <tbody>
            {[
              'delegates',
              'providers',
              'representatives',
              'passes',
              'attendance',
              'assignments',
              'meetings',
              'durations',
              'outcomes',
              'provider-performance',
              'engagement',
              'manager-performance',
              'follow-ups',
              'delegate-notes',
              'delegate-feedback',
            ].map((kind) => (
              <tr key={kind}>
                <td>{title(kind.replaceAll('-', ' '))}</td>
                <td>
                  <a
                    className="button small secondary"
                    href={`/api/ops/admin/editions/${edition}/reports/${kind}.xlsx?${query}`}
                  >
                    Download Excel
                  </a>
                </td>
                <td>
                  <a
                    className="button small secondary"
                    href={`/api/ops/admin/editions/${edition}/reports/${kind}.csv?${query}`}
                  >
                    Download CSV
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function RetailerFeedback({ base, timezone }) {
  const [rows, setRows] = useState([]),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const run = () =>
      api(`${base}/delegate-feedback`)
        .then((r) => {
          if (active) setRows(r);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    run();
    const timer = setInterval(run, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [base]);
  return (
    <section>
      <h3>Retailer feedback</h3>
      {error && <p role="alert">{error}</p>}
      <div className="table-wrap ops-table">
        <table>
          <thead>
            <tr>
              <th>Retailer</th>
              <th>Company</th>
              <th>Provider</th>
              <th>Rating</th>
              <th>Feedback</th>
              <th>Recorded by</th>
              <th>Time</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.full_name}</td>
                <td>{r.company}</td>
                <td>{r.provider}</td>
                <td>{r.rating}/5</td>
                <td>{r.comments}</td>
                <td>{r.recorded_by ? `Staff #${r.recorded_by}` : 'Retailer link'}</td>
                <td>{new Date(r.created_at).toLocaleString('en-IN', { timeZone: timezone })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
