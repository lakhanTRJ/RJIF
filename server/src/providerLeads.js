import { config } from './config.js';
import { meetingChange, meetingsFor, saveMeetingFeedback } from './providerMeetings.js';
import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import writeExcelFile from 'write-excel-file/node';
import { pool, query } from './db.js';
import { issueCsrf, requireCsrf } from './security.js';
import { getPassByToken } from './passService.js';
import { assertLeadPass } from './providerLeadRules.js';
const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res, next);
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
};
const fail = (message, status = 422) => {
  throw Object.assign(new Error(message), { status });
};
const loginLimit = rateLimit({ windowMs: 900000, limit: 8, standardHeaders: true, legacyHeaders: false });
const passwordLimit = rateLimit({ windowMs: 900000, limit: 8, standardHeaders: true, legacyHeaders: false });
const scanLimit = rateLimit({ windowMs: 60000, limit: 40, standardHeaders: true, legacyHeaders: false });
export const providerRouter = Router();
providerRouter.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
providerRouter.post(
  '/login',
  loginLimit,
  wrap(async (req, res) => {
    const email = String(req.body.email || '')
      .trim()
      .toLowerCase();
    const [user] = await query(
      'SELECT a.*,a.company_name AS company FROM provider_accounts a JOIN service_booths b ON b.code=a.booth_code WHERE a.email=? AND a.is_active=1',
      [email],
    );
    if (!user || !(await bcrypt.compare(String(req.body.password || '').slice(0, 200), user.password_hash)))
      fail('Invalid email or password.', 401);
    await new Promise((resolve, reject) => req.session.regenerate((e) => (e ? reject(e) : resolve())));
    req.session.providerId = user.id;
    req.session.providerVersion = user.auth_version;
    res.json({ csrfToken: issueCsrf(req) });
  }),
);
providerRouter.use(
  wrap(async (req, res, next) => {
    if (!req.session?.providerId) fail('Please log in.', 401);
    const [user] = await query(
      'SELECT a.id,a.email,a.booth_code,a.event_year,a.is_active,a.auth_version,a.company_key,a.company_name AS company,b.event_year AS booth_year,b.allocation_name AS booth_company FROM provider_accounts a JOIN service_booths b ON b.code=a.booth_code WHERE a.id=?',
      [req.session.providerId],
    );
    if (!user?.is_active || Number(user.auth_version) !== Number(req.session.providerVersion))
      fail('Please log in again.', 401);
    req.provider = user;
    next();
  }),
);
providerRouter.get(
  '/session',
  wrap(async (req, res) => {
    let operationsReady = false;
    if (config.eventOperationsEnabled) {
      const ready = await query(
        "SELECT m.id FROM ops_operator_memberships m JOIN ops_event_editions e ON e.id=m.event_id JOIN ops_booth_allocations b ON b.id=m.allocation_id AND b.event_id=m.event_id AND b.organisation_id=m.organisation_id JOIN ops_provider_profiles p ON p.event_id=m.event_id AND p.organisation_id=m.organisation_id WHERE m.account_id=? AND m.is_active=1 AND b.is_active=1 AND e.ops_enabled=1 AND e.status='open' AND (p.approval_status='approved' OR p.approved_details IS NOT NULL) LIMIT 1",
        [req.provider.id],
      );
      operationsReady = ready.length > 0;
    }
    res.json({
      ...req.provider,
      csrfToken: issueCsrf(req),
      eventOperations: config.eventOperationsEnabled,
      operationsReady,
    });
  }),
);
providerRouter.post('/logout', requireCsrf, (req, res, next) =>
  req.session.destroy((e) => (e ? next(e) : res.json({ ok: true }))),
);
providerRouter.post(
  '/password',
  requireCsrf,
  passwordLimit,
  wrap(async (req, res) => {
    const current = String(req.body.current_password || ''),
      password = String(req.body.new_password || '');
    if (password.length < 12 || Buffer.byteLength(password) > 72)
      fail('Use at least 12 characters (maximum 72 bytes) for the new password.');
    if (password !== req.body.confirm_password) fail('New passwords do not match.');
    if (current === password) fail('Choose a different new password.');
    const [account] = await query('SELECT password_hash FROM provider_accounts WHERE id=?', [
      req.provider.id,
    ]);
    if (
      !account ||
      Buffer.byteLength(current) > 72 ||
      !(await bcrypt.compare(current, account.password_hash))
    )
      fail('Current password is incorrect.');
    const result = await query(
      'UPDATE provider_accounts SET password_hash=?,auth_version=auth_version+1 WHERE id=? AND auth_version=? AND is_active=1',
      [await bcrypt.hash(password, 12), req.provider.id, req.provider.auth_version],
    );
    if (!result.affectedRows) fail('Your account changed. Please log in again.', 401);
    await new Promise((resolve, reject) => req.session.destroy((e) => (e ? reject(e) : resolve())));
    res.json({ ok: true });
  }),
);
const leadsFor = (user) =>
  query(
    'SELECT id,full_name,company,email,phone,notes,consented_at,last_scanned_at FROM provider_leads WHERE booth_code=? AND event_year=? AND company_key=? ORDER BY last_scanned_at DESC,id DESC',
    [user.booth_code, user.event_year, user.company_key],
  );
providerRouter.get(
  '/leads',
  wrap(async (req, res) => res.json(await leadsFor(req.provider))),
);
providerRouter.post(
  '/scan',
  requireCsrf,
  scanLimit,
  wrap(async (req, res) => {
    const manual = req.body.pass_number !== undefined;
    const passNumber = manual ? String(req.body.pass_number).trim().toUpperCase() : '';
    if (
      manual
        ? !/^RJIF-20\d{2}-[A-F0-9]{10}$/.test(passNumber)
        : typeof req.body.value !== 'string' || req.body.value.length > 2048
    )
      fail('Scan a valid QR code or enter the complete Pass ID printed below it.');
    if (
      Number(req.provider.booth_year) !== Number(req.provider.event_year) ||
      req.provider.booth_company?.trim().toLowerCase() !== req.provider.company?.trim().toLowerCase()
    )
      fail('Your booth allocation has changed. Contact the organiser.', 403);
    const pass = manual
      ? (
          await query(
            `SELECT dp.*,oa.full_name,oa.email,oa.phone,o.company,p.forum FROM digital_passes dp JOIN commerce_orders o ON o.id=dp.order_id JOIN commerce_products p ON p.id=o.product_id LEFT JOIN order_attendees oa ON oa.id=dp.attendee_id WHERE dp.pass_number=? LIMIT 1`,
            [passNumber],
          )
        )[0]
      : await getPassByToken(req.body.value);
    const [order] = pass ? await query('SELECT status FROM commerce_orders WHERE id=?', [pass.order_id]) : [];
    const contact = assertLeadPass(
      pass ? { ...pass, order_status: order?.status } : null,
      req.provider,
      req.body.consent,
    );
    const db = await pool.getConnection();
    try {
      res.json(
        await meetingChange(db, req.provider, {
          requestId: req.body.request_id,
          passId: pass.id,
          contact,
          captureOnly: req.body.capture_only === true,
        }),
      );
    } finally {
      db.release();
    }
  }),
);
providerRouter.get(
  '/meetings',
  wrap(async (req, res) => res.json(await meetingsFor(pool, req.provider))),
);
providerRouter.post(
  '/meetings/:id/end',
  requireCsrf,
  wrap(async (req, res) => {
    const db = await pool.getConnection();
    try {
      res.json(
        await meetingChange(db, req.provider, { requestId: req.body.request_id, meetingId: req.params.id }),
      );
    } finally {
      db.release();
    }
  }),
);
providerRouter.put(
  ['/meetings/:id/notes', '/meetings/:id/feedback'],
  requireCsrf,
  wrap(async (req, res) => {
    const db = await pool.getConnection();
    try {
      await saveMeetingFeedback(
        db,
        req.provider,
        req.params.id,
        req.body.notes ?? req.body.feedback,
        req.body.rating,
      );
      res.json({ ok: true });
    } finally {
      db.release();
    }
  }),
);
providerRouter.put(
  '/leads/:id',
  requireCsrf,
  wrap(async (req, res) => {
    const notes = String(req.body.notes || '').trim();
    if (notes.length > 2000) fail('Feedback must be within 2000 characters.');
    const result = await query(
      'UPDATE provider_leads SET notes=? WHERE id=? AND booth_code=? AND event_year=? AND company_key=?',
      [notes, req.params.id, req.provider.booth_code, req.provider.event_year, req.provider.company_key],
    );
    if (!result.affectedRows) fail('Lead not found.', 404);
    res.json({ ok: true });
  }),
);
async function sendLeadWorkbook(res, rows, user) {
  const cols = [
    'Name',
    'Company',
    'Email',
    'Mobile',
    'Retailer feedback',
    'Shared at (UTC)',
    'Last scan (UTC)',
  ];
  const clean = (v) =>
    String(v ?? '')
      .split('')
      .filter((c) => c.charCodeAt(0) >= 32 || [9, 10, 13].includes(c.charCodeAt(0)))
      .join('');
  const data = [
    cols.map((value) => ({ value, type: String, fontWeight: 'bold' })),
    ...rows.map((r) =>
      [
        r.full_name,
        r.company,
        r.email,
        r.phone,
        r.notes,
        r.consented_at?.toISOString(),
        r.last_scanned_at?.toISOString(),
      ].map((v) => ({ value: clean(v), type: String })),
    ),
  ];
  const file = await writeExcelFile(data).toBuffer();
  res
    .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    .attachment(`booth-${user.booth_code}-${user.event_year}-leads.xlsx`)
    .send(file);
}
providerRouter.get(
  '/leads.xlsx',
  wrap(async (req, res) => sendLeadWorkbook(res, await leadsFor(req.provider), req.provider)),
);
async function sendMeetingWorkbook(res, user) {
  const meetings = await meetingsFor(pool, user);
  const columns = [
    'Meeting ID',
    'Retailer',
    'Company',
    'Email',
    'Mobile',
    'Started at (UTC)',
    'Ended at (UTC)',
    'Duration (seconds)',
    'Status',
    'Retailer feedback',
    'Rating (1–5)',
    'Feedback saved at (UTC)',
  ];
  const rows = [
    columns,
    ...meetings.map((m) => [
      String(m.id),
      m.full_name,
      m.company,
      m.email,
      m.phone,
      m.started_at?.toISOString(),
      m.ended_at?.toISOString(),
      String(m.duration_seconds),
      m.ended_at ? 'Ended' : 'Active',
      m.feedback || '',
      m.rating == null ? '' : String(m.rating),
      m.feedback_at?.toISOString(),
    ]),
  ];
  const file = await writeExcelFile(
    rows.map((row, index) =>
      row.map((value) => ({
        value: String(value ?? ''),
        type: String,
        ...(index === 0 ? { fontWeight: 'bold' } : {}),
      })),
    ),
  ).toBuffer();
  res
    .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    .attachment(`booth-${user.booth_code}-${user.event_year}-meetings.xlsx`)
    .send(file);
}
providerRouter.get(
  '/meetings.xlsx',
  wrap(async (req, res) => sendMeetingWorkbook(res, req.provider)),
);
export function mountProviderAccountAdmin(router, admin, csrf) {
  router.get(
    '/service-provider/accounts/:id/meetings.xlsx',
    admin,
    wrap(async (req, res) => {
      const [account] = await query(
        'SELECT booth_code,event_year,company_key FROM provider_accounts WHERE id=?',
        [req.params.id],
      );
      if (!account) fail('Provider not found.', 404);
      await sendMeetingWorkbook(res, account);
    }),
  );

  router.get(
    '/service-provider/accounts/:id/meetings',
    admin,
    wrap(async (req, res) => {
      const [account] = await query(
        'SELECT booth_code,event_year,company_key FROM provider_accounts WHERE id=?',
        [req.params.id],
      );
      if (!account) fail('Provider not found.', 404);
      res.json(await meetingsFor(pool, account));
    }),
  );

  router.get(
    '/service-provider/accounts/:id/leads',
    admin,
    wrap(async (req, res) => {
      const [account] = await query(
        'SELECT booth_code,event_year,company_key FROM provider_accounts WHERE id=?',
        [req.params.id],
      );
      if (!account) fail('Provider not found.', 404);
      res.json(await leadsFor(account));
    }),
  );
  router.get(
    '/service-provider/accounts/:id/leads.xlsx',
    admin,
    wrap(async (req, res) => {
      const [account] = await query(
        'SELECT booth_code,event_year,company_key FROM provider_accounts WHERE id=?',
        [req.params.id],
      );
      if (!account) fail('Provider not found.', 404);
      await sendLeadWorkbook(res, await leadsFor(account), account);
    }),
  );
  router.put(
    '/service-provider/accounts/:id/details',
    admin,
    csrf,
    wrap(async (req, res) => {
      const email = String(req.body.email || '')
          .trim()
          .toLowerCase(),
        company = String(req.body.company_name || '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255 || !company || company.length > 255)
        fail('Enter a valid login email and company name (up to 255 characters).');
      const db = await pool.getConnection();
      try {
        await db.beginTransaction();
        const [[account]] = await db.execute('SELECT * FROM provider_accounts WHERE id=? FOR UPDATE', [
          req.params.id,
        ]);
        if (!account) fail('Provider not found.', 404);
        const [[booth]] = await db.execute(
          'SELECT allocation_name,event_year FROM service_booths WHERE code=? FOR UPDATE',
          [account.booth_code],
        );
        const [[duplicate]] = await db.execute('SELECT id FROM provider_accounts WHERE email=? AND id<>?', [
          email,
          account.id,
        ]);
        if (duplicate) fail('This login email is already in use.', 409);
        if (company !== account.company_name) {
          if (
            Number(booth.event_year) !== Number(account.event_year) ||
            booth.allocation_name?.trim().toLowerCase() !== account.company_name.trim().toLowerCase()
          )
            fail(
              'This booth allocation has changed. Update the correct current provider account instead.',
              409,
            );
          await db.execute('UPDATE service_booths SET allocation_name=? WHERE code=?', [
            company,
            account.booth_code,
          ]);
          await db.execute(
            'UPDATE provider_accounts SET company_name=?,auth_version=auth_version+1 WHERE booth_code=? AND event_year=? AND company_key=?',
            [company, account.booth_code, account.event_year, account.company_key],
          );
        }
        await db.execute('UPDATE provider_accounts SET email=?,auth_version=auth_version+1 WHERE id=?', [
          email,
          account.id,
        ]);
        await db.execute(
          'INSERT INTO admin_audit_log (admin_user_id,action,entity_type,entity_id,metadata) VALUES (?,?,?,?,?)',
          [
            req.session.adminId,
            'provider_details_updated',
            'provider_account',
            String(account.id),
            JSON.stringify({
              before: { email: account.email, company: account.company_name },
              after: { email, company },
            }),
          ],
        );
        await db.commit();
        res.json({ ok: true });
      } catch (e) {
        await db.rollback();
        if (e.code === 'ER_DUP_ENTRY') fail('This login email is already in use.', 409);
        throw e;
      } finally {
        db.release();
      }
    }),
  );

  router.get(
    '/service-provider/accounts',
    admin,
    wrap(async (req, res) =>
      res.json(
        await query(
          'SELECT a.id,a.email,a.booth_code,a.event_year,a.company_name,a.company_key,a.is_active,(SELECT COUNT(*) FROM provider_leads l WHERE l.booth_code=a.booth_code AND l.event_year=a.event_year AND l.company_key=a.company_key) AS lead_count FROM provider_accounts a ORDER BY a.event_year DESC,a.booth_code,a.email',
        ),
      ),
    ),
  );
  router.post(
    '/service-provider/accounts',
    admin,
    csrf,
    wrap(async (req, res) => {
      const email = String(req.body.email || '')
          .trim()
          .toLowerCase(),
        password = String(req.body.password || ''),
        code = String(req.body.booth_code || '');
      const [booth] = await query('SELECT code,event_year,allocation_name FROM service_booths WHERE code=?', [
        code,
      ]);
      if (
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        email.length > 255 ||
        password.length < 12 ||
        Buffer.byteLength(password) > 72
      )
        fail('Enter a valid email and a password of at least 12 characters (maximum 72 bytes).');
      if (!booth?.allocation_name?.trim())
        fail('Assign the company name to the booth before creating access.');
      const exists = await query('SELECT id FROM provider_accounts WHERE email=?', [email]);
      if (exists.length) fail('This provider email already exists. Use reset password or disable.', 409);
      const company = booth.allocation_name.trim();
      const [sameCompany] = await query(
        'SELECT company_key FROM provider_accounts WHERE booth_code=? AND event_year=? AND LOWER(company_name)=LOWER(?) LIMIT 1',
        [code, booth.event_year, company],
      );
      const companyKey =
        sameCompany?.company_key || crypto.createHash('sha256').update(company.toLowerCase()).digest('hex');
      const result = await query(
        'INSERT INTO provider_accounts (email,password_hash,booth_code,event_year,company_name,company_key) VALUES (?,?,?,?,?,?)',
        [email, await bcrypt.hash(password, 12), code, booth.event_year, company, companyKey],
      );
      await query(
        'INSERT INTO admin_audit_log (admin_user_id,action,entity_type,entity_id,metadata) VALUES (?,?,?,?,?)',
        [
          req.session.adminId,
          'provider_account_created',
          'provider_account',
          String(result.insertId),
          JSON.stringify({ email, booth: code, year: booth.event_year }),
        ],
      );
      res.status(201).json({ ok: true });
    }),
  );
  router.put(
    '/service-provider/accounts/:id',
    admin,
    csrf,
    wrap(async (req, res) => {
      const [account] = await query('SELECT id FROM provider_accounts WHERE id=?', [req.params.id]);
      if (!account) fail('Account not found.', 404);
      if (req.body.password !== undefined) {
        const password = String(req.body.password);
        if (password.length < 12 || Buffer.byteLength(password) > 72)
          fail('Use at least 12 characters (maximum 72 bytes).');
        await query('UPDATE provider_accounts SET password_hash=?,auth_version=auth_version+1 WHERE id=?', [
          await bcrypt.hash(password, 12),
          account.id,
        ]);
      } else {
        if (typeof req.body.is_active !== 'boolean') fail('Select an account status.');
        await query('UPDATE provider_accounts SET is_active=?,auth_version=auth_version+1 WHERE id=?', [
          req.body.is_active ? 1 : 0,
          account.id,
        ]);
      }
      await query(
        'INSERT INTO admin_audit_log (admin_user_id,action,entity_type,entity_id,metadata) VALUES (?,?,?,?,?)',
        [
          req.session.adminId,
          'provider_account_updated',
          'provider_account',
          String(account.id),
          JSON.stringify({ action: req.body.password !== undefined ? 'password_reset' : 'status_changed' }),
        ],
      );
      res.json({ ok: true });
    }),
  );
}
