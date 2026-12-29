import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
export default function OperationsAttendance({ edition, timezone }) {
  const [data, setData] = useState({ items: [], total: 0 }),
    [q, setQ] = useState(''),
    [category, setCategory] = useState(''),
    [date, setDate] = useState(''),
    [page, setPage] = useState(1),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const pending = useRef(null);
  const base = `/ops/admin/editions/${edition}`,
    url = `${base}/attendance/records?q=${encodeURIComponent(q)}&date=${date}&category=${category}&page=${page}`;
  const reload = useCallback(() => api(url).then(setData), [url]);
  useEffect(() => {
    let active = true;
    const run = () =>
      api(url)
        .then((r) => {
          if (active) setData(r);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    const timer = setTimeout(run, 200),
      poll = setInterval(run, 15000);
    return () => {
      active = false;
      clearTimeout(timer);
      clearInterval(poll);
    };
  }, [url]);
  const time = (value) =>
    new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone }).format(
      new Date(value),
    );
  return (
    <section>
      <h3>Attendance records and corrections</h3>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <div className="ops-toolbar">
        <label>
          Search
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Participant or company"
          />
        </label>
        <label>
          Event-local date
          <input
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label>
          Category
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All participants</option>
            <option value="delegate">Delegates</option>
            <option value="provider_representative">Representatives</option>
          </select>
        </label>
      </div>
      <div className="table-wrap ops-table">
        <table>
          <thead>
            <tr>
              {[
                'ID',
                'Participant',
                'Company',
                'Direction',
                'Source',
                'Gate / staff',
                'Time',
                'Validity',
              ].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.items.map((m) => (
              <tr key={m.id}>
                <td>#{m.id}</td>
                <td>{m.full_name}</td>
                <td>{m.company}</td>
                <td>{m.direction}</td>
                <td>{m.source}</td>
                <td>
                  {m.gate || 'Booth / correction'}
                  <br />
                  {m.staff || 'Operator'}
                </td>
                <td>{time(m.occurred_at)}</td>
                <td>{m.validity === 'void' ? 'Voided' : 'Effective'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="ops-pagination">
        <span>{data.total} original movements</span>
        <button className="button small secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          Previous
        </button>
        <span>{page}</span>
        <button
          className="button small secondary"
          disabled={page * 30 >= data.total}
          onClick={() => setPage(page + 1)}
        >
          Next
        </button>
      </div>
      <details>
        <summary>Correct erroneous scan records</summary>
        <p>
          Original records remain in the audit history. Select paired entry/exit records together to keep the
          remaining sequence valid.
        </p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            const values = Object.fromEntries(new FormData(e.currentTarget)),
              payload = {
                movement_ids: values.movement_ids
                  .split(/[,\s]+/)
                  .filter(Boolean)
                  .map(Number),
                action: values.action,
                reason: values.reason,
              },
              key = JSON.stringify(payload);
            if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
            try {
              await api(`${base}/attendance/adjustments`, {
                method: 'POST',
                body: JSON.stringify({ ...payload, request_key: pending.current.id }),
              });
              pending.current = null;
              setNotice('Attendance adjustment recorded.');
              await reload();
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
                Movement IDs
                <input name="movement_ids" required placeholder="12, 13" />
              </label>
              <label>
                Action
                <select name="action">
                  <option value="void">Void erroneous records</option>
                  <option value="reinstate">Reinstate records</option>
                </select>
              </label>
              <label>
                Reason
                <input name="reason" required maxLength={1000} />
              </label>
            </div>
            <button className="button small">Record correction</button>
          </fieldset>
        </form>
      </details>
      <details>
        <summary>Correct current presence</summary>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            try {
              const d = Object.fromEntries(new FormData(e.currentTarget));
              await api(`${base}/attendance/corrections`, {
                method: 'POST',
                body: JSON.stringify({
                  ...d,
                  participant_id: Number(d.participant_id),
                  correction_of: d.correction_of ? Number(d.correction_of) : null,
                }),
              });
              setNotice('A source-labelled attendance correction was recorded.');
              await reload();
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
                Participant ID
                <input name="participant_id" type="number" min="1" required />
              </label>
              <label>
                Direction
                <select name="direction">
                  <option value="in">Check in</option>
                  <option value="out">Check out</option>
                </select>
              </label>
              <label>
                Original movement ID (optional)
                <input name="correction_of" type="number" min="1" />
              </label>
              <label>
                Reason
                <input name="reason" required maxLength={1000} />
              </label>
            </div>
            <button className="button small">Record presence correction</button>
          </fieldset>
        </form>
      </details>
    </section>
  );
}
