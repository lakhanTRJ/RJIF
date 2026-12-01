export function isSouthForumPath(path) {
  const normalized =
    String(path || '')
      .split(/[?#]/)[0]
      .replace(/\/+$/, '') || '/';
  return [
    '/conference-south',
    '/exhibition-south',
    '/south-forum-speakers',
    '/previous-edition-highlights-south',
    '/felicitation',
  ].includes(normalized);
}
