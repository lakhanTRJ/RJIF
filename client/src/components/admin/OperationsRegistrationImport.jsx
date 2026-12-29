import { useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
const label = (value) => String(value || '').replaceAll('_', ' ');
export default function OperationsRegistrationImport({ edition, editionName, onClose, onImported }) {
  const dialog = useRef(null);
  const [search, setSearch] = useState(''),
    [status, setStatus] = useState('paid'),
    [type, setType] = useState('all'),
    [progress, setProgress] = useState('needed'),
    [page, setPage] = useState(1),
    [refresh, setRefresh] = useState(0);
  const [data, setData] = useState({ items: [], total: 0, page_size: 25 }),
    [selected, setSelected] = useState([]),
    [preview, setPreview] = useState(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const query = new URLSearchParams({ q: search, status, type, progress, page: String(page) }).toString();
  const base = `/ops/admin/editions/${edition}/import`;
  useEffect(() => {
    dialog.current.showModal();
  }, []);
  useEffect(() => {
    let active = true;
    setLoading(true);
    const timer = setTimeout(() => {
      api(`${base}/candidates?${query}`)
        .then((rows) => {
          if (active) {
            setData(rows);
            setError('');
          }
        })
        .catch((err) => {
          if (active) {
            setData({ items: [], total: 0, page_size: 25 });
            setError(err.message);
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [base, query, refresh]);
  function filter(setter, value) {
    setter(value);
    setPage(1);
    setPreview(null);
  }
  function changeSelection(ids) {
    if (ids.length > 500) {
      setError('Select up to 500 registrations per import.');
      return;
    }
    setSelected(ids);
    setPreview(null);
    setError('');
  }
  async function action(fn) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const pageIds = data.items.filter((row) => !row.blocked).map((row) => row.id);
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selected.includes(id));
  return (
    <dialog
      ref={dialog}
      className="awards-editor-dialog ops-import-dialog"
      aria-labelledby="registration-import-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <h2 id="registration-import-title">Import existing delegates</h2>
      <p>
        Select registrations for <strong>{editionName}</strong>. Every attendee in a selected registration is
        included. Existing profiles and QR passes are retained.
      </p>
      <p className="ops-import-hint">
        This list matches the selected forum and event year using issued passes. Unpaid requests without
        issued passes are not included; handle their payment or approval in Registrations first.
      </p>
      <fieldset disabled={busy} className="ops-import-controls">
        <div className="ops-toolbar">
          <label className="ops-import-search">
            Search registrations
            <input
              type="search"
              value={search}
              onChange={(e) => filter(setSearch, e.target.value)}
              placeholder="Name, company, email, mobile or pass ID"
            />
          </label>
          <label>
            Payment status
            <select value={status} onChange={(e) => filter(setStatus, e.target.value)}>
              {['paid', 'all', 'pending', 'payment_created', 'failed', 'cancelled', 'refunded'].map((s) => (
                <option key={s} value={s}>
                  {s === 'all' ? 'All payment statuses' : label(s)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Registration type
            <select value={type} onChange={(e) => filter(setType, e.target.value)}>
              <option value="all">All types</option>
              <option value="paid">Paid online</option>
              <option value="manual">Manual / offline paid</option>
              <option value="complimentary">Complimentary</option>
            </select>
          </label>
          <label>
            Import status
            <select value={progress} onChange={(e) => filter(setProgress, e.target.value)}>
              <option value="needed">Needs import / pass linking</option>
              <option value="imported">Already imported</option>
              <option value="all">All registrations</option>
            </select>
          </label>
        </div>
        <div className="ops-toolbar">
          <strong>{selected.length} registration(s) selected</strong>
          <button
            type="button"
            className="button small secondary"
            disabled={loading || !pageIds.length}
            onClick={() =>
              changeSelection(
                allPageSelected
                  ? selected.filter((id) => !pageIds.includes(id))
                  : [...new Set([...selected, ...pageIds])],
              )
            }
          >
            {allPageSelected ? 'Deselect this page' : 'Select this page'}
          </button>
          <button
            type="button"
            className="button small secondary"
            disabled={loading || !data.total}
            onClick={() =>
              action(async () => {
                const result = await api(`${base}/candidates?${query}&selection=all`);
                changeSelection(result.ids);
              })
            }
          >
            Select all matching
          </button>
          <button
            type="button"
            className="button small secondary"
            disabled={!selected.length}
            onClick={() => changeSelection([])}
          >
            Clear selection
          </button>
        </div>
        <p className="ops-import-hint">
          Selections stay selected across searches and pages. Select all matching replaces the selection
          (maximum 500 registrations).
        </p>
        {loading ? (
          <p role="status">Loading registrations...</p>
        ) : (
          <>
            <p role="status">{data.total} matching registration(s)</p>
            <div className="table-wrap ops-table ops-import-results">
              <table>
                <thead>
                  <tr>
                    <th>Select</th>
                    <th>Company / registration</th>
                    <th>Delegates</th>
                    <th>Payment / type</th>
                    <th>Import status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <input
                          type="checkbox"
                          checked={selected.includes(row.id)}
                          disabled={row.blocked}
                          aria-label={`Select registration ${row.id} for ${row.company || row.customer_name}`}
                          onChange={(e) =>
                            changeSelection(
                              e.target.checked
                                ? [...selected, row.id]
                                : selected.filter((id) => id !== row.id),
                            )
                          }
                        />
                      </td>
                      <td>
                        <strong>{row.company || row.customer_name}</strong>
                        <div>
                          #{row.id} - {row.product_name}
                        </div>
                        <small>
                          {row.email}
                          <br />
                          {row.phone}
                        </small>
                      </td>
                      <td>
                        {row.attendee_names.join(', ')}
                        <div>
                          <small>{row.attendee_count} attendee(s)</small>
                        </div>
                      </td>
                      <td>
                        {label(row.status)}
                        <div>
                          {row.registration_type === 'manual'
                            ? 'Manual / offline'
                            : label(row.registration_type)}
                        </div>
                        {row.complimentary_approval && (
                          <small>Approval: {label(row.complimentary_approval)}</small>
                        )}
                      </td>
                      <td>
                        {row.blocked
                          ? 'Pass needs attendee reconciliation'
                          : row.needs_import
                            ? `${row.imported_count} / ${row.attendee_count} delegates imported; import / pass linking needed`
                            : 'Already imported'}
                      </td>
                    </tr>
                  ))}
                  {!data.items.length && (
                    <tr>
                      <td colSpan="5">
                        No registrations match these filters. Try All registrations or change your search.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="ops-toolbar">
              <button
                type="button"
                className="button small secondary"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              <span>
                Page {page} of {Math.max(1, Math.ceil(data.total / data.page_size))}
              </span>
              <button
                type="button"
                className="button small secondary"
                disabled={page * data.page_size >= data.total}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
              <button
                type="button"
                className="button small secondary"
                onClick={() => setRefresh(refresh + 1)}
              >
                Refresh list
              </button>
            </div>
          </>
        )}
        <button
          type="button"
          className="button small"
          disabled={!selected.length || loading}
          onClick={() =>
            action(async () =>
              setPreview(
                await api(`${base}/preview`, {
                  method: 'POST',
                  body: JSON.stringify({ source_order_ids: selected }),
                }),
              ),
            )
          }
        >
          Preview selected delegates
        </button>
        {preview && (
          <section className="ops-import-preview">
            <h3>Review before importing</h3>
            <p>
              {preview.total} delegate(s) from {preview.source_order_ids.length} registration(s) will be
              linked to {editionName}. Importing does not mark unpaid registrations as paid or approve pending
              complimentary requests.
            </p>
            <div className="table-wrap ops-table ops-import-results">
              <table>
                <thead>
                  <tr>
                    <th>Delegate</th>
                    <th>Company</th>
                    <th>Payment</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.items.map((row) => (
                    <tr key={row.attendee_id}>
                      <td>{row.full_name}</td>
                      <td>{row.company}</td>
                      <td>{label(row.payment_status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button
              type="button"
              className="button small"
              onClick={() =>
                action(async () => {
                  const result = await api(`${base}/confirm`, {
                    method: 'POST',
                    body: JSON.stringify({ source_order_ids: preview.source_order_ids }),
                  });
                  await onImported(result);
                  onClose();
                })
              }
            >
              Confirm import ({preview.total} delegates)
            </button>
          </section>
        )}
      </fieldset>
      {busy && <p role="status">Please wait...</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button type="button" className="button small secondary" disabled={busy} onClick={onClose}>
        Close
      </button>
    </dialog>
  );
}
