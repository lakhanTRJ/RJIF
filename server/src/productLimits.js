export function optionalProductLimit(value, label = 'Limit') {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1 || number > 2147483647) {
    throw Object.assign(
      new Error(`${label} must be a positive whole number, or leave it blank for no limit.`),
      { status: 422 },
    );
  }
  return number;
}

export function requirePositiveAwardFee(kind, price) {
  if (kind === 'award_fee' && (!Number.isSafeInteger(price) || price <= 0))
    throw Object.assign(
      new Error(
        'The standard awards fee must be greater than zero. Free registrations for selected companies require a separate fee waiver.',
      ),
      { status: 422 },
    );
}
