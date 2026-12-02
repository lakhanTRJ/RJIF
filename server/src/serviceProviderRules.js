import fs from 'node:fs';

export const serviceBooths = JSON.parse(
  fs.readFileSync(new URL('./serviceBooths.json', import.meta.url), 'utf8'),
);
export const serviceAddons = {
  dive: { name: 'Retail DIVE (2 ads)', price: 3000000 },
  mag: { name: 'Retail Jeweller magazine, full page', price: 6000000 },
  web: { name: 'Website banner (1 month)', price: 5000000 },
  social: { name: 'Social media post', price: 1500000 },
};
export const serviceFileTypes = {
  backdrop_pdf: ['application/pdf'],
  social_artwork: ['image/png', 'image/jpeg'],
  catalogue_ad: ['image/png'],
  owner_photo: ['image/png'],
  logo_pdf: ['application/pdf'],
  logo_png: ['image/png'],
};
export const serviceError = (message, status = 422) => Object.assign(new Error(message), { status });
const text = (value, length = 255) =>
  String(value || '')
    .trim()
    .slice(0, length);
export function serviceContact(input, { checklist = false } = {}) {
  const row = {
    company: text(input.company),
    full_name: text(input.full_name),
    email: checklist ? '' : text(input.email).toLowerCase(),
    phone: text(input.phone, 40),
    gstin: checklist ? '' : text(input.gstin, 40).toUpperCase(),
  };
  if (
    !row.company ||
    !row.full_name ||
    (!checklist && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) ||
    !/^\+?[\d\s()-]{8,25}$/.test(row.phone)
  )
    throw serviceError('Company, contact name, valid email and mobile number are required.');
  if (row.gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[A-Z0-9]$/.test(row.gstin))
    throw serviceError('Enter a valid 15-character GSTIN, or leave it blank.');
  return row;
}
export function serviceBooking(input, booth) {
  const contact = serviceContact(input);
  if (!booth || !['blue', 'green'].includes(booth.tier))
    throw serviceError('This booth is not available for online booking.');
  if (!['bank', 'razorpay'].includes(input.payment_method))
    throw serviceError('Choose bank transfer or Pay by Razorpay.');
  if (
    !Array.isArray(input.addons) ||
    input.addons.length > 4 ||
    new Set(input.addons).size !== input.addons.length ||
    input.addons.some((id) => !serviceAddons[id])
  )
    throw serviceError(
      'Choose valid priced advertising options. For tabloid advertising, contact the organiser for a quote.',
    );
  const addons = input.addons.map((id) => ({ id, ...serviceAddons[id] }));
  const subtotal =
    Number(booth.price_paise ?? (booth.tier === 'green' ? 15000000 : 7500000)) +
    addons.reduce((sum, item) => sum + item.price, 0);
  const tax = Math.round((subtotal * 18) / 100);
  if (!/^[a-zA-Z0-9-]{16,64}$/.test(input.idempotency_key || ''))
    throw serviceError('Refresh this page and try again.');
  return {
    ...contact,
    addons,
    subtotal,
    tax,
    total: subtotal + tax,
    payment_method: input.payment_method,
    idempotency_key: input.idempotency_key,
  };
}
export function serviceChecklist(input) {
  const contact = serviceContact(input, { checklist: true });
  const profile = text(input.company_profile, 3000);
  if (!profile || profile.split(/\s+/).length > 150)
    throw serviceError('Company profile is required and must be no more than 150 words.');
  const passNames = text(input.pass_names, 1000)
    .split(/\r?\n/)
    .map((name) => name.trim())
    .filter(Boolean);
  if (passNames.length < 1 || passNames.length > 3)
    throw serviceError('Enter up to three exhibitor pass names, one per line.');
  if (!['yes', 'no'].includes(input.needs_power) || !['yes', 'no'].includes(input.needs_screen))
    throw serviceError('Specify whether you need power and a screen.');
  return {
    ...contact,
    booth_code: null,
    details: {
      company_profile: profile,
      pass_names: passNames,
      needs_power: input.needs_power,
      needs_screen: input.needs_screen,
      notes: text(input.notes, 2000),
    },
  };
}

export function boothStatusAfterEdit(booth, companyName) {
  if (String(companyName || '').trim()) return 'booked';
  if (booth.active_booking_id) return booth.status;
  return ['orange', 'purple'].includes(booth.tier) ? 'sponsor' : 'available';
}
