import { useRef, useState } from 'react';
import { api } from '../../api.js';
import DetailsPopup from './DetailsPopup.jsx';
import './provider-meeting-overview.css';
const when = (value) =>
  value ? `${new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST` : '—';
const duration = (row) =>
  `${Math.floor(Number(row.duration_seconds) / 60)}m ${Number(row.duration_seconds) % 60}s`;
const includes = (row, search) =>
  [row.full_name, row.company, row.email, row.phone].some((value) =>
    String(value || '')
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
function DetailFields({ fields }) {
  return (
    <dl className="provider-admin-fields">
      {fields.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
export default function ProviderMeetingOverview({ account }) {
  const dialog = useRef(null);
  const [leads, setLeads] = useState([]),
    [meetings, setMeetings] = useState([]),
    [tab, setTab] = useState('overview'),
    [filter, setFilter] = useState('all'),
    [search, setSearch] = useState(''),
    [page, setPage] = useState(1),
    [loading, setLoading] = useState(false),
    [error, setError] = useState('');
  async function load() {
    setLoading(true);
    setError('');
    try {
      const [rows, history] = await Promise.all([
        api(`/admin/service-provider/accounts/${account.id}/leads`),
        api(`/admin/service-provider/accounts/${account.id}/meetings`),
      ]);
      setLeads(rows);
      setMeetings(history);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  function navigate(next, status = 'all') {
    setTab(next);
    setFilter(status);
    setSearch('');
    setPage(1);
  }
  const active = meetings.filter((row) => !row.ended_at),
    completed = meetings.filter((row) => row.ended_at),
    pending = completed.filter((row) => !row.feedback_at),
    rated = completed.filter((row) => row.rating != null);
  const latest = meetings.reduce(
    (result, row) => (!result || Number(row.id) > Number(result.id) ? row : result),
    null,
  );
  const average = rated.length
    ? `${(rated.reduce((sum, row) => sum + Number(row.rating), 0) / rated.length).toFixed(1)}/5`
    : 'Not rated';
  const rows =
    tab === 'visitors'
      ? leads.filter((row) => includes(row, search))
      : meetings.filter(
          (row) =>
            includes(row, search) &&
            (filter === 'all' ||
              (filter === 'active'
                ? !row.ended_at
                : filter === 'ended'
                  ? Boolean(row.ended_at)
                  : filter === 'pending'
                    ? Boolean(row.ended_at && !row.feedback_at)
                    : row.rating != null)),
        );
  const pages = Math.max(1, Math.ceil(rows.length / 8)),
    currentPage = Math.min(page, pages),
    visible = rows.slice((currentPage - 1) * 8, currentPage * 8);
  return (
    <>
      <button
        className="button small secondary"
        type="button"
        onClick={() => {
          navigate('overview');
          setLeads([]);
          setMeetings([]);
          dialog.current.showModal();
          load();
        }}
      >
        Meeting overview
      </button>
      <dialog
        ref={dialog}
        className="awards-editor-dialog provider-admin-overview"
        aria-label={`${account.company_name} meeting overview`}
      >
        <header className="provider-admin-heading">
          <div>
            <h2>{account.company_name}</h2>
            <p>
              Booth {account.booth_code} · {account.event_year}
            </p>
          </div>
          <button className="button small secondary" onClick={() => dialog.current.close()}>
            Close
          </button>
        </header>
        <nav className="provider-admin-tabs" aria-label="Provider meeting views">
          {[
            ['overview', 'Overview'],
            ['meetings', 'Meetings'],
            ['visitors', 'Visitors'],
          ].map(([key, label]) => (
            <button
              type="button"
              key={key}
              className={`button small ${tab === key ? '' : 'secondary'}`}
              aria-current={tab === key ? 'page' : undefined}
              onClick={() => navigate(key)}
            >
              {label}
            </button>
          ))}
          <button className="button small secondary" disabled={loading} onClick={load}>
            Refresh
          </button>
        </nav>
        {error && <p role="alert">{error}</p>}
        {loading ? (
          <p role="status">Loading overview…</p>
        ) : (
          <>
            {tab === 'overview' ? (
              <>
                <div className="provider-admin-stats">
                  {[
                    ['Visitors', leads.length, 'visitors', 'all'],
                    ['Active meetings', active.length, 'meetings', 'active'],
                    ['Completed', completed.length, 'meetings', 'ended'],
                    ['Feedback pending', pending.length, 'meetings', 'pending'],
                  ].map(([label, value, next, status]) => (
                    <button key={label} onClick={() => navigate(next, status)}>
                      <span>{label}</span>
                      <strong>{value}</strong>
                    </button>
                  ))}
                </div>
                <div className="provider-admin-summary">
                  <div>
                    <span>Average meeting rating</span>
                    <strong>{average}</strong>
                    <small>{rated.length} rated meeting(s)</small>
                  </div>
                  <div>
                    <span>Latest meeting</span>
                    <strong>{latest?.full_name || 'No meetings yet'}</strong>
                    <small>
                      {latest ? when(latest.started_at) : 'Meetings appear after the first scan.'}
                    </small>
                  </div>
                </div>
                <p className="provider-admin-hint">
                  Select a card to view its records. Open meeting details to see feedback and contact
                  information.
                </p>
              </>
            ) : (
              <>
                <div className="provider-admin-toolbar">
                  <label>
                    Search retailer
                    <input
                      value={search}
                      onChange={(event) => {
                        setSearch(event.target.value);
                        setPage(1);
                      }}
                      placeholder="Name, company, email or mobile"
                    />
                  </label>
                  {tab === 'meetings' && (
                    <label>
                      Status
                      <select
                        value={filter}
                        onChange={(event) => {
                          setFilter(event.target.value);
                          setPage(1);
                        }}
                      >
                        <option value="all">All meetings</option>
                        <option value="active">Active</option>
                        <option value="ended">Completed</option>
                        <option value="pending">Feedback pending</option>
                        <option value="rated">Rated</option>
                      </select>
                    </label>
                  )}
                  <a
                    className="button small"
                    href={`/api/admin/service-provider/accounts/${account.id}/${tab === 'visitors' ? 'leads' : 'meetings'}.xlsx`}
                  >
                    Download Excel
                  </a>
                </div>
                <div className="table-wrap provider-admin-table">
                  <table>
                    <thead>
                      <tr>
                        {(tab === 'visitors'
                          ? ['Retailer', 'Company', 'Shared at', 'Details']
                          : ['Retailer', 'Company', 'Status', 'Duration', 'Rating', 'Details']
                        ).map((label) => (
                          <th key={label}>{label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((row) => (
                        <tr key={row.id}>
                          <td>{row.full_name}</td>
                          <td>{row.company}</td>
                          {tab === 'visitors' ? (
                            <td>{when(row.consented_at)}</td>
                          ) : (
                            <>
                              <td>
                                <span className={`provider-admin-status ${row.ended_at ? '' : 'is-active'}`}>
                                  {row.ended_at ? 'Completed' : 'Active'}
                                </span>
                              </td>
                              <td>{duration(row)}</td>
                              <td>{row.rating == null ? 'Not rated' : `${row.rating}/5 ★`}</td>
                            </>
                          )}
                          <td>
                            <DetailsPopup
                              title={`${row.full_name} — ${tab === 'visitors' ? 'visitor' : 'meeting'}`}
                            >
                              <DetailFields
                                fields={[
                                  ['Retailer', row.full_name],
                                  ['Company', row.company],
                                  ['Email', row.email],
                                  ['Mobile', row.phone],
                                  ...(tab === 'visitors'
                                    ? [
                                        ['Shared at', when(row.consented_at)],
                                        ['Latest retailer feedback', row.notes],
                                      ]
                                    : [
                                        ['Status', row.ended_at ? 'Completed' : 'Active'],
                                        ['Started', when(row.started_at)],
                                        ['Ended', when(row.ended_at)],
                                        ['Duration', duration(row)],
                                        ['Rating', row.rating == null ? 'Not rated' : `${row.rating}/5`],
                                        [
                                          'Meeting feedback',
                                          row.feedback || (row.ended_at ? 'Feedback pending' : 'In progress'),
                                        ],
                                        ['Feedback saved', when(row.feedback_at)],
                                      ]),
                                ]}
                              />
                            </DetailsPopup>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!rows.length && <p>No records match this view.</p>}
                </div>
                <div className="provider-admin-pagination">
                  <span>{rows.length} record(s)</span>
                  <button
                    className="button small secondary"
                    disabled={currentPage <= 1}
                    onClick={() => setPage(currentPage - 1)}
                  >
                    Previous
                  </button>
                  <span>
                    {currentPage} / {pages}
                  </span>
                  <button
                    className="button small secondary"
                    disabled={currentPage >= pages}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    Next
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </dialog>
    </>
  );
}
