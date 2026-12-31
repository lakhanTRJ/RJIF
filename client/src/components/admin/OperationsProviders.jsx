import { useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
const title = (k) => k.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const parse = (v) => (typeof v === 'string' ? JSON.parse(v) : v || {});
function ProviderField({ name, label, details, multiline = false, wide = false }) {
  const props = {
    name,
    defaultValue: details[name] || '',
    maxLength: ['description', 'products_services'].includes(name) ? 8000 : 2000,
  };
  const type =
    name === 'email'
      ? 'email'
      : name === 'website'
        ? 'url'
        : ['mobile', 'whatsapp'].includes(name)
          ? 'tel'
          : 'text';
  return (
    <label className={wide ? 'ops-provider-wide' : ''}>
      {label}
      {multiline ? <textarea {...props} rows={3} /> : <input {...props} type={type} />}
    </label>
  );
}
export default function OperationsProviders({ edition, onParticipant }) {
  const [rows, setRows] = useState([]),
    [accountNotice, setAccountNotice] = useState(''),
    [emailPreview, setEmailPreview] = useState(null),
    [selected, setSelected] = useState(null),
    [accounts, setAccounts] = useState([]),
    [providerOptions, setProviderOptions] = useState([]),
    [sourceCode, setSourceCode] = useState(''),
    [shareLink, setShareLink] = useState(null),
    [shareNotice, setShareNotice] = useState(''),
    [assets, setAssets] = useState([]),
    [reps, setReps] = useState([]),
    [tab, setTab] = useState('profile'),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const dialog = useRef(null);
  const base = `/ops/admin/editions/${edition}`;
  async function load() {
    const [r, options] = await Promise.all([api(`${base}/providers`), api(`${base}/provider-options`)]);
    setRows(r);
    setProviderOptions(options);
  }
  useEffect(() => {
    let active = true;
    Promise.all([
      api(`${base}/providers`),
      api('/admin/service-provider/accounts'),
      api(`${base}/provider-options`),
    ])
      .then(([r, a, options]) => {
        if (active) {
          setRows(r);
          setAccounts(a);
          setProviderOptions(options);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [base]);
  useEffect(() => {
    if (selected && !dialog.current.open) dialog.current.showModal();
    if (!selected && dialog.current.open) dialog.current.close();
  }, [selected]);
  async function open(row) {
    setError('');
    setTab('profile');
    setSourceCode('');
    if (row.organisation_id) {
      const [a, r] = await Promise.all([
        api(`${base}/providers/${row.organisation_id}/assets`),
        api(`${base}/providers/${row.organisation_id}/representatives`),
      ]);
      setAssets(a);
      setReps(r);
    } else {
      setAssets([]);
      setReps([]);
    }
    setSelected(row);
  }
  const sourceOption = providerOptions.find((option) => option.booth_code === sourceCode);
  return (
    <section>
      <div className="ops-toolbar">
        <h3>Service provider profiles &amp; booths</h3>
        <button className="button small" onClick={() => open({})}>
          Add service provider
        </button>
        <a
          className="button small secondary"
          href="/admin/service-providers"
          target="_blank"
          rel="noreferrer"
        >
          Existing bookings &amp; operator accounts
        </a>
      </div>
      {error && <p role="alert">{error}</p>}
      {accountNotice && <p role="status">{accountNotice}</p>}
      {shareLink && (
        <section className="ops-provider-share-panel">
          <div>
            <h3>Profile form link - {shareLink.name}</h3>
            <p>
              Share this private link with the company. It expires on{' '}
              {new Date(shareLink.expires_at).toLocaleDateString('en-IN')} and accepts one submission for
              admin review.
            </p>
          </div>
          <input aria-label="Service provider form link" value={shareLink.url} readOnly />
          <div className="ops-toolbar">
            <button
              className="button small"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(shareLink.url);
                  setShareNotice('Link copied.');
                } catch {
                  setShareNotice('Select and copy the link above.');
                }
              }}
            >
              Copy link
            </button>
            <button
              className="button small secondary"
              onClick={async () => {
                try {
                  await api(`${base}/providers/${shareLink.organisation_id}/profile-link/revoke`, {
                    method: 'POST',
                  });
                  setShareLink(null);
                  setShareNotice('Link revoked.');
                } catch (e) {
                  setError(e.message);
                }
              }}
            >
              Revoke link
            </button>
            <button className="button small secondary" onClick={() => setShareLink(null)}>
              Close
            </button>
          </div>
          {shareNotice && <p role="status">{shareNotice}</p>}
        </section>
      )}
      {!shareLink && shareNotice && <p role="status">{shareNotice}</p>}
      <div className="table-wrap ops-table">
        <table>
          <thead>
            <tr>
              <th>Company</th>
              <th>Booth</th>
              <th>Capacity</th>
              <th>Approval</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.id}-${r.allocation_id}`}>
                <td>
                  #{r.organisation_id} · {r.name}
                </td>
                <td>{r.booth_code}</td>
                <td>{r.capacity ?? 'Unlimited'}</td>
                <td>{r.approval_status}</td>
                <td>
                  <button
                    className="button small secondary"
                    onClick={() => open(r).catch((e) => setError(e.message))}
                  >
                    Review / edit
                  </button>
                  <button
                    className="button small secondary"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setError('');
                      setShareNotice('');
                      try {
                        const link = await api(`${base}/providers/${r.organisation_id}/profile-link`, {
                          method: 'POST',
                          body: JSON.stringify({}),
                        });
                        setShareLink({ ...link, name: r.name, organisation_id: r.organisation_id });
                      } catch (e) {
                        setError(e.message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Share profile form
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dialog
        ref={dialog}
        className="awards-editor-dialog ops-provider-dialog"
        aria-label="Service provider profile"
        onClose={() => setSelected(null)}
      >
        {selected && (
          <>
            <header className="ops-provider-heading">
              <div>
                <p className="ops-provider-eyebrow">Service provider profile</p>
                <h2>{selected.name || 'Add service provider'}</h2>
                <p>Company, contact and meeting details in one place.</p>
              </div>
              <button
                type="button"
                className="ops-provider-close"
                aria-label="Close provider profile"
                disabled={busy}
                onClick={() => setSelected(null)}
              >
                &times;
              </button>
            </header>
            {selected.organisation_id && (
              <div className="ops-toolbar">
                {['profile', 'representatives', 'files', 'operators'].map((t) => (
                  <button key={t} className="button small secondary" onClick={() => setTab(t)}>
                    {title(t)}
                  </button>
                ))}
              </div>
            )}
            {tab === 'profile' && (
              <form
                className="ops-provider-form"
                key={selected.id || 'new'}
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  setError('');
                  try {
                    const d = Object.fromEntries(new FormData(e.currentTarget));
                    d.capacity = d.capacity ? Number(d.capacity) : null;
                    d.legacy_booking_id = d.legacy_booking_id ? Number(d.legacy_booking_id) : null;
                    await api(
                      `${base}/providers${selected.organisation_id ? `/${selected.organisation_id}` : ''}`,
                      { method: selected.organisation_id ? 'PUT' : 'POST', body: JSON.stringify(d) },
                    );
                    if (selected.allocation_id)
                      await api(`${base}/allocations/${selected.allocation_id}`, {
                        method: 'PUT',
                        body: JSON.stringify({ capacity: d.capacity, is_active: true }),
                      });
                    await load();
                    setAccountNotice(
                      'Provider saved. Assigned operators receive the login email automatically once the profile is approved.',
                    );
                    setSelected(null);
                  } catch (err) {
                    setError(err.message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <fieldset disabled={busy}>
                  <section className="ops-provider-form-section">
                    <div className="ops-provider-section-title">
                      <h3>Company &amp; booth</h3>
                      <span>{selected.organisation_id ? 'Assigned company' : 'Required'}</span>
                    </div>
                    {!selected.organisation_id && (
                      <label>
                        Select service provider
                        <select
                          name="source_booth_code"
                          value={sourceCode}
                          onChange={(e) => setSourceCode(e.target.value)}
                          required
                        >
                          <option value="">Select an assigned company and booth</option>
                          {providerOptions.map((option) => (
                            <option key={option.booth_code} value={option.booth_code}>
                              {option.company_name} - Booth {option.booth_code}
                            </option>
                          ))}
                        </select>
                        <small className="ops-provider-hint">
                          Company and booth details are filled from your existing assignment.
                        </small>
                      </label>
                    )}
                    {!selected.organisation_id && !providerOptions.length && (
                      <p className="ops-provider-empty">
                        No assigned companies are available for this edition. Assign a company to a booth
                        under Service providers first.
                      </p>
                    )}
                    <div className="ops-provider-grid ops-provider-assignment">
                      <label>
                        Company name
                        {selected.organisation_id ? (
                          <input
                            name="company_name"
                            defaultValue={parse(selected.details).company_name || ''}
                            required
                            maxLength={255}
                          />
                        ) : (
                          <input
                            name="company_name"
                            value={sourceOption?.company_name || ''}
                            placeholder="Filled automatically"
                            readOnly
                            required
                          />
                        )}
                      </label>
                      <label>
                        Booth
                        <input
                          name="booth_code"
                          value={
                            selected.organisation_id
                              ? selected.booth_code || ''
                              : sourceOption?.booth_code || ''
                          }
                          placeholder="Filled automatically"
                          readOnly
                          required
                        />
                      </label>
                    </div>
                  </section>
                  <section className="ops-provider-form-section">
                    <div className="ops-provider-section-title">
                      <h3>Contact details</h3>
                      <span>Optional</span>
                    </div>
                    <div className="ops-provider-grid">
                      {[
                        ['contact_person', 'Contact person'],
                        ['designation', 'Designation'],
                        ['email', 'Email address'],
                        ['mobile', 'Mobile number'],
                        ['whatsapp', 'WhatsApp number'],
                        ['website', 'Website URL'],
                      ].map(([name, label]) => (
                        <ProviderField
                          key={name}
                          name={name}
                          label={label}
                          details={parse(selected.details)}
                        />
                      ))}
                    </div>
                  </section>
                  <details className="ops-provider-extra">
                    <summary>
                      <span>Company profile</span>
                      <small>Description, services and social links - optional</small>
                    </summary>
                    <div className="ops-provider-grid">
                      <ProviderField
                        name="description"
                        label="Company description"
                        details={parse(selected.details)}
                        multiline
                        wide
                      />
                      <ProviderField
                        name="address"
                        label="Company address"
                        details={parse(selected.details)}
                        multiline
                      />
                      <ProviderField
                        name="service_categories"
                        label="Service categories"
                        details={parse(selected.details)}
                        multiline
                      />
                      <ProviderField
                        name="products_services"
                        label="Products and services offered"
                        details={parse(selected.details)}
                        multiline
                        wide
                      />
                      <ProviderField
                        name="social_links"
                        label="Social media links"
                        details={parse(selected.details)}
                        multiline
                        wide
                      />
                    </div>
                  </details>
                  <section className="ops-provider-form-section">
                    <div className="ops-provider-section-title">
                      <h3>Meeting settings</h3>
                      <span>Optional</span>
                    </div>
                    <div className="ops-provider-grid">
                      <label>
                        Simultaneous meeting capacity
                        <input
                          type="number"
                          name="capacity"
                          min="1"
                          max="65535"
                          defaultValue={selected.capacity ?? ''}
                          placeholder="Unlimited"
                        />
                        <small className="ops-provider-hint">
                          Leave blank to allow unlimited simultaneous meetings.
                        </small>
                      </label>
                      {selected.organisation_id && (
                        <label>
                          Profile approval
                          <select name="approval_status" defaultValue={selected.approval_status}>
                            {['draft', 'pending', 'approved', 'rejected'].map((status) => (
                              <option key={status} value={status}>
                                {title(status)}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>
                  </section>
                  <footer className="ops-provider-form-actions">
                    <span>Only the company selection is required.</span>
                    <button
                      type="button"
                      className="button small secondary"
                      onClick={() => setSelected(null)}
                    >
                      Cancel
                    </button>
                    <button className="button small" disabled={!selected.organisation_id && !sourceOption}>
                      {busy ? 'Saving...' : 'Save provider'}
                    </button>
                  </footer>
                </fieldset>
              </form>
            )}
            {tab === 'representatives' && (
              <>
                <p>Review individual representative profiles and issue their event passes.</p>
                <div className="ops-table">
                  {reps.map((r) => (
                    <p key={r.id}>
                      <button className="button small secondary" onClick={() => onParticipant(r)}>
                        {r.full_name} · {r.approval_status} · View / edit
                      </button>
                    </p>
                  ))}
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    try {
                      await api(`${base}/providers/${selected.organisation_id}/representatives`, {
                        method: 'POST',
                        body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))),
                      });
                      setReps(await api(`${base}/providers/${selected.organisation_id}/representatives`));
                      e.target.reset();
                    } catch (err) {
                      setError(err.message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <h3>Add representative</h3>
                  <fieldset disabled={busy}>
                    <div className="ops-fields">
                      {['full_name', 'designation', 'company', 'email', 'mobile', 'whatsapp'].map((k) => (
                        <label key={k}>
                          {title(k)}
                          <input name={k} required={k === 'full_name'} />
                        </label>
                      ))}
                    </div>
                    <button className="button small">Add for approval</button>
                  </fieldset>
                </form>
              </>
            )}
            {tab === 'files' && (
              <div className="ops-table">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    setBusy(true);
                    try {
                      await api(`${base}/providers/${selected.organisation_id}/assets`, {
                        method: 'POST',
                        body: new FormData(form),
                      });
                      setAssets(await api(`${base}/providers/${selected.organisation_id}/assets`));
                      form.reset();
                    } catch (err) {
                      setError(err.message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <fieldset disabled={busy}>
                    <label>
                      File type
                      <select name="kind">
                        {[
                          'logo',
                          'catalogue',
                          'brochure',
                          'product_photo',
                          'company_photo',
                          'promotional_material',
                        ].map((k) => (
                          <option key={k} value={k}>
                            {title(k)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Private company file
                      <input
                        name="file"
                        type="file"
                        accept="image/png,image/jpeg,image/webp,application/pdf"
                        required
                      />
                    </label>
                    <button className="button small">Upload file</button>
                  </fieldset>
                </form>
                <table>
                  <thead>
                    <tr>
                      <th>File type</th>
                      <th>Download</th>
                      <th>Approval</th>
                    </tr>
                  </thead>
                  <tbody>
                    {assets.map((a) => (
                      <tr key={a.id}>
                        <td>{title(a.kind)}</td>
                        <td>
                          <a href={`/api/ops/admin/provider-assets/${a.id}`}>{a.original_name}</a>
                        </td>
                        <td>
                          <button
                            className="button small secondary"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await api(`/ops/admin/provider-assets/${a.id}/approval`, {
                                  method: 'PUT',
                                  body: JSON.stringify({ is_approved: !a.is_approved }),
                                });
                                setAssets(await api(`${base}/providers/${selected.organisation_id}/assets`));
                              } catch (e) {
                                setError(e.message);
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            {a.is_approved ? 'Revoke approval' : 'Approve for RM access'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {tab === 'operators' && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  try {
                    const d = Object.fromEntries(new FormData(e.currentTarget));
                    const result = await api(`${base}/operators`, {
                      method: 'POST',
                      body: JSON.stringify({
                        account_id: Number(d.account_id),
                        allocation_id: selected.allocation_id,
                        capacity: d.capacity ? Number(d.capacity) : null,
                      }),
                    });
                    setAccountNotice(
                      result.email_queued
                        ? 'Operator assigned. Login email queued.'
                        : 'Operator assigned. Login email is sent once the provider is approved; earlier welcome emails are not duplicated.',
                    );
                    setSelected(null);
                  } catch (err) {
                    setError(err.message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <h3>Assign an authorised operator</h3>
                <p>
                  Representative passes do not grant portal access. Saving an operator assignment sends the
                  approved login email automatically once this provider is approved. No password is included.
                </p>
                <button
                  type="button"
                  className="button small secondary"
                  onClick={async () => {
                    try {
                      setEmailPreview(await api(`${base}/provider-login-email-preview`));
                    } catch (e) {
                      setError(e.message);
                    }
                  }}
                >
                  Preview login email
                </button>
                {emailPreview && (
                  <details open>
                    <summary>{emailPreview.subject}</summary>
                    <pre
                      style={{ whiteSpace: 'pre-wrap', font: 'inherit', maxHeight: 300, overflow: 'auto' }}
                    >
                      {emailPreview.text}
                    </pre>
                  </details>
                )}
                <fieldset disabled={busy}>
                  <label>
                    Existing operator account
                    <select name="account_id" required>
                      <option value="">Select account</option>
                      {accounts
                        .filter((a) => a.is_active)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.email} · {a.company_name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Operator simultaneous meeting capacity (blank = unlimited)
                    <input name="capacity" type="number" min="1" max="65535" defaultValue="1" />
                  </label>
                  <button className="button small">Assign &amp; email login details</button>
                  <button
                    type="button"
                    className="button small secondary"
                    onClick={async (e) => {
                      const data = new FormData(e.currentTarget.form);
                      if (!data.get('account_id')) {
                        setError('Choose an assigned operator account first.');
                        return;
                      }
                      setBusy(true);
                      try {
                        await api(`${base}/account-invitations`, {
                          method: 'POST',
                          body: JSON.stringify({
                            account_kind: 'provider',
                            account_id: Number(data.get('account_id')),
                          }),
                        });
                        setAccountNotice(
                          'A fresh individual password setup email has been queued. Earlier unused links are replaced.',
                        );
                      } catch (err) {
                        setError(err.message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Resend login email to assigned operator
                  </button>
                </fieldset>
              </form>
            )}
            {error && <p role="alert">{error}</p>}
            {tab !== 'profile' && (
              <button className="button small secondary" onClick={() => setSelected(null)}>
                Close
              </button>
            )}
          </>
        )}
      </dialog>
    </section>
  );
}
