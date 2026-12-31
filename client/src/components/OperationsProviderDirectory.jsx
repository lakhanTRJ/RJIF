import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
export default function OperationsProviderDirectory({ edition, onFailure }) {
  const [rows, setRows] = useState([]),
    [q, setQ] = useState(''),
    [selected, setSelected] = useState(null),
    [error, setError] = useState('');
  const dialog = useRef(null);
  useEffect(() => {
    let active = true;
    api(`/ops/rm/editions/${edition}/provider-directory`)
      .then((r) => {
        if (active) setRows(r);
      })
      .catch((e) => {
        if (active) {
          setError(e.message);
          if ([401, 403].includes(e.status)) onFailure?.(e);
        }
      });
    return () => {
      active = false;
    };
  }, [edition, onFailure]);
  useEffect(() => {
    if (selected) dialog.current.showModal();
    else dialog.current.close();
  }, [selected]);
  return (
    <section className="admin-card">
      <h2>Approved service providers</h2>
      {error && <p role="alert">{error}</p>}
      <label>
        Search company, services or products
        <input value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <div className="ops-table">
        <table>
          <thead>
            <tr>
              <th>Company</th>
              <th>Booth</th>
              <th>Services</th>
              <th>Profile</th>
            </tr>
          </thead>
          <tbody>
            {rows
              .filter((r) => JSON.stringify(r.details).toLowerCase().includes(q.toLowerCase()))
              .map((r) => (
                <tr key={`${r.organisation_id}-${r.booth_code}`}>
                  <td data-label="Company">{r.details.company_name}</td>
                  <td data-label="Booth">{r.booth_code}</td>
                  <td data-label="Services">{r.details.service_categories}</td>
                  <td data-label="Profile">
                    <button
                      className="button small secondary"
                      onClick={async () => {
                        try {
                          setSelected(
                            await api(`/ops/rm/editions/${edition}/provider-directory/${r.organisation_id}`),
                          );
                        } catch (e) {
                          setError(e.message);
                          if ([401, 403].includes(e.status)) onFailure?.(e);
                        }
                      }}
                    >
                      View profile
                    </button>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <dialog
        ref={dialog}
        className="awards-editor-dialog"
        aria-label="Approved provider profile"
        onClose={() => setSelected(null)}
      >
        {selected && (
          <>
            <h2>{selected.details.company_name}</h2>
            <p>{selected.details.description}</p>
            <p>Services: {selected.details.products_services}</p>
            <p>Highlights: {selected.details.highlights}</p>
            <p>
              {selected.details.contact_person} · {selected.details.email} · {selected.details.mobile}
            </p>
            <p>Booth: {selected.booths.join(', ')}</p>
            <h3>Approved files</h3>
            {selected.assets.map((a) => (
              <p key={a.id}>
                <a href={`/api/ops/rm/editions/${edition}/provider-assets/${a.id}`}>
                  {a.kind.replaceAll('_', ' ')}: {a.original_name}
                </a>
              </p>
            ))}
            <button className="button small secondary" onClick={() => setSelected(null)}>
              Close
            </button>
          </>
        )}
      </dialog>
    </section>
  );
}
