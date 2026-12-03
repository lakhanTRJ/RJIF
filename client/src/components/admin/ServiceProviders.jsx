import ProviderAccounts from './ProviderAccounts.jsx';
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import DetailsPopup from './DetailsPopup.jsx';

const parse = (value) => (typeof value === 'string' ? JSON.parse(value) : value);
const money = (value) =>
  (Number(value) / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
function Fields({ values }) {
  return (
    <dl className="award-registration-details">
      {values.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

function BankPayment({ row, reload }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        if (
          !window.confirm(
            `Confirm that ${money(row.total_paise)} has been received for booth ${row.booth_code}?`,
          )
        )
          return;
        setBusy(true);
        setError('');
        try {
          await api(`/admin/service-provider/bookings/${row.id}/mark-paid`, {
            method: 'POST',
            body: JSON.stringify(Object.fromEntries(new FormData(form))),
          });
          await reload();
        } catch (failure) {
          setError(failure.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3>Confirm bank payment received</h3>
      <label>
        Received amount (₹)
        <input
          name="amount_received"
          type="number"
          min="0.01"
          step="0.01"
          required
          defaultValue={(Number(row.total_paise) / 100).toFixed(2)}
        />
      </label>
      <label>
        Bank transaction / NEFT reference
        <input name="reference" required maxLength="255" />
      </label>
      {error && <p role="alert">{error}</p>}
      <button className="button small" disabled={busy}>
        {busy ? 'Confirming…' : 'Confirm received payment'}
      </button>
    </form>
  );
}
function BoothEditor({ row, reload }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        const values = Object.fromEntries(new FormData(event.currentTarget));
        setBusy(true);
        setMessage('');
        try {
          await api(`/admin/service-provider/booths/${row.code}`, {
            method: 'PUT',
            body: JSON.stringify(values),
          });
          await reload();
          setMessage('Booth details saved.');
        } catch (error) {
          setMessage(error.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Booth name
        <input
          name="booth_name"
          required
          maxLength="255"
          defaultValue={row.booth_name || `Booth ${row.code}`}
        />
      </label>
      <label>
        Price (INR, before GST)
        <input
          name="price"
          type="number"
          min="0.01"
          max="9999999.99"
          step="0.01"
          required={['blue', 'green'].includes(row.tier)}
          defaultValue={row.price_paise == null ? '' : (Number(row.price_paise) / 100).toFixed(2)}
        />
      </label>
      <label>
        Type
        <input name="type_name" required maxLength="255" defaultValue={row.type_name || ''} />
      </label>
      <label>
        Size
        <input name="size_text" required maxLength="255" defaultValue={row.size_text || ''} />
      </label>
      <label>
        Includes
        <textarea
          name="includes_text"
          required
          rows="3"
          maxLength="3000"
          defaultValue={row.includes_text || ''}
        />
      </label>
      <label>
        Company / display name
        <input name="allocation_name" maxLength="255" defaultValue={row.allocation_name || ''} />
      </label>
      <label>
        Booth details
        <textarea name="details" rows="5" maxLength="3000" defaultValue={row.details || ''} />
      </label>
      <p>
        Adding a company name marks the booth as booked on the floor plan. Removing it reopens an unlinked
        booth; booths with an active booking keep their allocation. Payment records are unchanged.
      </p>
      {message && <p role="status">{message}</p>}
      <button className="button small" disabled={busy}>
        {busy ? 'Saving…' : 'Save booth details'}
      </button>
    </form>
  );
}
export default function ServiceProviders() {
  const [data, setData] = useState({ booths: [], bookings: [], submissions: [] });
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  async function reload() {
    setData(await api('/admin/service-provider'));
  }
  useEffect(() => {
    reload().catch((failure) => setError(failure.message));
  }, []);
  return (
    <section>
      <ProviderAccounts booths={data.booths} />
      {error && <p role="alert">{error}</p>}
      <DetailsPopup title="Booth details" label="Booths">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Booth</th>
                <th>Name</th>
                <th>Status</th>
                <th>Edit</th>
              </tr>
            </thead>
            <tbody>
              {(data.booths || []).map((row) => (
                <tr key={row.code}>
                  <td>{row.code}</td>
                  <td>{row.allocation_name || '—'}</td>
                  <td>{row.status}</td>
                  <td>
                    <DetailsPopup title={`Edit booth ${row.code}`} label="Edit booth">
                      <BoothEditor row={row} reload={reload} />
                    </DetailsPopup>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DetailsPopup>
      <h2>Booth bookings</h2>
      <p>
        Bank transfers remain awaiting payment until receipt is confirmed. Pending online bookings reserve
        their booth until paid or cancelled.
      </p>
      <label>
        Booking status
        <select value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option value="">All statuses</option>
          {['awaiting_bank', 'payment_created', 'paid', 'payment_review', 'cancelled'].map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </label>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Booth</th>
              <th>Company</th>
              <th>Amount</th>
              <th>Payment</th>
              <th>Status</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {data.bookings
              .filter((row) => !filter || row.status === filter)
              .map((row) => (
                <tr key={row.id}>
                  <td>{new Date(row.created_at).toLocaleString()}</td>
                  <td>{row.booth_code}</td>
                  <td>{row.company}</td>
                  <td>{money(row.total_paise)}</td>
                  <td>{row.payment_method === 'bank' ? 'Bank transfer' : 'Razorpay'}</td>
                  <td>{row.status}</td>
                  <td>
                    <DetailsPopup title={`Booth booking ${row.booth_code}`}>
                      <Fields
                        values={[
                          ['Reference', row.public_id],
                          ['Company', row.company],
                          ['Contact', row.full_name],
                          ['Email', row.email],
                          ['Phone', row.phone],
                          ['GSTIN', row.gstin],
                          ['Booth', row.booth_code],
                          ['Status', row.status],
                          ['Subtotal', money(row.subtotal_paise)],
                          ['GST (18%)', money(row.tax_paise)],
                          ['Total', money(row.total_paise)],
                          ['Payment reference', row.payment_reference || row.provider_payment_id],
                          ['Razorpay order', row.provider_order_id],
                        ]}
                      />
                      <h3>Advertising</h3>
                      <ul>
                        {parse(row.addons).map((item) => (
                          <li key={item.id}>
                            {item.name}: {money(item.price)}
                          </li>
                        ))}
                      </ul>
                      {row.status === 'awaiting_bank' && <BankPayment row={row} reload={reload} />}
                      {['awaiting_bank', 'payment_created'].includes(row.status) && (
                        <button
                          className="button small secondary"
                          onClick={async () => {
                            if (
                              !window.confirm(
                                'Cancel this unpaid booking and release its booth? Razorpay payment status will be checked first.',
                              )
                            )
                              return;
                            try {
                              await api(`/admin/service-provider/bookings/${row.id}/cancel`, {
                                method: 'POST',
                              });
                              await reload();
                            } catch (failure) {
                              setError(failure.message);
                            }
                          }}
                        >
                          Cancel unpaid booking
                        </button>
                      )}
                      {row.status === 'payment_review' && (
                        <p role="alert">
                          A payment was captured after the booth allocation changed. Reconcile it with
                          Razorpay before promising a booth.
                        </p>
                      )}
                    </DetailsPopup>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {!data.bookings.length && <p>No booth bookings yet.</p>}
      <h2>Exhibitor checklist submissions</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Company</th>

              <th>Details and files</th>
            </tr>
          </thead>
          <tbody>
            {data.submissions.map((row) => (
              <tr key={row.id}>
                <td>{new Date(row.created_at).toLocaleString()}</td>
                <td>{row.company}</td>

                <td>
                  <DetailsPopup title={`Exhibitor submission: ${row.company}`}>
                    <Fields
                      values={[
                        ['Reference', row.public_id],
                        ['Contact', row.full_name],

                        ['Phone', row.phone],

                        ['Company profile', parse(row.details).company_profile],
                        ['Pass names', parse(row.details).pass_names.join('\n')],
                        ['Power required', parse(row.details).needs_power],
                        ['Screen required', parse(row.details).needs_screen],
                        ['Additional requirements', parse(row.details).notes],
                      ]}
                    />
                  </DetailsPopup>
                  <DetailsPopup title={`Download exhibitor files: ${row.company}`} label="Download files">
                    <h3>Submitted files</h3>
                    <ul>
                      {Object.entries(parse(row.files)).map(([field, file]) => (
                        <li key={field}>
                          <a
                            href={`/api/admin/service-provider/submissions/${row.id}/files/${field}`}
                            download
                          >
                            Download{' '}
                            {{
                              logo_pdf: 'Logo PDF',
                              logo_png: 'Logo PNG',
                              owner_photo: 'Owner PNG',
                              backdrop_pdf: 'Backdrop PDF',
                              catalogue_ad: 'Catalogue ad',
                              social_artwork: 'Social network artwork',
                            }[field] || field.replaceAll('_', ' ')}{' '}
                            — {file.name}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </DetailsPopup>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!data.submissions.length && <p>No exhibitor checklist submissions yet.</p>}
    </section>
  );
}
