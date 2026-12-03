export function validateManualRegistration(body, product) {
  const text = (key, max = 255) =>
    String(body[key] || '')
      .trim()
      .slice(0, max);
  const fail = (message) => {
    throw Object.assign(new Error(message), { status: 422 });
  };
  const emailValid = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  if (
    !product ||
    product.kind !== 'delegate_pass' ||
    !product.is_active ||
    Number(product.sale_price_paise) <= 0
  )
    fail('Select an active paid delegate pass.');
  const quantity = Number(body.quantity);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20)
    fail('Quantity must be between 1 and 20.');
  const method = text('payment_method', 30);
  if (!['neft', 'rtgs', 'bank_transfer', 'cash', 'cheque', 'upi', 'other'].includes(method))
    fail('Select a payment method.');
  const reference = text('payment_reference', 190);
  if (!reference) fail('Enter a UTR, receipt number or payment reference.');
  const paidAt = new Date(body.paid_at);
  if (!Number.isFinite(paidAt.getTime()) || paidAt.getTime() > Date.now() + 300000)
    fail('Enter a valid payment date.');
  const customerName = text('customer_name'),
    company = text('company'),
    email = text('email').toLowerCase(),
    phone = text('phone', 40),
    address = text('billing_address', 2000);
  if (!customerName || !company || !emailValid(email) || !phone || !address)
    fail('Complete all customer and billing details.');
  const hasOverride =
    body.unit_price_override !== undefined &&
    body.unit_price_override !== null &&
    body.unit_price_override !== '';
  const overrideReason = text('price_override_reason', 500);
  let unitPrice = Number(product.sale_price_paise);
  if (hasOverride) {
    const value = String(body.unit_price_override);
    if (!/^\d+(?:\.\d{1,2})?$/.test(value))
      fail('Enter a valid agreed price in rupees, with up to two decimals.');
    unitPrice = Math.round(Number(value) * 100);
    if (!Number.isSafeInteger(unitPrice) || unitPrice <= 0 || unitPrice > 1000000000)
      fail('Agreed price must be greater than zero and no more than ₹1,00,00,000.');
    if (!overrideReason) fail('Enter a reason for the agreed price override.');
  }
  const subtotal = unitPrice * quantity;
  const tax = Math.round((subtotal * Number(product.tax_rate)) / 100);
  const total = subtotal + tax;
  if (
    !/^\d+(?:\.\d{1,2})?$/.test(String(body.amount_received)) ||
    Math.round(Number(body.amount_received) * 100) !== total
  )
    fail('Amount received must equal the full total including GST.');
  const capacity = Number(product.member_count) * quantity;
  if (!Array.isArray(body.attendees) || body.attendees.length !== capacity)
    fail(`Enter all ${capacity} attendee details.`);
  const attendees = body.attendees.map((item, index) => {
    const full_name = String(item.full_name || '')
        .trim()
        .slice(0, 255),
      email = String(item.email || '')
        .trim()
        .toLowerCase()
        .slice(0, 255),
      phone = String(item.phone || '')
        .trim()
        .slice(0, 40);
    if (!full_name || !emailValid(email) || !phone) fail(`Complete attendee ${index + 1} details.`);
    return { full_name, email, phone };
  });
  if (body.confirmed !== true) fail('Confirm that the payment has been received.');
  return {
    quantity,
    method,
    reference,
    paidAt,
    customerName,
    company,
    email,
    phone,
    address,
    unitPrice,
    priceOverride: hasOverride
      ? {
          current_unit_price_paise: Number(product.sale_price_paise),
          agreed_unit_price_paise: unitPrice,
          reason: overrideReason,
        }
      : null,
    subtotal,
    tax,
    total,
    attendees,
    gstin: text('gstin', 40),
    notes: [
      hasOverride
        ? `Admin agreed price: ₹${(unitPrice / 100).toFixed(2)} per pass unit before GST (current price ₹${(Number(product.sale_price_paise) / 100).toFixed(2)}). Reason: ${overrideReason}`
        : '',
      text('payment_notes', 2000),
    ]
      .filter(Boolean)
      .join('\n'),
  };
}
