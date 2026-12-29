import { useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
export default function OperationsSettings({ edition, onUpdated }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [tab, setTab] = useState('event'),
    [days, setDays] = useState([]);
  const base = `/ops/admin/editions/${edition}`;
  async function load() {
    const r = await api(`${base}/settings`);
    setData(r);
    setDays(r.days.map((d) => ({ opens_at: d.opens_at, closes_at: d.closes_at })));
  }
  useEffect(() => {
    let active = true;
    api(`${base}/settings`)
      .then((r) => {
        if (active) {
          setData(r);
          setDays(r.days.map((d) => ({ opens_at: d.opens_at, closes_at: d.closes_at })));
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [base]);
  async function save(path, method, body) {
    setBusy(true);
    setError('');
    try {
      await api(`${base}${path}`, { method, body: JSON.stringify(body) });
      await load();
      setNotice('Settings saved.');
      await onUpdated?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <h3>Event operations settings</h3>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <div className="ops-toolbar ops-settings-nav">
        {[
          'event',
          'hours',
          'gates',
          'operators',
          'outcomes',
          'activation',
          'message templates',
          'announcements',
          'notifications',
        ].map((t) => (
          <button
            className={`button small ${tab === t ? '' : 'secondary'}`}
            aria-pressed={tab === t}
            key={t}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {data && (
        <>
          {tab === 'notifications' && <NotificationHistory base={base} />}
          {tab === 'message templates' && (
            <MessageTemplateEditor base={base} settings={data.edition.settings} onSaved={load} />
          )}
          {tab === 'announcements' && (
            <AnnouncementForm
              base={base}
              template={data.edition.settings?.notification_templates?.announcement}
            />
          )}

          {tab === 'outcomes' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                save('/outcomes', 'PUT', {
                  outcomes: String(new FormData(e.currentTarget).get('outcomes'))
                    .split('\n')
                    .map((s) => s.trim())
                    .filter(Boolean),
                });
              }}
            >
              <label>
                One meeting outcome per line
                <textarea
                  name="outcomes"
                  required
                  rows={8}
                  defaultValue={(
                    data.edition.settings?.meeting_outcomes || [
                      'Interested',
                      'Highly interested',
                      'Follow-up required',
                      'Business opportunity identified',
                      'Information shared',
                      'Not interested',
                    ]
                  ).join('\n')}
                />
              </label>
              <button className="button small" disabled={busy}>
                Save outcome options
              </button>
            </form>
          )}
          {tab === 'activation' && (
            <ActivationControls
              base={base}
              edition={data.edition}
              onUpdated={async () => {
                await load();
                await onUpdated?.();
              }}
            />
          )}

          {tab === 'event' && (
            <form
              key={data.edition.id}
              onSubmit={(e) => {
                e.preventDefault();
                save('/settings', 'PUT', Object.fromEntries(new FormData(e.currentTarget)));
              }}
            >
              <fieldset disabled={busy}>
                <p>
                  {data.edition.forum} · {data.edition.edition_key} · {data.edition.status}
                </p>
                <p>
                  Each future edition has its own registrations, passes, assignments, attendance and meetings.
                </p>
                <div className="ops-fields">
                  {['name', 'venue', 'timezone', 'starts_at', 'ends_at'].map((k) => (
                    <label key={k}>
                      {k.replaceAll('_', ' ')}
                      <input name={k} defaultValue={data.edition[k]} required />
                    </label>
                  ))}
                </div>
                <label>
                  Event logo URL (existing media/reference image)
                  <input
                    name="logo_url"
                    defaultValue={data.edition.branding?.logo_url || ''}
                    placeholder="/media/your-logo.png"
                  />
                </label>
                <button className="button small">Save event settings</button>
              </fieldset>
            </form>
          )}
          {tab === 'hours' && (
            <>
              <p>Enter ISO timestamps with explicit timezone offsets for each operating day.</p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  save('/days', 'PUT', { days });
                }}
              >
                <fieldset disabled={busy}>
                  {days.map((d, i) => (
                    <div className="ops-fields" key={i}>
                      {['opens_at', 'closes_at'].map((k) => (
                        <label key={k}>
                          {k.replaceAll('_', ' ')}
                          <input
                            value={d[k]}
                            required
                            onChange={(e) =>
                              setDays(days.map((r, n) => (n === i ? { ...r, [k]: e.target.value } : r)))
                            }
                          />
                        </label>
                      ))}
                    </div>
                  ))}
                  <button
                    type="button"
                    className="button small secondary"
                    onClick={() =>
                      setDays([
                        ...days,
                        { opens_at: data.edition.starts_at, closes_at: data.edition.ends_at },
                      ])
                    }
                  >
                    Add operating day
                  </button>
                  <button className="button small">Save operating hours</button>
                </fieldset>
              </form>
            </>
          )}
          {tab === 'gates' && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  save('/gates', 'POST', Object.fromEntries(new FormData(e.currentTarget)));
                  e.target.reset();
                }}
              >
                <label>
                  New gate name
                  <input name="name" required maxLength={100} />
                </label>
                <button className="button small" disabled={busy}>
                  Add gate
                </button>
              </form>
              <h3>Gate staff assignments</h3>
              <p>
                <a href="/admin/event-staff" target="_blank" rel="noreferrer">
                  Create individual gate staff accounts
                </a>
              </p>
              <div className="ops-table">
                {data.staff.map((s) => (
                  <form
                    className="ops-toolbar"
                    key={s.id}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const d = new FormData(e.currentTarget);
                      save(`/staff/${s.id}`, 'PUT', {
                        gate_id: d.get('gate_id') ? Number(d.get('gate_id')) : null,
                        is_active: d.get('is_active') === 'on',
                      });
                    }}
                  >
                    <strong>{s.email}</strong>
                    <label>
                      Gate
                      <select name="gate_id" defaultValue={s.gate_id || ''}>
                        <option value="">All edition gates</option>
                        {data.gates.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <input type="checkbox" name="is_active" defaultChecked={Boolean(s.membership_active)} />{' '}
                      Active assignment
                    </label>
                    <button className="button small secondary" disabled={busy}>
                      Save assignment
                    </button>
                  </form>
                ))}
              </div>
            </>
          )}
          {tab === 'operators' && (
            <>
              <h3>Operator accounts and capacity</h3>
              <div className="ops-table">
                {data.operators.map((o) => (
                  <form
                    className="ops-toolbar"
                    key={o.id}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const d = new FormData(e.currentTarget);
                      save(`/operators/${o.id}`, 'PUT', {
                        capacity: d.get('capacity') ? Number(d.get('capacity')) : null,
                        is_active: d.get('is_active') === 'on',
                      });
                    }}
                  >
                    <strong>
                      {o.email} · {o.booth_code}
                    </strong>
                    <label>
                      Capacity (blank = unlimited)
                      <input
                        type="number"
                        name="capacity"
                        min="1"
                        max="65535"
                        defaultValue={o.capacity ?? ''}
                      />
                    </label>
                    <label>
                      <input type="checkbox" name="is_active" defaultChecked={Boolean(o.is_active)} /> Active
                    </label>
                    <button className="button small secondary" disabled={busy}>
                      Save operator
                    </button>
                  </form>
                ))}
              </div>
              <h3>Meeting stations</h3>
              <div className="ops-notes">
                {data.stations.map((s) => (
                  <p key={s.id}>
                    {s.booth_code} · {s.name}
                  </p>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const d = Object.fromEntries(new FormData(e.currentTarget));
                  save('/stations', 'POST', { allocation_id: Number(d.allocation_id), name: d.name });
                }}
              >
                <div className="ops-fields">
                  <label>
                    Booth allocation ID
                    <input name="allocation_id" type="number" min="1" required />
                  </label>
                  <label>
                    Station name
                    <input name="name" required maxLength={80} />
                  </label>
                </div>
                <button className="button small" disabled={busy}>
                  Add station
                </button>
              </form>
            </>
          )}
        </>
      )}
    </section>
  );
}

function NotificationHistory({ base }) {
  const [rows, setRows] = useState([]),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const load = () =>
      api(`${base}/notifications`)
        .then((r) => {
          if (active) setRows(r);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    load();
    const timer = setInterval(load, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [base]);
  return (
    <>
      <h3>Notification delivery history</h3>
      <p>
        WhatsApp pass delivery requires a separately approved three-placeholder template. Accepted means
        submitted to the provider, not confirmed handset delivery.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="ops-table">
        <table>
          <thead>
            <tr>
              <th>Type</th>
              <th>Recipient</th>
              <th>Channel</th>
              <th>Status</th>
              <th>Attempts</th>
              <th>Result</th>
              <th>Retry</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.kind}</td>
                <td>{r.recipient}</td>
                <td>{r.channel}</td>
                <td>{r.status}</td>
                <td>{r.attempt_count}</td>
                <td>{r.last_error_code || '—'}</td>
                <td>
                  {r.status === 'failed' && (
                    <button
                      className="button small secondary"
                      onClick={async () => {
                        try {
                          await api(`${base}/notifications/${r.id}/retry`, { method: 'POST' });
                          setRows(await api(`${base}/notifications`));
                        } catch (e) {
                          setError(e.message);
                        }
                      }}
                    >
                      Retry
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function ActivationControls({ base, edition, onUpdated }) {
  const [readiness, setReadiness] = useState(null),
    [report, setReport] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  return (
    <section>
      <h3>Edition cutover</h3>
      <p>
        New editions start as drafts. Activation switches gate and booth operations for the selected edition;
        it does not reopen award registrations or change payments.
      </p>
      <p>
        Before importing history, confirm that the legacy database timestamps are UTC. Historical first entry
        does not imply a participant is currently inside.
      </p>
      <button
        className="button small secondary"
        onClick={async () => {
          try {
            setReadiness(await api(`${base}/readiness`));
          } catch (e) {
            setError(e.message);
          }
        }}
      >
        Check readiness
      </button>
      {readiness && (
        <ul>
          {readiness.ready ? (
            <li>
              Configuration checks passed. Complete the local rehearsal and deployment approval before
              production cutover.
            </li>
          ) : (
            readiness.issues.map((issue) => <li key={issue}>{issue}</li>)
          )}
        </ul>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            const d = new FormData(e.currentTarget);
            setReport(
              await api(`${base}/legacy-history/${d.get('action')}`, {
                method: 'POST',
                body: JSON.stringify({ legacy_timezone: d.get('timezone') }),
              }),
            );
          } catch (err) {
            setError(err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Verified legacy timestamp timezone
          <select name="timezone" required>
            <option value="">Choose after checking the database</option>
            <option value="UTC">UTC</option>
          </select>
        </label>
        <label>
          History import action
          <select name="action">
            <option value="preview">Preview only</option>
            <option value="confirm">Import the previewable history</option>
          </select>
        </label>
        <button className="button small secondary" disabled={busy || edition.ops_enabled === 1}>
          Run history action
        </button>
      </form>
      {report && (
        <p>
          First entries: {report.entry_candidates}; completed meetings: {report.meeting_candidates};
          outside/unresolved entries: {report.entries_outside_event}; open/outside meetings:{' '}
          {report.meetings_open_or_outside_event}. {report.confirmed ? 'Import recorded.' : 'Preview only.'}
        </p>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api(`${base}/activate`, {
              method: 'POST',
              body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))),
            });
            await onUpdated();
            setError('Edition activated. Use the new gate and provider operations screens.');
          } catch (err) {
            setError(err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Confirm edition key: {edition.edition_key}
          <input name="acknowledgement" required autoComplete="off" />
        </label>
        <button className="button small" disabled={busy || !readiness?.ready}>
          Activate this edition
        </button>
      </form>
      {edition.ops_enabled === 1 && (
        <button
          className="button small secondary"
          disabled={busy}
          onClick={async () => {
            try {
              await api(`${base}/close`, { method: 'POST' });
              await onUpdated();
            } catch (e) {
              setError(e.message);
            }
          }}
        >
          Close event operations
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

function MessageTemplateEditor({ base, settings, onSaved }) {
  const [kind, setKind] = useState('pass_issued'),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const value = settings?.notification_templates?.[kind] || {
    subject: kind === 'pass_issued' ? '{event_name}: your event pass' : '{event_name}: event update',
    text:
      kind === 'pass_issued'
        ? 'Hello {participant_name},\nYour individual event pass: {pass_link}\n{event_date} · {venue}'
        : 'Hello {participant_name},\nEvent update for {event_name}.',
  };
  return (
    <section>
      <h3>Email notification templates</h3>
      <p>
        Supported placeholders: {'{participant_name}, {event_name}, {pass_link}, {event_date}, {venue}'}.
        WhatsApp uses the separately approved provider template.
      </p>
      <label>
        Message purpose
        <select value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="pass_issued">Pass issuance / reissuance</option>
          <option value="announcement">Announcement</option>
        </select>
      </label>
      <form
        key={kind}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api(`${base}/notification-templates`, {
              method: 'PUT',
              body: JSON.stringify({ kind, ...Object.fromEntries(new FormData(e.currentTarget)) }),
            });
            await onSaved();
            setError('Template saved.');
          } catch (err) {
            setError(err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy}>
          <label>
            Subject
            <input name="subject" defaultValue={value.subject} required maxLength={255} />
          </label>
          <label>
            Message
            <textarea name="text" defaultValue={value.text} rows={8} required maxLength={8000} />
          </label>
          <button className="button small">Save template</button>
        </fieldset>
      </form>
      {error && <p role="status">{error}</p>}
    </section>
  );
}
function AnnouncementForm({ base, template }) {
  const pending = useRef(null);
  const [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  return (
    <section>
      <h3>Event announcement</h3>
      <p>
        Select approved participant IDs from the directory. Notifications without a valid contact for the
        selected channel are reported as skipped.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const d = Object.fromEntries(new FormData(e.currentTarget));
          setBusy(true);
          try {
            const payload = {
                ...d,
                participant_ids: d.participant_ids
                  .split(/[,\s]+/)
                  .filter(Boolean)
                  .map(Number),
              },
              key = JSON.stringify(payload);
            if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
            const r = await api(`${base}/announcements`, {
              method: 'POST',
              body: JSON.stringify({
                ...d,
                participant_ids: d.participant_ids
                  .split(/[,\s]+/)
                  .filter(Boolean)
                  .map(Number),
                request_key: pending.current.id,
              }),
            });
            setMessage(
              `${r.queued} notification(s) queued. Missing contact: ${r.skipped_missing_contact.join(', ') || 'none'}.`,
            );
          } catch (err) {
            setMessage(err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy}>
          <label>
            Approved participant IDs
            <input name="participant_ids" required placeholder="19, 20, 21" />
          </label>
          <label>
            Channel
            <select name="channel">
              <option value="email">Email</option>
              <option value="whatsapp">WhatsApp</option>
            </select>
          </label>
          <label>
            Subject
            <input name="subject" defaultValue={template?.subject || ''} required maxLength={255} />
          </label>
          <label>
            Message
            <textarea name="text" defaultValue={template?.text || ''} rows={7} required maxLength={8000} />
          </label>
          <button className="button small">Queue announcement</button>
        </fieldset>
      </form>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
