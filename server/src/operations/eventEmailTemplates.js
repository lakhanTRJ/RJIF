import { eventDateKey } from './policy.js';
const clean = (value) =>
  String(value || '')
    .replace(/[\r\n]+/g, ' ')
    .trim();
export function eventMailIdentity(event) {
  const year = eventDateKey(new Date(event.starts_at), event.timezone).slice(0, 4);
  return {
    name:
      event.forum === 'south' ? `Retail Jeweller South Forum ${year}` : `Retail Jeweller India Forum ${year}`,
    short: event.forum === 'south' ? `RJSF ${year}` : `RJIF ${year}`,
  };
}
export function providerLoginEmail({ event, company, email, setupUrl, origin }) {
  const label = eventMailIdentity(event),
    base = origin.replace(/\/$/, '');
  return {
    subject: `${label.short}: Your service provider login details`,
    text: `Dear ${clean(company)} Team,

Your service provider account for the ${label.name} is ready.

Login details
- Login URL: ${base}/provider/
- Registered email: ${clean(email)}
- Event dashboard: ${base}/provider/operations/

Set your password
${setupUrl}

This link expires in 24 hours and can be used only once. If you already have a password, you can sign in directly.

Capturing retailer details at the Forum

1. Scan: Ask the retailer for their Forum pass and scan the QR code once. Their details will be saved to your account.
2. Add notes: Use the notes box to record what you discussed and any follow-up needed.
3. Follow up: Use the saved details and notes to continue the conversation after the event.

We encourage you to do this for every retailer you meet, so you leave with a complete record of your conversations.

Please keep your login credentials confidential. For any assistance, please contact Amit Lakhani rjsales@retailjewellerindia.com +91 91672 52613.

We look forward to welcoming you to the Forum.

Best regards,
Team Retail Jeweller India Forum`,
  };
}
export function delegateScanEmail({ event, name }) {
  const label = eventMailIdentity(event);
  return {
    subject: `${label.short}: Connecting with service providers at the exhibition`,
    text: `Dear ${clean(name) || 'Delegate'},

We look forward to welcoming you to the ${label.name}.

This year, we are introducing a simple way to stay in touch with the companies you meet at the service provider exhibition.

How it works

1. Keep your digital or physical Forum pass handy when you visit the exhibition.
2. When you would like to share your details with a service provider, let them scan the QR code on your pass.
3. They will receive your name, company name and contact number, so you can both take the conversation forward after the event.

One quick scan per service provider is all it takes. There is nothing to download or fill in.

For any assistance, please contact Shareena Khan shareena.khan@theretailjeweller.com +91 88283 34183.

Best regards,
Team Retail Jeweller India Forum`,
  };
}
