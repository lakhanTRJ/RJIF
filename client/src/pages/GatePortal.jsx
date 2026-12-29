import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import OperationsScanner from '../components/OperationsScanner.jsx';
import '../components/admin/event-operations.css';
export default function GatePortal() {
  const [editions, setEditions] = useState([]),
    [edition, setEdition] = useState(''),
    [gates, setGates] = useState([]),
    [gate, setGate] = useState(''),
    [direction, setDirection] = useState('in'),
    [q, setQ] = useState(''),
    [rows, setRows] = useState([]),
    [preview, setPreview] = useState(null),
    [credential, setCredential] = useState(''),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const request = useRef(null),
    navigate = useNavigate();
  useEffect(() => {
    let active = true;
    api('/ops/session')
      .then(() => api('/ops/gate/editions'))
      .then((r) => {
        if (active) {
          setEditions(r);
          setEdition(String(r[0]?.id || ''));
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    setPreview(null);
    setGates([]);
    setGate('');
    if (edition)
      api(`/ops/gate/editions/${edition}/gates`)
        .then((r) => {
          if (active) {
            setGates(r);
            setGate(String(r[0]?.id || ''));
          }
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    return () => {
      active = false;
    };
  }, [edition]);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (!edition || q.trim().length < 2) {
        setRows([]);
        return;
      }
      api(`/ops/gate/editions/${edition}/participants?q=${encodeURIComponent(q)}`)
        .then((r) => {
          if (active) setRows(r);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [edition, q]);
  async function scan(value) {
    setBusy(true);
    setError('');
    setNotice('');
    setPreview(null);
    request.current = null;
    try {
      const p = await api('/ops/gate/preview', {
        method: 'POST',
        body: JSON.stringify({ event_id: Number(edition), credential: value }),
      });
      setCredential(value);
      setPreview(p);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="ops-workspace ops-admin">
      <header className="ops-toolbar">
        <div>
          <p className="eyebrow">India Forum · Event operations</p>
          <h1>Gate scanner</h1>
        </div>
        <button
          className="button small secondary"
          onClick={async () => {
            await api('/admin/logout', { method: 'POST' });
            navigate('/admin/login');
          }}
        >
          Log out
        </button>
      </header>
      <section className="admin-card">
        <div className="ops-toolbar">
          <label>
            Edition
            <select value={edition} onChange={(e) => setEdition(e.target.value)}>
              {editions.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Gate
            <select
              value={gate}
              onChange={(e) => {
                setGate(e.target.value);
                request.current = null;
              }}
            >
              {gates.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Mode
            <select
              value={direction}
              onChange={(e) => {
                setDirection(e.target.value);
                request.current = null;
              }}
            >
              <option value="in">Check in</option>
              <option value="out">Check out</option>
            </select>
          </label>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        <OperationsScanner disabled={busy || !edition || !gate} onScan={scan} />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            scan(new FormData(e.currentTarget).get('credential'));
          }}
        >
          <label>
            Pass ID or QR link
            <input name="credential" required />
          </label>
          <button className="button small secondary" disabled={busy || !edition}>
            Find pass
          </button>
        </form>
        {preview && (
          <article className="ops-scan-preview">
            {preview.participant.photo_asset_id && (
              <img
                src={`/api/ops/gate/editions/${edition}/participants/${preview.participant.id}/photo`}
                className="ops-profile-photo"
                alt={preview.participant.full_name}
              />
            )}
            <h2>{preview.participant.full_name}</h2>
            <p>
              {preview.participant.company} · {preview.participant.designation}
            </p>
            <p>
              {preview.participant.category.replaceAll('_', ' ')} · {preview.pass_number}
            </p>
            <p>Currently {preview.is_inside ? 'inside' : 'outside'}</p>
            {preview.manager && (
              <p>Relationship manager: {preview.manager.profile?.full_name || preview.manager.email}</p>
            )}
            <button
              className="button"
              disabled={busy || !gate}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  const payload = { event_id: Number(edition), credential, direction, gate_id: Number(gate) },
                    key = JSON.stringify(payload);
                  if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
                  const r = await api('/ops/gate/movements', {
                    method: 'POST',
                    body: JSON.stringify({ ...payload, request_key: request.current.id }),
                  });
                  request.current = null;
                  setNotice(r.result.replaceAll('_', ' '));
                  setPreview(null);
                } catch (e) {
                  setError(e.message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {direction === 'in' ? 'Confirm check-in' : 'Confirm check-out'}
            </button>
          </article>
        )}
        <label>
          Search participants
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Name, company, email, mobile or pass ID"
          />
        </label>
        <div className="ops-table">
          {rows.map((r) => (
            <p key={`${r.id}-${r.pass_number}`}>
              <button className="button small secondary" disabled={busy} onClick={() => scan(r.pass_number)}>
                {r.full_name} · {r.company} · {r.pass_number}
              </button>
            </p>
          ))}
        </div>
      </section>
    </main>
  );
}
