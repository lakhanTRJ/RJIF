import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import './relationship-manager.css';

export default function AdminLogin({ title = 'Administrator login' }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const isRM = title === 'Relationship manager login';
  const navigate = useNavigate();
  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    const data = new FormData(event.currentTarget);
    try {
      const session = await api('/admin/login', {
        method: 'POST',
        body: JSON.stringify(Object.fromEntries(data)),
      });
      navigate(
        session.role === 'relationship_manager'
          ? '/relationship-manager'
          : session.role === 'event_staff'
            ? session.features?.eventOperations
              ? '/gate/'
              : '/admin/check-in'
            : session.role === 'article_publisher'
              ? '/admin/articles'
              : '/admin/home',
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className={isRM ? 'rm-login' : 'admin-shell center'}>
      <form className={isRM ? 'rm-login-card' : 'admin-card login-card'} onSubmit={submit}>
        {isRM && (
          <>
            <img
              className="rm-logo"
              src="/reference/2027/india-forum-pass-logo.png"
              alt="Retail Jeweller India Forum"
            />
            <p className="rm-kicker">EVENT TEAM ACCESS</p>
          </>
        )}
        {!isRM && <p className="eyebrow">Team access</p>}
        <h1>{isRM ? 'Welcome back' : title}</h1>
        {isRM && (
          <p className="rm-muted">
            Sign in to your relationship manager workspace to support your delegates throughout the event.
          </p>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <label>
            Email
            <input name="email" type="email" autoComplete="username" required />
          </label>
          <label>
            Password
            <input
              name="password"
              type={isRM && visible ? 'text' : 'password'}
              autoComplete="current-password"
              required
            />
          </label>
          {isRM && (
            <div className="rm-login-options">
              <button
                type="button"
                className="rm-text-button"
                aria-pressed={visible}
                onClick={() => setVisible((v) => !v)}
              >
                {visible ? 'Hide password' : 'Show password'}
              </button>
              <a href="/activate-account/">Forgot password?</a>
            </div>
          )}
          <button className="button" type="submit" disabled={busy}>
            {busy ? 'Signing in...' : isRM ? 'Sign in to workspace' : 'Log in'}
          </button>
        </fieldset>
        {isRM && <p className="rm-login-foot">Use the email address assigned by the event organiser.</p>}
      </form>
    </main>
  );
}
