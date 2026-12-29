// Application logs retain route shape, never private credentials or search query values.
export function safeRequestPath(value) {
  let path = String(value || '/').split(/[?#]/, 1)[0];
  path = path.replace(
    /(\/(?:orders|passes|account-access|activation|activate|reset-password|feedback-links)\/)[^/]+/gi,
    '$1[private]',
  );
  path = path.replace(/\/[^/]*(?:%40|@)[^/]*/gi, '/[private]');
  path = path.replace(/\/[^/]{80,}/g, '/[private]');
  return path.slice(0, 500);
}
