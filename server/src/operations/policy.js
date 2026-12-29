export const operationRoles = new Set(['administrator', 'relationship_manager', 'event_staff']);
export const operationError = (status, message) => Object.assign(new Error(message), { status });
export function requireOperationRole(actor, roles) {
  if (!actor?.id || !actor.is_active) throw operationError(401, 'Please log in again.');
  if (!operationRoles.has(actor.role) || !roles.includes(actor.role))
    throw operationError(403, 'You do not have permission for this operation.');
}
export function eventDateKey(value, timezone) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value);
  const part = (type) => parts.find((item) => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
export function editionInput(input) {
  const text = (key, max) => {
    if (typeof input[key] !== 'string' || !input[key].trim() || input[key].trim().length > max)
      throw operationError(422, `Enter a valid ${key}.`);
    return input[key].trim();
  };
  const forum = text('forum', 10),
    edition_key = text('edition_key', 80),
    name = text('name', 255),
    venue = text('venue', 500),
    timezone = text('timezone', 100);
  if (!['india', 'south'].includes(forum) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(edition_key))
    throw operationError(422, 'Choose a valid forum and edition key.');
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format();
  } catch {
    throw operationError(422, 'Enter a valid event timezone.');
  }
  const date = (key) => {
    const value = input[key];
    const match =
      typeof value === 'string' &&
      /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
    if (!match || !Number.isFinite(Date.parse(value)))
      throw operationError(422, `Enter ${key} as an ISO timestamp with an explicit timezone offset.`);
    const calendar = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    if (
      calendar.getUTCFullYear() !== Number(match[1]) ||
      calendar.getUTCMonth() + 1 !== Number(match[2]) ||
      calendar.getUTCDate() !== Number(match[3]) ||
      Number(match[4]) > 23 ||
      Number(match[5]) > 59 ||
      Number(match[6] || 0) > 59
    )
      throw operationError(422, `Enter a real calendar date for ${key}.`);
    return new Date(value);
  };
  const starts_at = date('starts_at'),
    ends_at = date('ends_at');
  if (ends_at <= starts_at) throw operationError(422, 'The event end must be after its start.');
  if (input.ops_enabled === true || (input.status && input.status !== 'draft'))
    throw operationError(
      409,
      'Create this edition as a draft. Activation requires the completed operational readiness checks.',
    );
  return { forum, edition_key, name, venue, timezone, starts_at, ends_at };
}
