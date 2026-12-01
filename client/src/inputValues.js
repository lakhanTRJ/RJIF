export function numberInputValue(value) {
  return String(value).trim() === '' ? '' : Number(value);
}
