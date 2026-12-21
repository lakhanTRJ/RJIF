import { useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
import DetailsPopup from './DetailsPopup.jsx';
function ProviderLeadList({ account }) {
  const dialog = useRef(null),
    [rows, setRows] = useState([]),
    [meetings, setMeetings] = useState([]),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false),
    [feedbackFilter, setFeedbackFilter] = useState('all');
  const withFeedback = rows.filter((row) => row.notes?.trim()).length;
  const visibleRows = rows.filter(
    (row) =>
      feedbackFilter === 'all' ||
      (feedbackFilter === 'with' ? Boolean(row.notes?.trim()) : !row.notes?.trim()),
  );
  return (
    <>
      <button
        type="button"
        className="button small secondary"
        onClick={async () => {
          dialog.current.showModal();
          setLoading(true);
          setRows([]);
          setFeedbackFilter('all');
          setError('');
          try {
            const [leads, history] = await Promise.all([
              api(`/admin/service-provider/accounts/${account.id}/leads`),
              api(`/admin/service-provider/accounts/${account.id}/meetings`),
            ]);
            setRows(leads);
            setMeetings(history);
          } catch (e) {
            setError(e.message);
          } finally {
            setLoading(false);
          }
        }}
      >
        View leads / feedback
      </button>
      <dialog ref={dialog} className="awards-editor-dialog" aria-label={`${account.company_name} leads`}>
        <h2>{account.company_name} — leads</h2>
        <p>
          {account.booth_code} · {account.event_year}
        </p>
        <a className="button small" href={`/api/admin/service-provider/accounts/${account.id}/leads.xlsx`}>
          Download Excel
        </a>
        <a className="button small" href={`/api/admin/service-provider/accounts/${account.id}/meetings.xlsx`}>
          Download meeting Excel
        </a>
        {error && <p role="alert">{error}</p>}
        {loading ? (
          <p>Loading…</p>
        ) : (
          <>
            <h3>
              Meetings ({meetings.length}) · {meetings.filter((m) => !m.ended_at).length} active
            </h3>
            <p>
              Each visit has its own start, end, duration and feedback. The feedback filter also applies to
              meeting history.
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    {[
                      'Retailer',
                      'Company',
                      'Started (IST)',
                      'Ended (IST)',
                      'Duration',
                      'Status',
                      'Meeting feedback',
                      'Rating',
                      'Feedback saved (IST)',
                    ].map((title) => (
                      <th key={title}>{title}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {meetings
                    .filter(
                      (m) =>
                        feedbackFilter === 'all' ||
                        (feedbackFilter === 'with' ? Boolean(m.feedback_at) : !m.feedback_at),
                    )
                    .map((m) => (
                      <tr key={m.id}>
                        <td>{m.full_name}</td>
                        <td>{m.company}</td>
                        <td>
                          {new Date(m.started_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                        </td>
                        <td>
                          {m.ended_at
                            ? new Date(m.ended_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
                            : '—'}
                        </td>
                        <td>
                          {Math.floor(Number(m.duration_seconds) / 60)} min {Number(m.duration_seconds) % 60}{' '}
                          sec
                        </td>
                        <td>{m.ended_at ? 'Ended' : 'Active'}</td>
                        <td style={{ whiteSpace: 'pre-wrap' }}>
                          {m.feedback || (m.ended_at ? 'Feedback pending' : 'In progress')}
                        </td>
                        <td>{m.rating == null ? 'Not rated' : `${m.rating}/5`}</td>
                        <td>
                          {m.feedback_at
                            ? new Date(m.feedback_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
                            : '—'}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <h3>Visitor list</h3>
            <p>
              {rows.length} visitor(s) · {withFeedback} with feedback · {rows.length - withFeedback} awaiting
              feedback
            </p>
            <label>
              Retailer feedback
              <select value={feedbackFilter} onChange={(event) => setFeedbackFilter(event.target.value)}>
                <option value="all">All visitors</option>
                <option value="with">With feedback</option>
                <option value="without">Without feedback</option>
              </select>
            </label>
            {!visibleRows.length && <p>No visitors match this filter.</p>}
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    {['Name', 'Company', 'Email', 'Mobile', 'Retailer feedback', 'Shared at'].map((t) => (
                      <th key={t}>{t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((r) => (
                    <tr key={r.id}>
                      <td>{r.full_name}</td>
                      <td>{r.company}</td>
                      <td>{r.email}</td>
                      <td>{r.phone}</td>
                      <td style={{ whiteSpace: 'pre-wrap' }}>{r.notes || 'Not added yet'}</td>
                      <td>
                        {new Date(r.consented_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <button type="button" className="button small secondary" onClick={() => dialog.current.close()}>
          Close
        </button>
      </dialog>
    </>
  );
}
export default function ProviderAccounts({ booths }) {
  const [accounts, setAccounts] = useState([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [year, setYear] = useState(''),
    [search, setSearch] = useState('');
  const load = () => api('/admin/service-provider/accounts').then(setAccounts);
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, []);
  async function update(id, body) {
    setBusy(true);
    setError('');
    try {
      await api(`/admin/service-provider/accounts/${id}`, { method: 'PUT', body: JSON.stringify(body) });
      await load();
      setMessage('Account updated. Existing sessions have been revoked.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const groups = [
    ...new Map(accounts.map((a) => [`${a.booth_code}:${a.event_year}:${a.company_key}`, a])).values(),
  ];
  const visible = groups.filter(
    (a) =>
      (!year || String(a.event_year) === year) &&
      `${a.company_name} ${a.booth_code}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <DetailsPopup label="Provider lead overview" title="Provider lead overview">
        <p>
          {groups.length} provider allocation(s) · {groups.reduce((sum, a) => sum + Number(a.lead_count), 0)}{' '}
          leads collected. Staff logins for the same company and booth share one lead list.
        </p>
        <button
          type="button"
          className="button small secondary"
          onClick={() => load().catch((e) => setError(e.message))}
        >
          Refresh counts
        </button>
        <label>
          Event year
          <select value={year} onChange={(e) => setYear(e.target.value)}>
            <option value="">All years</option>
            {[...new Set(accounts.map((a) => a.event_year))]
              .sort((a, b) => b - a)
              .map((y) => (
                <option key={y}>{y}</option>
              ))}
          </select>
        </label>
        <label>
          Search company or booth
          <input value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Company</th>
                <th>Booth</th>
                <th>Year</th>
                <th>Leads</th>
                <th>Visitors</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((a) => (
                <tr key={`${a.booth_code}:${a.event_year}:${a.company_key}`}>
                  <td>{a.company_name}</td>
                  <td>{a.booth_code}</td>
                  <td>{a.event_year}</td>
                  <td>
                    <strong>{a.lead_count}</strong>
                  </td>
                  <td>
                    <ProviderLeadList account={a} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!visible.length && <p>No matching providers.</p>}
      </DetailsPopup>
      <DetailsPopup label="Provider logins and leads" title="Provider logins and leads">
        <p>
          Provider login:{' '}
          <a href="/provider/" target="_blank" rel="noreferrer">
            {window.location.origin}/provider/
          </a>
          . Share credentials privately. Each login sees only leads for its booth and event year. Assign a
          company to the booth first. Create a separate account for each future event; older accounts keep
          their year.
        </p>
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            setBusy(true);
            setError('');
            try {
              await api('/admin/service-provider/accounts', {
                method: 'POST',
                body: JSON.stringify(Object.fromEntries(new FormData(form))),
              });
              form.reset();
              await load();
              setMessage('Provider login created. Share the login link, email and password privately.');
            } catch (err) {
              setError(err.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <h3>Create provider login</h3>
          <label>
            Booth / company
            <select name="booth_code" required>
              <option value="">Choose booth</option>
              {booths
                .filter((b) => b.allocation_name?.trim())
                .map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.code} — {b.allocation_name} ({b.event_year})
                  </option>
                ))}
            </select>
          </label>
          <label>
            Login email
            <input name="email" type="email" required autoComplete="off" />
          </label>
          <label>
            Initial password (at least 12 characters)
            <input name="password" type="password" minLength="12" required autoComplete="new-password" />
          </label>
          <button className="button small" disabled={busy}>
            Create login
          </button>
        </form>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Company booth</th>
                <th>Year</th>
                <th>Email</th>
                <th>Leads</th>
                <th>Access</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.id}>
                  <td>
                    {a.booth_code} — {a.company_name}
                  </td>
                  <td>{a.event_year}</td>
                  <td>{a.email}</td>
                  <td>{a.lead_count}</td>
                  <td>
                    <DetailsPopup label="Edit details" title={`Edit ${a.company_name}`}>
                      <form
                        key={`${a.id}:${a.email}:${a.company_name}`}
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const form = e.currentTarget;
                          setBusy(true);
                          setError('');
                          try {
                            await api(`/admin/service-provider/accounts/${a.id}/details`, {
                              method: 'PUT',
                              body: JSON.stringify(Object.fromEntries(new FormData(form))),
                            });
                            await load();
                            setMessage('Provider details updated. Please ask them to log in again.');
                            form.closest('dialog')?.close();
                          } catch (err) {
                            setError(err.message);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        <p>
                          Booth {a.booth_code} · Event {a.event_year}. The booth and event stay fixed to
                          preserve ownership of existing leads. To assign another booth or event, create a
                          separate login.
                        </p>
                        <label>
                          Company name
                          <input name="company_name" defaultValue={a.company_name} maxLength="255" required />
                        </label>
                        <label>
                          Login email
                          <input name="email" type="email" defaultValue={a.email} maxLength="255" required />
                        </label>
                        <p>
                          Changing the company name updates its booth label and other logins for this
                          allocation. Existing leads are retained.
                        </p>
                        {error && <p role="alert">{error}</p>}
                        <button className="button small" disabled={busy}>
                          Save details
                        </button>
                      </form>
                    </DetailsPopup>
                    <ProviderLeadList account={a} />
                    <button disabled={busy} onClick={() => update(a.id, { is_active: !a.is_active })}>
                      {a.is_active ? 'Disable' : 'Enable'}
                    </button>
                    <DetailsPopup label="Reset password" title={`Reset ${a.email}`}>
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const form = e.currentTarget;
                          await update(a.id, { password: new FormData(form).get('password') });
                          form.reset();
                        }}
                      >
                        <label>
                          New password
                          <input
                            name="password"
                            type="password"
                            minLength="12"
                            autoComplete="new-password"
                            required
                          />
                        </label>
                        <button disabled={busy}>Reset password</button>
                      </form>
                    </DetailsPopup>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DetailsPopup>
    </>
  );
}
