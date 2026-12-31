import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { SiteHeader, Footer } from '../../components/reference/ReferenceShared.jsx';

function DelegatePass({ path }) {
  const token = new URLSearchParams(window.location.search).get('token');
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    api(`/public/passes/${encodeURIComponent(token || '')}`)
      .then((pass) => {
        if (pass.operations_pass_url) window.location.replace(pass.operations_pass_url);
        else setState({ pass });
      })
      .catch((error) => setState({ error: error.message }));
  }, [token]);
  return (
    <div className="reference-site checkout-page">
      <SiteHeader path={path} />
      <main className="pass-view">
        {state.loading ? (
          <div className="status">Loading pass…</div>
        ) : state.error ? (
          <div className="empty-cart">
            <h2>Pass unavailable</h2>
            <p>{state.error}</p>
          </div>
        ) : (
          <article className="digital-pass">
            <header className={state.pass.forum === 'south' ? '' : 'pass-logo-header'}>
              {state.pass.forum === 'south' ? (
                <p>Retail Jeweller South Forum</p>
              ) : (
                <img
                  className="pass-forum-logo"
                  src="/reference/2027/india-forum-pass-logo.png"
                  alt="13th Retail Jeweller India Forum 2027"
                />
              )}
              <b>{`${state.pass.pass_label || 'Delegate'} PASS`.toUpperCase()}</b>
            </header>
            <h1>{state.pass.full_name || 'Delegate'}</h1>
            <p>{state.pass.company}</p>
            <img src={`/api/public/passes/${encodeURIComponent(token)}/qr.svg`} alt="Event entry QR code" />
            <code>{state.pass.pass_number}</code>
            <strong className={`pass-state ${state.pass.status}`}>
              {state.pass.status.replace('_', ' ')}
            </strong>
            <a className="ref-button" href={`/api/public/passes/${encodeURIComponent(token)}/pdf`}>
              Download PDF pass
            </a>
            <div className="pass-footer-band">
              <a href="https://retailjewellerindiaforum.com/">retailjewellerindiaforum.com</a>
              <p>{state.pass.event_date}</p>
              <p>{state.pass.event_location}</p>
            </div>
          </article>
        )}
      </main>
      <Footer />
    </div>
  );
}

export default DelegatePass;
