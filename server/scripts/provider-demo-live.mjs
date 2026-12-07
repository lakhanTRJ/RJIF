import crypto from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
const base = path.resolve(process.cwd());
const require = createRequire(path.join(base, 'package.json'));
const bcrypt = require('bcryptjs');
const { pool } = await import(pathToFileURL(path.join(base, 'src/db.js')).href);
const { passToken, sha256 } = await import(pathToFileURL(path.join(base, 'src/passService.js')).href);
const { config } = await import(pathToFileURL(path.join(base, 'src/config.js')).href);
const mode = process.argv[2];
if (!['--create', '--disable'].includes(mode))
  throw new Error('Use --create or --disable. Run from the server directory.');
const email = 'demo-provider@rjif-demo.invalid',
  company = 'DEMO — Service Provider',
  booth = 'DEMO-2027',
  code = 'provider-live-demo-2027',
  policy = 'provider-demo-only-v1',
  year = 2027,
  key = sha256(company.toLowerCase());
const db = await pool.getConnection();
try {
  await db.beginTransaction();
  const [[account]] = await db.execute('SELECT * FROM provider_accounts WHERE email=? FOR UPDATE', [email]);
  if (account && (account.booth_code !== booth || account.company_key !== key))
    throw new Error('Demo email is already assigned to another allocation. Nothing changed.');
  const [[product]] = await db.execute('SELECT * FROM commerce_products WHERE code=? FOR UPDATE', [code]);
  if (
    product &&
    (product.name !== 'DEMO — Sample delegate pass' ||
      Number(product.sale_price_paise) !== 0 ||
      product.forum !== 'india')
  )
    throw new Error('Product code conflict. Nothing changed.');
  if (mode === '--disable') {
    if (account)
      await db.execute('UPDATE provider_accounts SET is_active=0,auth_version=auth_version+1 WHERE id=?', [
        account.id,
      ]);
    if (product) {
      await db.execute(
        "UPDATE digital_passes dp JOIN commerce_orders o ON o.id=dp.order_id SET dp.status='cancelled' WHERE o.product_id=? AND o.policy_version=?",
        [product.id, policy],
      );
      await db.execute(
        "UPDATE commerce_orders SET status='cancelled' WHERE product_id=? AND policy_version=?",
        [product.id, policy],
      );
    }
    await db.commit();
    console.log('Demo login disabled and sample passes cancelled. Real registrations were not changed.');
  } else {
    const [[existingBooth]] = await db.execute(
      'SELECT allocation_name,event_year FROM service_booths WHERE code=? FOR UPDATE',
      [booth],
    );
    if (
      existingBooth &&
      (existingBooth.allocation_name !== company || Number(existingBooth.event_year) !== year)
    )
      throw new Error('Demo booth code conflict. Nothing changed.');
    if (!existingBooth)
      await db.execute(
        "INSERT INTO service_booths (code,event_year,tier,allocation_name,status) VALUES (?,?,'blue',?,'booked')",
        [booth, year, company],
      );
    const password = crypto.randomBytes(18).toString('base64url');
    if (account)
      await db.execute(
        'UPDATE provider_accounts SET password_hash=?,is_active=1,auth_version=auth_version+1 WHERE id=?',
        [await bcrypt.hash(password, 12), account.id],
      );
    else
      await db.execute(
        'INSERT INTO provider_accounts (email,password_hash,booth_code,event_year,company_name,company_key) VALUES (?,?,?,?,?,?)',
        [email, await bcrypt.hash(password, 12), booth, year, company, key],
      );
    let productId = product?.id;
    if (!productId) {
      const [r] = await db.execute(
        "INSERT INTO commerce_products (code,kind,forum,name,sale_price_paise,tax_rate,is_active) VALUES (?,'delegate_pass','india','DEMO — Sample delegate pass',0,0,0)",
        [code],
      );
      productId = r.insertId;
    }
    // Reuse only an explicitly labelled demo order and pass, never a real customer's record.
    let [[order]] = await db.execute(
      'SELECT id FROM commerce_orders WHERE product_id=? AND policy_version=? ORDER BY id LIMIT 1',
      [productId, policy],
    );
    if (!order) {
      const [r] = await db.execute(
        "INSERT INTO commerce_orders (public_id,product_id,subtotal_paise,tax_paise,total_paise,customer_name,company,email,phone,billing_address,status,consented_at,paid_at,policy_version,payment_method,payment_notes) VALUES (?,?,0,0,0,'DEMO Visitor','DEMO Jewellery Company','visitor@rjif-demo.invalid','0000000000','DEMO — not a real address','paid',NOW(),NOW(),?,'demo','Free synthetic demo. No funds received; no email or payment gateway call.')",
        [crypto.randomUUID(), productId, policy],
      );
      order = { id: r.insertId };
    } else
      await db.execute("UPDATE commerce_orders SET status='paid' WHERE id=? AND policy_version=?", [
        order.id,
        policy,
      ]);
    let [[attendee]] = await db.execute(
      'SELECT id FROM order_attendees WHERE order_id=? AND attendee_number=1',
      [order.id],
    );
    if (!attendee) {
      const [r] = await db.execute(
        "INSERT INTO order_attendees (order_id,attendee_number,full_name,email,phone) VALUES (?,1,'DEMO Visitor','visitor@rjif-demo.invalid','0000000000')",
        [order.id],
      );
      attendee = { id: r.insertId };
    }
    let [[pass]] = await db.execute(
      'SELECT id,pass_number FROM digital_passes WHERE order_id=? AND attendee_id=? LIMIT 1',
      [order.id, attendee.id],
    );
    if (!pass) {
      const number = `RJIF-${year}-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
      const [r] = await db.execute(
        'INSERT INTO digital_passes (order_id,attendee_id,pass_number,qr_token_hash) VALUES (?,?,?,?)',
        [order.id, attendee.id, number, sha256(passToken(number))],
      );
      pass = { id: r.insertId, pass_number: number };
    } else
      await db.execute("UPDATE digital_passes SET status='active',checked_in_at=NULL WHERE id=?", [pass.id]);
    await db.commit();
    const origin = config.publicOrigin.replace(/\/$/, '');
    console.log('DEMO READY — keep the password private.');
    console.log('Provider login: ' + origin + '/provider/');
    console.log('Email: ' + email);
    console.log('Password: ' + password);
    console.log('Sample Pass ID: ' + pass.pass_number);
    console.log(
      'Sample delegate QR page: ' +
        origin +
        '/delegate-pass/?token=' +
        encodeURIComponent(passToken(pass.pass_number)),
    );
    console.log(
      'Sample pass PDF: ' +
        origin +
        '/api/public/passes/' +
        encodeURIComponent(passToken(pass.pass_number)) +
        '/pdf',
    );
    console.log(
      'One clearly labelled free DEMO registration appears in admin. No real customer data, emails or payments were used.',
    );
  }
} catch (e) {
  await db.rollback();
  console.error(e.message);
  process.exitCode = 1;
} finally {
  db.release();
  await pool.end();
}
