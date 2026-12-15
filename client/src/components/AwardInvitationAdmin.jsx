import { useEffect, useState } from 'react';
import { api } from '../api.js';

const endpoint = '/admin/awards/invitations';

export default function AwardInvitationAdmin() {
  const [invitations, setInvitations] = useState([]);
  const [url, setUrl] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api(endpoint)
      .then((rows) => {
        if (active) setInvitations(rows);
      })
      .catch((error) => {
        if (active) setMessage(error.message);
      });
    return () => {
      active = false;
    };
  }, []);

  async function create(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = data.get('email');
    setBusy(true);
    setMessage('');
    setUrl('');
    try {
      const result = await api(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          email,
          fee_waived: data.get('fee_waived') === 'on',
          waiver_reason: data.get('waiver_reason'),
        }),
      });
      setUrl(result.url);
      form.reset();
      setInvitations(await api(endpoint));
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id) {
    setBusy(true);
    setMessage('');
    try {
      await api(`${endpoint}/${id}/revoke`, { method: 'POST' });
      setUrl('');
      setInvitations(await api(endpoint));
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-card">
      <h2>Awards invitations</h2>
      <p>
        In Invite only mode, each invitation is valid for seven days and allows one application. Copy the link
        when you create it.
      </p>
      <form onSubmit={create}>
        <label>
          Recipient email <input name="email" type="email" maxLength={255} required />
        </label>
        <label>
          <input name="fee_waived" type="checkbox" /> Waive registration fee
        </label>
        <label>
          Waiver reason (required for free registration)
          <input name="waiver_reason" maxLength={500} />
        </label>
        <p>A fee waiver applies only to this verified recipient and one application for the current event.</p>
        <button disabled={busy}>Create invitation</button>
      </form>
      {url && (
        <div>
          <label>
            Private invitation link <input readOnly value={url} onFocus={(event) => event.target.select()} />
          </label>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url);
                setMessage('Invitation link copied.');
              } catch {
                setMessage('Select and copy the invitation link above.');
              }
            }}
          >
            Copy link
          </button>
        </div>
      )}
      {message && <p role="status">{message}</p>}
      {invitations.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Email</th>
                <th>Event year</th>
                <th>Registration fee</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {invitations.map((invite) => (
                <tr key={invite.id}>
                  <td>{invite.email}</td>
                  <td>{invite.event_year}</td>
                  <td>{invite.fee_waived ? `Waived: ${invite.waiver_reason}` : 'Standard fee'}</td>
                  <td>
                    {invite.revoked_at
                      ? 'Revoked'
                      : invite.expired
                        ? 'Expired'
                        : invite.application_id
                          ? 'Used'
                          : 'Active'}
                  </td>
                  <td>
                    {!invite.revoked_at && !invite.expired && (
                      <button type="button" disabled={busy} onClick={() => revoke(invite.id)}>
                        Revoke link
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
