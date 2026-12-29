import { useState } from 'react';
import { api } from '../api.js';
export default function OperationsAccount() {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token') || '';
  const [error, setError] = useState(''),
    [done, setDone] = useState(false),
    [busy, setBusy] = useState(false);
  return (
    <main className="admin-shell center">
      <section className="admin-card login-card">
        <p className="eyebrow">India Forum · Account access</p>
        <h1>{token ? 'Set your password' : 'Reset your password'}</h1>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {done ? (
          <p role="status">
            {token
              ? 'Your password has been set. Sign in using your account email.'
              : 'If an active account matches, an individual reset link will be emailed.'}{' '}
            <a href="/provider/">Service provider login</a> ·{' '}
            <a href="/admin/login">Staff / relationship manager login</a>
          </p>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const d = Object.fromEntries(new FormData(e.currentTarget));
              if (token && d.password !== d.confirm_password) {
                setError('Passwords do not match.');
                return;
              }
              setBusy(true);
              setError('');
              try {
                await api(`/ops/public/account/${token ? 'redeem' : 'request-reset'}`, {
                  method: 'POST',
                  body: JSON.stringify(token ? { token, password: d.password } : d),
                });
                setDone(true);
              } catch (err) {
                setError(err.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <fieldset disabled={busy}>
              {token ? (
                <>
                  <label>
                    New password
                    <input
                      name="password"
                      type="password"
                      minLength={12}
                      maxLength={72}
                      required
                      autoComplete="new-password"
                    />
                  </label>
                  <label>
                    Confirm password
                    <input
                      name="confirm_password"
                      type="password"
                      minLength={12}
                      maxLength={72}
                      required
                      autoComplete="new-password"
                    />
                  </label>
                </>
              ) : (
                <>
                  <label>
                    Account type
                    <select name="account_kind">
                      <option value="staff">Staff / Relationship manager</option>
                      <option value="provider">Service provider operator</option>
                    </select>
                  </label>
                  <label>
                    Account email
                    <input name="email" type="email" required autoComplete="username" />
                  </label>
                </>
              )}
              <button className="button">{token ? 'Set password' : 'Send reset link'}</button>
            </fieldset>
          </form>
        )}
      </section>
    </main>
  );
}
