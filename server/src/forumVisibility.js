import { query } from './db.js';
export { isSouthForumPath } from '../../client/src/forumVisibility.js';
export async function southForumVisible() {
  const [row] = await query('SELECT south_forum_visible FROM website_settings WHERE id=1');
  return Number(row?.south_forum_visible) === 1;
}
