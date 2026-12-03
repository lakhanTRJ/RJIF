export function assertLeadPass(pass, provider, consent) {
  const fail = (message) => {
    throw Object.assign(new Error(message), { status: 422 });
  };
  if (consent !== true) fail('Ask the visitor for permission and confirm consent before scanning.');
  if (!pass || !['active', 'checked_in'].includes(pass.status) || pass.order_status !== 'paid')
    fail('This delegate pass is invalid, cancelled or unpaid.');
  const match = /^RJIF-(20\d{2})-/.exec(pass.pass_number || '');
  if (pass.forum !== 'india' || !match || Number(match[1]) !== Number(provider.event_year))
    fail('This pass is for a different forum or event year.');
  return {
    full_name: pass.full_name || '',
    company: pass.company || '',
    email: pass.email || '',
    phone: pass.phone || '',
  };
}
