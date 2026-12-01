import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useForumVisibility } from '../ForumVisibility.jsx';
export default function ForumVisibilitySettings() {
  const [visible, setVisible] = useState(false),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const { refresh } = useForumVisibility();
  useEffect(() => {
    api('/admin/forum-visibility')
      .then((data) => {
        setVisible(data.south_forum_visible);
        setLoading(false);
      })
      .catch((error) => setMessage(error.message));
  }, []);
  return (
    <article className="admin-card">
      <h2>Forum visibility</h2>
      <label className="check">
        <input
          type="checkbox"
          checked={visible}
          disabled={loading || busy}
          onChange={(event) => setVisible(event.target.checked)}
        />{' '}
        Show South Forum on the public website
      </label>
      <p>
        Hide South Forum when no event is planned. Content remains available in admin. Public links, pages and
        new bookings are hidden until you enable it again.
      </p>
      {message && <p role="status">{message}</p>}
      <button
        className="button small"
        disabled={loading || busy}
        onClick={async () => {
          setBusy(true);
          setMessage('');
          try {
            await api('/admin/forum-visibility', {
              method: 'PUT',
              body: JSON.stringify({ south_forum_visible: visible }),
            });
            await refresh();
            setMessage('Forum visibility saved.');
          } catch (error) {
            setMessage(error.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Saving…' : 'Save forum visibility'}
      </button>
    </article>
  );
}
