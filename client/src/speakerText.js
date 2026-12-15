export function speakerText(value = '') {
  return String(value || '').replace(/[\u{1D400}-\u{1D7FF}]/gu, (character) => character.normalize('NFKC'));
}

export function sortSpeakers(speakers) {
  return [...speakers].sort(
    (a, b) =>
      speakerText(a.name)
        .trim()
        .localeCompare(speakerText(b.name).trim(), 'en', { sensitivity: 'base', numeric: true }) ||
      Number(a.id || 0) - Number(b.id || 0),
  );
}
