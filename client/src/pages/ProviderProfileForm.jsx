import { useEffect, useState } from 'react';
import { api } from '../api.js';
import './provider-profile-form.css';
const groups = [
  {
    title: 'Contact details',
    fields: [
      ['contact_person', 'Contact person'],
      ['designation', 'Designation'],
      ['email', 'Email address', 'email'],
      ['mobile', 'Mobile number', 'tel'],
      ['whatsapp', 'WhatsApp number', 'tel'],
      ['website', 'Website URL', 'url'],
    ],
  },
  {
    title: 'Company profile',
    fields: [
      ['description', 'Company description', 'textarea'],
      ['address', 'Company address', 'textarea'],
      ['service_categories', 'Service categories'],
      ['products_services', 'Products and services offered', 'textarea'],
      ['social_links', 'Social media links', 'textarea'],
    ],
  },
];
export default function ProviderProfileForm() {
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token') || '');
  const [data, setData] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState(false);
  useEffect(() => {
    let active = true;
    if (!token) {
      setError('Open the private form link shared by the organiser.');
      return;
    }
    api('/ops/public/provider-profile/view', { method: 'POST', body: JSON.stringify({ token }) })
      .then((result) => {
        if (active) setData(result);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [token]);
  return (
    <main className="provider-profile-page">
      <div className="provider-profile-brand">
        {data?.logo_url ? (
          <img src={data.logo_url} alt="Retail Jeweller India Forum" />
        ) : (
          <strong>Retail Jeweller India Forum</strong>
        )}
      </div>
      <article className="provider-profile-card">
        <header>
          <p className="provider-profile-kicker">Service provider profile</p>
          <h1>{done ? 'Thank you for submitting' : data?.company_name || 'Your company profile'}</h1>
          <p>
            {done
              ? 'Your details have been sent to the event team for review.'
              : data?.event_name || 'Complete your company details for the event.'}
          </p>
        </header>
        {error && (
          <p className="provider-profile-error" role="alert">
            {error}
          </p>
        )}
        {!data && !error && <p role="status">Loading your form...</p>}
        {data && !done && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError('');
              try {
                await api('/ops/public/provider-profile/submit', {
                  method: 'POST',
                  body: JSON.stringify({ token, details: Object.fromEntries(new FormData(e.currentTarget)) }),
                });
                setDone(true);
              } catch (err) {
                setError(err.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="provider-profile-assignment">
              <div>
                <small>Company</small>
                <strong>{data.company_name}</strong>
              </div>
              <div>
                <small>Assigned booth</small>
                <strong>{data.booths.join(', ') || 'To be confirmed'}</strong>
              </div>
            </div>
            <fieldset disabled={busy}>
              {groups.map((group) => (
                <section key={group.title}>
                  <h2>
                    {group.title}
                    <span>Optional</span>
                  </h2>
                  <div className="provider-profile-fields">
                    {group.fields.map(([name, label, type]) => (
                      <label key={name} className={type === 'textarea' ? 'wide' : ''}>
                        {label}
                        {type === 'textarea' ? (
                          <textarea
                            name={name}
                            rows={3}
                            defaultValue={data.details[name] || ''}
                            maxLength={['description', 'products_services'].includes(name) ? 8000 : 2000}
                          />
                        ) : (
                          <input
                            name={name}
                            type={type || 'text'}
                            defaultValue={data.details[name] || ''}
                            maxLength={2000}
                          />
                        )}
                      </label>
                    ))}
                  </div>
                </section>
              ))}
              <footer>
                <p>Submitted details will be reviewed by the organiser.</p>
                <button type="submit" disabled={busy}>
                  {busy ? 'Submitting...' : 'Submit profile'}
                </button>
              </footer>
            </fieldset>
          </form>
        )}
        {done && (
          <div className="provider-profile-success" role="status">
            Profile submitted successfully. You can close this page.
          </div>
        )}
      </article>
      <p className="provider-profile-page-footer">Retail Jeweller India Forum</p>
    </main>
  );
}
