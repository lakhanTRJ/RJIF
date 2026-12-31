import { registerWaivedAward } from '../awardWaiverRegistration.js';
import { southForumVisible, isSouthForumPath } from '../forumVisibility.js';
import { companyKey, checkCompanyCapacity } from '../complimentaryApprovals.js';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import sanitizeHtml from 'sanitize-html';
import { cleanArticleHtml } from '../articleContent.js';
import crypto from 'node:crypto';
import { pool, query } from '../db.js';
import { config } from '../config.js';
import { razorpayForOrder, razorpayWebhookAccount, validRazorpaySignature } from '../razorpayAccounts.js';
import { createSubscriberVerificationRouter } from '../subscriberVerification.js';
import { subscriberMatches, subscriberDiscount } from '../subscriberRules.js';
import {
  currentAwardRegistration,
  currentAwardYear,
  reserveSubscriberBenefit,
} from '../subscriberCompanies.js';
import { awardPricing } from '../../../client/src/awardPricing.js';
import { speakerEditions } from '../speakerEditions.js';
import { mountServiceProviderPublic, finalizeServicePayment } from '../serviceProviders.js';
import {
  awardWaiver,
  waivedAwardPricing,
  lockAwardInvitation,
  mountAwardInvitationPublic,
} from '../awardInvitations.js';
import {
  getPassByToken,
  issuePassesForOrder,
  orderToken,
  passPdf,
  passToken,
  qrSvg,
  queuePassEmail,
  sendGenericEmail,
  sha256,
  verifyOrderToken,
} from '../passService.js';

export const publicRouter = Router();
mountServiceProviderPublic(publicRouter);
mountAwardInvitationPublic(publicRouter);
publicRouter.use(
  '/subscriber-verification',
  createSubscriberVerificationRouter({ pool, query, config, sendGenericEmail }),
);

export async function getPublishedPage(path) {
  const pages = await query(
    'SELECT id, path, title, seo_title, seo_description, canonical_url FROM pages WHERE path = ? AND is_published = 1 LIMIT 1',
    [path],
  );
  if (!pages[0]) return null;
  const sections = await query(
    'SELECT id, type, kicker, heading, body, body_html, settings FROM page_sections WHERE page_id = ? AND is_published = 1 ORDER BY sort_order, id',
    [pages[0].id],
  );
  for (const section of sections) {
    section.body_html = section.body_html
      ? sanitizeHtml(section.body_html, {
          allowedTags: ['p', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'strong', 'em', 'a', 'br'],
          allowedAttributes: { a: ['href', 'target', 'rel'] },
          allowedSchemes: ['http', 'https', 'mailto', 'tel'],
        })
      : null;
    section.settings = parseJson(section.settings, {});
    section.items = await query(
      'SELECT id, number, title, subtitle, value, price, old_price, image_url, image_alt, url FROM section_items WHERE section_id = ? AND is_published = 1 ORDER BY sort_order, id',
      [section.id],
    );
  }
  return { ...pages[0], sections };
}

export async function getPublishedArticle(slug) {
  const rows = await query(
    "SELECT id,slug,title,excerpt,category,body_html,featured_image_url,seo_title,seo_description,COALESCE(publish_at,created_at) AS published_at FROM articles WHERE slug=? AND status='published' AND (publish_at IS NULL OR publish_at<=NOW()) LIMIT 1",
    [slug],
  );
  if (!rows[0]) return null;
  rows[0].body_html = cleanArticleHtml(rows[0].body_html);
  return rows[0];
}

function parseJson(value, fallback) {
  try {
    return typeof value === 'string' ? JSON.parse(value) : value || fallback;
  } catch {
    return fallback;
  }
}

publicRouter.get('/forum-visibility', async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json({ south_forum_visible: await southForumVisible() });
  } catch (error) {
    next(error);
  }
});

publicRouter.get('/page', async (req, res, next) => {
  try {
    if (isSouthForumPath(req.query.path) && !(await southForumVisible()))
      return res.status(404).json({ error: 'Page not available' });
    const page = await getPublishedPage(String(req.query.path || '/'));
    if (!page) return res.status(404).json({ error: 'Page not found' });
    res.json(page);
  } catch (error) {
    next(error);
  }
});

publicRouter.get('/products', async (req, res, next) => {
  try {
    const forum = String(req.query.forum || ''),
      code = clean(req.query.code, 100),
      complimentary = String(req.query.complimentary || '');
    const params = [];
    let where = 'is_active = 1 AND sale_price_paise > 0';
    if (code) {
      where = 'is_active=1 AND code=?';
      params.push(code);
    }
    if (['india', 'south', 'awards'].includes(forum)) {
      where += ' AND forum = ?';
      params.push(forum);
    }
    if (!(await southForumVisible())) where += " AND forum <> 'south'";
    const rows = await query(
      `SELECT code,kind,forum,name,description,regular_price_paise,sale_price_paise,currency,tax_rate,member_count,requires_approval,company_pass_limit,complimentary_token_hash,redemption_limit,redemption_count,expires_at FROM commerce_products WHERE ${where} ORDER BY forum,sort_order,id`,
      params,
    );
    const visible = rows
      .filter(
        (row) =>
          Number(row.sale_price_paise) > 0 ||
          (complimentary &&
            row.complimentary_token_hash === sha256(complimentary) &&
            (!row.expires_at || new Date(row.expires_at) > new Date()) &&
            (row.redemption_limit === null || row.redemption_count < row.redemption_limit)),
      )
      .map((row) => {
        const safe = { ...row };
        delete safe.complimentary_token_hash;
        delete safe.redemption_limit;
        delete safe.redemption_count;
        delete safe.expires_at;
        return safe;
      });
    res.json(visible);
  } catch (error) {
    next(error);
  }
});

const checkoutLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: true,
  legacyHeaders: false,
});
const clean = (value, max = 255) =>
  String(value || '')
    .trim()
    .slice(0, max);
const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
async function createRazorpayOrder(order, account = config.razorpay) {
  if (!account.keyId || !account.keySecret) return null;
  const auth = Buffer.from(`${account.keyId}:${account.keySecret}`).toString('base64');
  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      amount: order.total,
      currency: order.currency,
      receipt: order.publicId,
      notes: { registration_id: order.publicId },
    }),
  });
  if (!response.ok) throw new Error('Payment provider could not create the order');
  return response.json();
}
async function fetchRazorpayPayment(paymentId, account) {
  const auth = Buffer.from(`${account.keyId}:${account.keySecret}`).toString('base64');
  const response = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  if (!response.ok) throw new Error('Unable to verify payment with Razorpay');
  return response.json();
}
async function queueAwardConfirmationEmail(order) {
  const application = (
    await query('SELECT public_id,categories,full_name FROM award_applications WHERE id=? LIMIT 1', [
      order.award_application_id,
    ])
  )[0];
  if (!application) return;
  const categories = parseJson(application.categories, []);
  const text = [
    `Dear ${application.full_name || order.customer_name},`,
    '',
    Number(order.total_paise) === 0
      ? 'Your Business Excellence Awards application is confirmed. The organiser has waived your registration fee.'
      : 'Your payment and Business Excellence Awards application have been confirmed.',
    '',
    `Application reference: ${application.public_id}`,
    'Selected categories:',
    ...categories.map((category) => `- ${category}`),
    '',
    'No separate entry fee is charged for the additional categories selected in this application.',
  ].join('\n');
  try {
    await query(
      "INSERT INTO email_jobs (kind,dedupe_key,order_id,recipient,payload) VALUES ('form_notification',?,?,?,?)",
      [
        `award:${order.id}:confirmed`,
        order.id,
        order.email,
        JSON.stringify({ subject: 'Your Business Excellence Awards registration', text }),
      ],
    );
  } catch (error) {
    if (error.code !== 'ER_DUP_ENTRY') throw error;
  }
}
async function finalizePaidOrder(order, payment) {
  if (
    payment.order_id !== order.provider_order_id ||
    Number(payment.amount) !== Number(order.total_paise) ||
    payment.currency !== order.currency
  )
    throw new Error('Payment details do not match the registration');
  if (payment.status !== 'captured')
    throw Object.assign(new Error('Payment has not been captured yet'), { status: 409 });
  await query(
    "UPDATE commerce_orders SET status='paid',provider_payment_id=?,paid_at=COALESCE(paid_at,NOW()),archived_at=NULL WHERE id=?",
    [payment.id, order.id],
  );
  if (order.award_application_id) {
    await query("UPDATE award_applications SET status='paid',archived_at=NULL WHERE id=?", [
      order.award_application_id,
    ]);
    await queueAwardConfirmationEmail(order);
  } else {
    await issuePassesForOrder(order.id);
    await queuePassEmail(order.id);
  }
}
async function addAttendees(executor, orderId, attendees, limit) {
  const list = Array.isArray(attendees) ? attendees.slice(0, limit) : [];
  for (let index = 0; index < list.length; index++) {
    const attendee = list[index],
      name = clean(attendee.full_name, 255),
      email = clean(attendee.email, 255).toLowerCase(),
      phone = clean(attendee.phone, 40);
    if (!name || !validEmail(email) || !phone)
      throw Object.assign(new Error(`Complete attendee ${index + 1} details`), { status: 422 });
    await executor.execute(
      'INSERT INTO order_attendees (order_id,attendee_number,full_name,email,phone) VALUES (?,?,?,?,?)',
      [orderId, index + 1, name, email, phone],
    );
  }
}

function checkoutPayload(order, product, gateway = null) {
  const token = orderToken(order.public_id);
  return {
    orderId: order.public_id,
    status:
      order.complimentary_approval === 'pending'
        ? 'awaiting_approval'
        : order.complimentary_approval === 'rejected'
          ? 'rejected'
          : Number(order.total_paise) === 0
            ? 'confirmed'
            : gateway
              ? 'payment_created'
              : order.status,
    paymentRequired: Number(order.total_paise) > 0,
    manageUrl: `/registration/?token=${encodeURIComponent(token)}`,
    gateway: gateway
      ? {
          keyId: razorpayForOrder(order, config).keyId,
          orderId: gateway.id,
          amount: Number(order.total_paise),
          currency: order.currency,
          name: product.name,
          prefill: { name: order.customer_name, email: order.email, contact: order.phone },
        }
      : null,
    message:
      order.complimentary_approval === 'pending'
        ? 'Your complimentary request has been received. Passes will be issued only after the organiser approves your company.'
        : order.complimentary_approval === 'rejected'
          ? 'This complimentary request was not approved.'
          : Number(order.total_paise) === 0
            ? 'Your complimentary registration is confirmed.'
            : 'Complete the secure payment to issue your passes.',
  };
}

publicRouter.post('/checkout', checkoutLimiter, async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const code = clean(req.body.product_code, 100),
      requestedQuantity = Math.min(20, Math.max(1, Number(req.body.quantity) || 1)),
      idempotencyValue = clean(req.body.idempotency_key, 120);
    if (idempotencyValue.length < 16)
      return res.status(422).json({ error: 'Checkout session is invalid. Refresh and try again.' });
    const idempotencyHash = sha256(idempotencyValue);
    const existing = (
      await query(
        'SELECT o.*,p.name FROM commerce_orders o JOIN commerce_products p ON p.id=o.product_id WHERE o.idempotency_key=? LIMIT 1',
        [idempotencyHash],
      )
    )[0];
    if (existing) {
      if (existing.archived_at)
        return res
          .status(410)
          .json({ error: 'This unpaid duplicate has been removed. Use your paid registration.' });
      const gateway = existing.provider_order_id ? { id: existing.provider_order_id } : null;
      return res.json(checkoutPayload(existing, { name: existing.name }, gateway));
    }
    const customerName = clean(req.body.customer_name),
      company = clean(req.body.company),
      email = clean(req.body.email).toLowerCase(),
      phone = clean(req.body.phone, 40),
      address = clean(req.body.billing_address, 2000);
    if (!customerName || !company || !validEmail(email) || !phone || !address || !req.body.consent)
      return res.status(422).json({ error: 'Complete the billing details and accept the policies' });
    await connection.beginTransaction();
    const [[product]] = await connection.execute(
      'SELECT * FROM commerce_products WHERE code=? AND is_active=1 FOR UPDATE',
      [code],
    );
    if (!product) {
      await connection.rollback();
      return res.status(404).json({ error: 'This pass is not available' });
    }
    if (product.forum === 'south' && !(await southForumVisible())) {
      await connection.rollback();
      return res.status(409).json({ error: 'South Forum registration is currently unavailable.' });
    }
    const quantity = product.kind === 'award_fee' ? 1 : requestedQuantity;
    if (Number(product.sale_price_paise) === 0) {
      const complimentary = String(req.body.complimentary_token || '');
      if (!complimentary || product.complimentary_token_hash !== sha256(complimentary)) {
        await connection.rollback();
        return res.status(404).json({ error: 'This complimentary link is invalid' });
      }
      if (
        !Number.isInteger(quantity) ||
        quantity * Number(product.member_count) > Number(product.company_pass_limit ?? 2)
      )
        throw Object.assign(
          new Error(
            `A company can request a maximum of ${product.company_pass_limit ?? 2} complimentary attendees.`,
          ),
          {
            status: 409,
          },
        );
      if (product.expires_at && new Date(product.expires_at) <= new Date()) {
        await connection.rollback();
        return res.status(410).json({ error: 'This complimentary link has expired' });
      }
      if (
        product.redemption_limit !== null &&
        product.redemption_count + quantity > product.redemption_limit
      ) {
        await connection.rollback();
        return res.status(409).json({ error: 'This complimentary pass allocation has been fully redeemed' });
      }
    }
    const needsApproval = Number(product.sale_price_paise) === 0 && Boolean(product.requires_approval);
    const companyIdentity = needsApproval ? companyKey(company) : null;
    if (needsApproval) {
      if (Number(product.member_count) !== 1)
        throw Object.assign(new Error('Approval-based passes must include one person per pass.'), {
          status: 422,
        });
      await checkCompanyCapacity(
        connection,
        product.id,
        companyIdentity,
        quantity,
        0,
        product.company_pass_limit ?? 2,
      );
    }
    if (product.inventory_limit !== null) {
      const [[sold]] = await connection.execute(
        "SELECT COALESCE(SUM(quantity),0) AS total FROM commerce_orders WHERE product_id=? AND status IN ('payment_created','paid')",
        [product.id],
      );
      if (Number(sold.total) + quantity > product.inventory_limit) {
        await connection.rollback();
        return res.status(409).json({ error: 'The requested quantity is no longer available' });
      }
    }
    let awardApplicationId = null;
    let discountPercent = 0;
    let feeWaived = false;
    const awardPublicId = clean(req.body.award_application_id, 36);
    if (product.kind === 'award_fee') {
      const [[application]] = await connection.execute(
        "SELECT * FROM award_applications WHERE public_id=? AND status='payment_pending' AND archived_at IS NULL FOR UPDATE",
        [awardPublicId],
      );
      if (!application) {
        await connection.rollback();
        return res.status(422).json({ error: 'A valid award application is required' });
      }
      awardApplicationId = application.id;
      if (Number(application.event_year) !== (await currentAwardYear(connection)))
        throw Object.assign(
          new Error('This application belongs to a previous event. Contact the organiser before paying.'),
          { status: 409 },
        );
      feeWaived = await awardWaiver(connection, req.session.awardInviteProof, application, email);
      discountPercent = feeWaived
        ? 100
        : await subscriberDiscount(connection, application, config.sessionSecret);
      if (discountPercent) {
        if (!feeWaived)
          await reserveSubscriberBenefit(
            connection,
            application.subscriber_id,
            application.event_year,
            application.id,
          );
        const [[previous]] = await connection.execute(
          "SELECT * FROM commerce_orders WHERE award_application_id=? AND status IN ('pending','payment_created','paid') ORDER BY id DESC LIMIT 1 FOR UPDATE",
          [application.id],
        );
        if (previous) {
          await connection.rollback();
          return res.json(
            checkoutPayload(
              previous,
              product,
              previous.provider_order_id ? { id: previous.provider_order_id } : null,
            ),
          );
        }
      }
    }
    const pricing =
      product.kind === 'award_fee'
        ? feeWaived
          ? waivedAwardPricing(product.sale_price_paise, product.tax_rate)
          : awardPricing(Number(product.sale_price_paise), Number(product.tax_rate), discountPercent)
        : null;
    const subtotal = pricing ? pricing.subtotal : Number(product.sale_price_paise) * quantity,
      tax = Math.round((subtotal * Number(product.tax_rate)) / 100),
      total = subtotal + tax,
      publicId = crypto.randomUUID();
    const [result] = await connection.execute(
      `INSERT INTO commerce_orders (public_id,idempotency_key,product_id,award_application_id,quantity,subtotal_paise,tax_paise,total_paise,currency,customer_name,company,email,phone,gstin,billing_address,status,consented_at,policy_version,paid_at,discount_percent,discount_paise,discount_reason,razorpay_key_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NOW(),?,?,?,?,?,?)`,
      [
        publicId,
        idempotencyHash,
        product.id,
        awardApplicationId,
        quantity,
        subtotal,
        tax,
        total,
        product.currency,
        customerName,
        company,
        email,
        phone,
        clean(req.body.gstin, 40) || null,
        address,
        total === 0 && !needsApproval ? 'paid' : 'pending',
        clean(req.body.policy_version, 40) || '2026-10-06',
        total === 0 && !needsApproval ? new Date() : null,
        discountPercent,
        pricing?.discount || 0,
        feeWaived
          ? 'Private invitation fee waiver'
          : discountPercent
            ? 'Verified active 5-year magazine subscriber'
            : null,
        config.razorpay.keyId,
      ],
    );
    if (needsApproval)
      await connection.execute(
        "UPDATE commerce_orders SET complimentary_approval='pending',complimentary_company_key=? WHERE id=?",
        [companyIdentity, result.insertId],
      );
    if (product.kind !== 'award_fee') {
      let attendees = Array.isArray(req.body.attendees) ? req.body.attendees : [];
      const capacity = product.member_count * quantity;
      if (!attendees.length && capacity === 1) attendees = [{ full_name: customerName, email, phone }];
      if (needsApproval && attendees.length !== capacity)
        throw Object.assign(
          new Error('Enter details for every requested complimentary attendee before submitting.'),
          { status: 422 },
        );
      await addAttendees(connection, result.insertId, attendees, capacity);
    }
    if (total === 0 && product.kind !== 'award_fee')
      await connection.execute(
        'UPDATE commerce_products SET redemption_count=redemption_count+? WHERE id=?',
        [quantity, product.id],
      );
    if (feeWaived)
      await connection.execute("UPDATE award_applications SET status='paid' WHERE id=?", [
        awardApplicationId,
      ]);
    await connection.commit();
    let gateway = null;
    if (total === 0 && !needsApproval) {
      if (feeWaived)
        await queueAwardConfirmationEmail({
          id: result.insertId,
          award_application_id: awardApplicationId,
          email,
          customer_name: customerName,
          total_paise: 0,
        });
      else {
        await issuePassesForOrder(result.insertId);
        await queuePassEmail(result.insertId);
      }
    } else if (total > 0) {
      gateway = await createRazorpayOrder({ total, currency: product.currency, publicId });
      if (!gateway)
        return res.status(503).json({
          error: 'Payment service is temporarily unavailable',
          manageUrl: `/registration/?token=${encodeURIComponent(orderToken(publicId))}`,
        });
      await query("UPDATE commerce_orders SET status='payment_created',provider_order_id=? WHERE id=?", [
        gateway.id,
        result.insertId,
      ]);
    }
    res.status(201).json(
      checkoutPayload(
        {
          public_id: publicId,
          razorpay_key_id: config.razorpay.keyId,
          total_paise: total,
          currency: product.currency,
          customer_name: customerName,
          email,
          phone,
          status: total === 0 ? (needsApproval ? 'pending' : 'paid') : 'payment_created',
          complimentary_approval: needsApproval ? 'pending' : null,
        },
        product,
        gateway,
      ),
    );
  } catch (error) {
    try {
      await connection.rollback();
    } catch (rollbackError) {
      console.error(
        JSON.stringify({
          level: 'error',
          type: 'checkout_rollback',
          code: rollbackError.code || 'rollback_failed',
        }),
      );
    }
    if (error.code === 'ER_DUP_ENTRY')
      return res.status(409).json({ error: 'This checkout request has already been processed' });
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  } finally {
    connection.release();
  }
});

publicRouter.post('/payments/razorpay/verify', checkoutLimiter, async (req, res, next) => {
  try {
    const orderId = clean(req.body.razorpay_order_id),
      paymentId = clean(req.body.razorpay_payment_id),
      signature = clean(req.body.razorpay_signature, 500);
    if (!orderId || !paymentId || !signature)
      return res.status(422).json({ error: 'Incomplete payment confirmation' });
    const order = (
      await query('SELECT * FROM commerce_orders WHERE provider_order_id=? LIMIT 1', [orderId])
    )[0];
    if (!order) return res.status(404).json({ error: 'Registration not found' });
    const account = razorpayForOrder(order, config);
    if (!validRazorpaySignature(account.keySecret, `${orderId}|${paymentId}`, signature))
      return res.status(400).json({ error: 'Payment signature verification failed' });
    const payment = await fetchRazorpayPayment(paymentId, account);
    await finalizePaidOrder(order, payment);
    res.json({
      ok: true,
      manageUrl: `/registration/?token=${encodeURIComponent(orderToken(order.public_id))}`,
    });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  }
});
publicRouter.post('/payments/razorpay/webhook', async (req, res, next) => {
  let eventId = '';
  try {
    const signature = String(req.get('x-razorpay-signature') || '');
    const account = razorpayWebhookAccount(req.rawBody, signature, config);
    if (!account) return res.status(400).json({ error: 'Invalid signature' });
    const event = req.body;
    eventId = `${account.keyId}:${String(req.get('x-razorpay-event-id') || sha256(req.rawBody)).slice(0, 180)}`;
    await query(
      "INSERT INTO payment_events (provider,provider_event_id,event_type,signature_valid,payload,processing_status) VALUES (?,?,?,?,?,'received') ON DUPLICATE KEY UPDATE attempt_count=attempt_count+1",
      ['razorpay', eventId, String(event.event || 'unknown'), 1, JSON.stringify(event)],
    );
    const stored = (
      await query('SELECT processing_status FROM payment_events WHERE provider_event_id=?', [eventId])
    )[0];
    if (stored?.processing_status === 'processed') return res.json({ ok: true, duplicate: true });
    const payment = event?.payload?.payment?.entity;
    if (['payment.captured', 'order.paid'].includes(event.event) && payment?.order_id) {
      const order = (
        await query('SELECT * FROM commerce_orders WHERE provider_order_id=? LIMIT 1', [payment.order_id])
      )[0];
      if (!order) {
        await finalizeServicePayment(payment.order_id, payment, account);
      } else {
        if (razorpayForOrder(order, config).keyId !== account.keyId)
          throw new Error('Webhook account does not match the registration account');
        await finalizePaidOrder(order, payment);
      }
    }
    await query(
      "UPDATE payment_events SET processing_status='processed',processed_at=NOW(),last_error=NULL WHERE provider_event_id=?",
      [eventId],
    );
    res.json({ ok: true });
  } catch (error) {
    if (eventId)
      await query(
        "UPDATE payment_events SET processing_status='failed',last_error=? WHERE provider_event_id=?",
        [String(error.message || error).slice(0, 1000), eventId],
      ).catch(() => {});
    next(error);
  }
});

publicRouter.get('/orders/:token', async (req, res, next) => {
  try {
    const publicId = verifyOrderToken(req.params.token);
    if (!publicId) return res.status(404).json({ error: 'Registration not found' });
    const order = (
      await query(
        `SELECT o.id,o.public_id,o.archived_at,o.complimentary_approval,o.quantity,o.total_paise,o.currency,o.status,o.customer_name,o.company,o.email,p.code AS product_code,p.name AS product_name,p.kind AS product_kind,p.member_count,p.forum,aa.categories AS award_categories FROM commerce_orders o JOIN commerce_products p ON p.id=o.product_id LEFT JOIN award_applications aa ON aa.id=o.award_application_id WHERE o.public_id=? LIMIT 1`,
        [publicId],
      )
    )[0];
    if (!order) return res.status(404).json({ error: 'Registration not found' });
    if (order.archived_at)
      return res
        .status(410)
        .json({ error: 'This unpaid duplicate has been removed. Use your paid registration.' });
    const attendees = await query(
      'SELECT id,attendee_number,full_name,email,phone FROM order_attendees WHERE order_id=? ORDER BY attendee_number',
      [order.id],
    );
    const passes = await query(
      'SELECT pass_number,status,checked_in_at FROM digital_passes WHERE order_id=? ORDER BY id',
      [order.id],
    );
    res.json({
      ...order,
      award_categories: parseJson(order.award_categories, []),
      capacity: order.member_count * order.quantity,
      attendees,
      passes: passes.map((p) => ({
        ...p,
        token: passToken(p.pass_number),
        viewUrl: `/delegate-pass/?token=${encodeURIComponent(passToken(p.pass_number))}`,
      })),
    });
  } catch (error) {
    next(error);
  }
});
publicRouter.post('/orders/:token/payment', checkoutLimiter, async (req, res, next) => {
  try {
    const publicId = verifyOrderToken(req.params.token);
    if (!publicId) return res.status(404).json({ error: 'Registration not found' });
    const order = (
      await query(
        `SELECT o.*,p.name FROM commerce_orders o JOIN commerce_products p ON p.id=o.product_id WHERE o.public_id=? LIMIT 1`,
        [publicId],
      )
    )[0];
    if (!order) return res.status(404).json({ error: 'Registration not found' });
    if (order.status === 'paid') return res.status(409).json({ error: 'This registration is already paid' });
    if (order.archived_at)
      return res
        .status(410)
        .json({ error: 'This unpaid duplicate has been removed. Use your paid registration.' });
    if (Number(order.total_paise) <= 0)
      return res.status(409).json({ error: 'This registration does not require payment' });
    let gateway = order.provider_order_id ? { id: order.provider_order_id } : null;
    if (!gateway) {
      const account = razorpayForOrder(order, config);
      gateway = await createRazorpayOrder(
        {
          total: Number(order.total_paise),
          currency: order.currency,
          publicId: order.public_id,
        },
        account,
      );
      if (!gateway) return res.status(503).json({ error: 'Payment service is temporarily unavailable' });
      await query(
        "UPDATE commerce_orders SET status='payment_created',provider_order_id=?,razorpay_key_id=? WHERE id=? AND provider_order_id IS NULL",
        [gateway.id, account.keyId, order.id],
      );
    }
    res.json(checkoutPayload(order, { name: order.name }, gateway));
  } catch (error) {
    next(error);
  }
});
publicRouter.post('/orders/:token/attendees', checkoutLimiter, async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const publicId = verifyOrderToken(req.params.token);
    if (!publicId) return res.status(404).json({ error: 'Registration not found' });
    await connection.beginTransaction();
    const [[order]] = await connection.execute(
      `SELECT o.id,o.status,o.quantity,p.member_count FROM commerce_orders o JOIN commerce_products p ON p.id=o.product_id WHERE o.public_id=? FOR UPDATE`,
      [publicId],
    );
    if (!order) {
      await connection.rollback();
      return res.status(404).json({ error: 'Registration not found' });
    }
    if (order.status !== 'paid') {
      await connection.rollback();
      return res.status(409).json({ error: 'Attendees can be added after payment is confirmed' });
    }
    const [[count]] = await connection.execute(
        'SELECT COUNT(*) AS total FROM order_attendees WHERE order_id=?',
        [order.id],
      ),
      capacity = order.quantity * order.member_count;
    if (count.total) {
      await connection.rollback();
      return res
        .status(409)
        .json({ error: 'Attendees have already been submitted. Contact the organiser to make changes.' });
    }
    if (!Array.isArray(req.body.attendees) || req.body.attendees.length !== capacity) {
      await connection.rollback();
      return res
        .status(422)
        .json({ error: `Enter exactly ${capacity} attendee${capacity === 1 ? '' : 's'}` });
    }
    await addAttendees(connection, order.id, req.body.attendees, capacity);
    await connection.commit();
    await issuePassesForOrder(order.id);
    await queuePassEmail(order.id, { force: true });
    res.json({ ok: true });
  } catch (error) {
    try {
      await connection.rollback();
    } catch (rollbackError) {
      console.error(
        JSON.stringify({
          level: 'error',
          type: 'attendee_rollback',
          code: rollbackError.code || 'rollback_failed',
        }),
      );
    }
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  } finally {
    connection.release();
  }
});
async function validateMappedOperationsPass(pass, token) {
  if (!config.eventOperationsEnabled) return false;
  const { operationsQuery, withOperationsConnection } = await import('../operations/db.js');
  const [linked] = await operationsQuery(
    'SELECT e.id FROM ops_passes ps JOIN ops_event_editions e ON e.id=ps.event_id WHERE ps.legacy_pass_id=? AND BINARY ps.credential_hash=BINARY ? AND e.ops_enabled=1 LIMIT 1',
    [pass.id, sha256(token)],
  );
  if (!linked) return false;
  const { resolvePass } = await import('../operations/passes.js');
  await withOperationsConnection((db) => resolvePass(db, linked.id, token));
  return true;
}
publicRouter.get('/passes/:token', async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    const pass = await getPassByToken(req.params.token);
    if (!pass) return res.status(404).json({ error: 'Pass not found' });
    const operationsPassUrl = (await validateMappedOperationsPass(pass, req.params.token))
      ? `/event-pass/#token=${encodeURIComponent(req.params.token)}`
      : undefined;
    res.json({ ...pass, token: req.params.token, operations_pass_url: operationsPassUrl });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  }
});
publicRouter.get('/passes/:token/qr.svg', async (req, res, next) => {
  try {
    const pass = await getPassByToken(req.params.token);
    if (!pass) return res.status(404).send('Pass not found');
    await validateMappedOperationsPass(pass, req.params.token);
    res.type('image/svg+xml').send(await qrSvg(req.params.token));
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  }
});
publicRouter.get('/passes/:token/pdf', async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    const pass = await getPassByToken(req.params.token);
    if (!pass) return res.status(404).send('Pass not found');
    const mapped = await validateMappedOperationsPass(pass, req.params.token);
    const pdf = mapped
      ? await (await import('../operations/passRoutes.js')).renderOperationsPassPdf(req.params.token)
      : await passPdf(pass);
    res
      .set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${pass.pass_number}.pdf"`,
      })
      .send(pdf);
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  }
});

const accountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
});
publicRouter.post('/account-access', accountLimiter, async (req, res, next) => {
  try {
    const email = clean(req.body.email, 255).toLowerCase();
    if (!validEmail(email)) return res.status(422).json({ error: 'Enter a valid email address' });
    const orders = await query('SELECT COUNT(*) AS total FROM commerce_orders WHERE email=?', [email]);
    if (Number(orders[0]?.total) > 0) {
      const token = crypto.randomBytes(32).toString('base64url'),
        hash = sha256(token);
      await query(
        'INSERT INTO account_access_tokens (token_hash,email,expires_at) VALUES (?,?,DATE_ADD(NOW(),INTERVAL 30 MINUTE))',
        [hash, email],
      );
      const link = `${config.clientOrigin.replace(/\/$/, '')}/my-account/?token=${encodeURIComponent(token)}`;
      await query(
        "INSERT INTO email_jobs (kind,dedupe_key,recipient,payload) VALUES ('account_link',?,?,?)",
        [
          `account:${hash}`,
          email,
          JSON.stringify({
            subject: 'Your Retail Jeweller Forum registration access link',
            text: `Use this secure link within 30 minutes to view your registrations and passes:\n\n${link}\n\nIf you did not request this link, you can ignore this email.`,
          }),
        ],
      );
    }
    res.json({ message: 'If registrations exist for that email, a secure access link will arrive shortly.' });
  } catch (error) {
    next(error);
  }
});
publicRouter.get('/account-access/:token', accountLimiter, async (req, res, next) => {
  try {
    const record = (
      await query('SELECT email FROM account_access_tokens WHERE token_hash=? AND expires_at>NOW() LIMIT 1', [
        sha256(String(req.params.token || '')),
      ])
    )[0];
    if (!record) return res.status(404).json({ error: 'This access link is invalid or has expired' });
    const orders = await query(
      `SELECT o.public_id,o.status,o.created_at,o.quantity,o.total_paise,o.currency,p.name AS product_name FROM commerce_orders o JOIN commerce_products p ON p.id=o.product_id WHERE o.email=? AND o.archived_at IS NULL ORDER BY o.id DESC LIMIT 100`,
      [record.email],
    );
    res.json({
      email: record.email,
      orders: orders.map((order) => ({
        ...order,
        manageUrl: `/registration/?token=${encodeURIComponent(orderToken(order.public_id))}`,
      })),
    });
  } catch (error) {
    next(error);
  }
});

publicRouter.get('/awards', async (req, res, next) => {
  try {
    const row = (await query('SELECT content FROM award_settings WHERE id=1 LIMIT 1'))[0];
    res.set('Cache-Control', 'no-store').json(parseJson(row?.content, {}));
  } catch (error) {
    next(error);
  }
});

publicRouter.get('/felicitation', async (req, res, next) => {
  try {
    if (!(await southForumVisible())) return res.status(404).json({ error: 'Forum not available' });
    const row = (await query('SELECT hero_youtube_url FROM felicitation_settings WHERE id=1 LIMIT 1'))[0];
    res.json({ heroYoutubeUrl: row?.hero_youtube_url || '' });
  } catch (error) {
    next(error);
  }
});

const awardLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
});
publicRouter.post('/award-applications', awardLimiter, async (req, res, next) => {
  const db = await pool.getConnection();
  try {
    const categories = Array.isArray(req.body.categories)
      ? [...new Set(req.body.categories.map((value) => String(value).trim()).filter(Boolean))]
      : [];
    const text = (key, max = 255) =>
      String(req.body[key] || '')
        .trim()
        .slice(0, max);
    const fullName = text('full_name', 200),
      company = text('company', 200),
      mobile = text('mobile', 50),
      email = text('email', 255).toLowerCase();
    const coordinatorName = text('coordinator_name', 200),
      coordinatorNumber = text('coordinator_number', 50),
      city = text('city', 120),
      state = text('state', 120);
    if (!categories.length || categories.length > 20)
      return res.status(422).json({ error: 'Select at least one award category' });
    if (
      !fullName ||
      !company ||
      !mobile ||
      !email ||
      !coordinatorName ||
      !coordinatorNumber ||
      !city ||
      !state
    )
      return res.status(422).json({ error: 'Complete all required contact fields' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return res.status(422).json({ error: 'Enter a valid email address' });
    let proof = null;
    if (req.body.claim_subscriber_discount === true) {
      proof = req.session.subscriberProof;
      if (!proof || proof.expiresAt < Date.now())
        return res.status(422).json({ error: 'Verify your subscriber contact again to claim the discount.' });
      const subscriber = (
        await query(
          "SELECT *,DATE_FORMAT(valid_until,'%Y-%m-%d') AS valid_until FROM magazine_subscribers WHERE id=?",
          [proof.subscriberId],
        )
      )[0];
      if (
        !subscriberMatches(
          subscriber,
          proof.channel,
          proof.contactHash,
          { email, mobile },
          config.sessionSecret,
        )
      )
        return res.status(422).json({
          error:
            'Use the same verified registered email or mobile in your contact information, or verify again.',
        });
    }
    const publicId = crypto.randomUUID();
    await db.beginTransaction();
    const { eventYear, registrationMode } = await currentAwardRegistration(db, true);
    if (req.body.event_year !== undefined && req.body.event_year !== eventYear)
      throw Object.assign(new Error('The awards edition has changed. Reload the page before applying.'), {
        status: 409,
      });
    const invitation =
      registrationMode === 'invite_only' || req.session.awardInviteProof?.verifiedUntil > Date.now()
        ? await lockAwardInvitation(db, req.session.awardInviteProof, email, eventYear, true)
        : null;
    if (invitation?.feeWaived) proof = null;
    if (invitation?.feeWaived && invitation.applicationId) {
      const result = await registerWaivedAward(db, invitation, invitation.applicationId);
      await db.commit();
      return res.json(result);
    }
    if (invitation?.checkoutUrl) {
      await db.rollback();
      return res.json({ checkoutUrl: invitation.checkoutUrl });
    }
    if (proof) {
      const [[subscriber]] = await db.execute(
        'SELECT company_id FROM magazine_subscribers WHERE id=? FOR UPDATE',
        [proof.subscriberId],
      );
      await db.execute('SELECT id FROM subscriber_companies WHERE id=? FOR UPDATE', [subscriber.company_id]);
      const [[existing]] = await db.execute(
        'SELECT a.id,a.email,a.public_id,a.status,a.archived_at FROM subscriber_award_benefits b JOIN award_applications a ON a.id=b.application_id WHERE b.company_id=? AND b.event_year=?',
        [subscriber.company_id, eventYear],
      );
      if (existing) {
        if (existing.archived_at)
          throw Object.assign(
            new Error('Your previous discounted application was archived. Contact the organiser for help.'),
            { status: 409 },
          );
        if (existing.status !== 'payment_pending')
          throw Object.assign(
            new Error(
              `Your company has already used its subscriber registration for ${eventYear}. Regular-price registration remains available.`,
            ),
            { status: 409 },
          );
        if (existing.email.toLowerCase() !== email)
          throw Object.assign(
            new Error(
              'Your company already has a pending discounted application. Contact the organiser for help.',
            ),
            { status: 409 },
          );
        if (invitation) {
          const [[bound]] = await db.execute('SELECT id FROM award_invitations WHERE application_id=?', [
            existing.id,
          ]);
          if (bound)
            throw Object.assign(new Error('Use the invitation originally used for this application.'), {
              status: 409,
            });
          await db.execute('UPDATE award_invitations SET application_id=? WHERE id=?', [
            existing.id,
            invitation.id,
          ]);
        }
        await db.commit();
        return res.json({
          applicationId: existing.public_id,
          status: existing.status,
          checkoutUrl: `/checkout/?pass=awards-registration&application=${encodeURIComponent(existing.public_id)}`,
        });
      }
    }
    const [application] = await db.execute(
      'INSERT INTO award_applications (public_id,categories,full_name,company,mobile,email,coordinator_name,coordinator_number,gstin,city,state,billing_address,subscriber_id,subscriber_channel,subscriber_contact_hash,subscriber_verified_at,event_year) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [
        publicId,
        JSON.stringify(categories),
        fullName,
        company,
        mobile,
        email,
        coordinatorName,
        coordinatorNumber,
        text('gstin', 30) || null,
        city,
        state,
        text('billing_address', 2000) || null,
        proof?.subscriberId || null,
        proof?.channel || null,
        proof?.contactHash || null,
        proof ? new Date(proof.verifiedAt) : null,
        eventYear,
      ],
    );
    if (proof) await reserveSubscriberBenefit(db, proof.subscriberId, eventYear, application.insertId);
    if (invitation)
      await db.execute('UPDATE award_invitations SET application_id=? WHERE id=?', [
        application.insertId,
        invitation.id,
      ]);
    if (invitation?.feeWaived) {
      const result = await registerWaivedAward(
        db,
        { ...invitation, applicationId: application.insertId },
        application.insertId,
      );
      await db.commit();
      delete req.session.subscriberProof;
      return res.status(201).json(result);
    }
    await db.commit();
    delete req.session.subscriberProof;
    res.status(201).json({
      applicationId: publicId,
      status: 'payment_pending',
      checkoutUrl: `/checkout/?pass=awards-registration&application=${encodeURIComponent(publicId)}`,
    });
  } catch (error) {
    await db.rollback();
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  } finally {
    db.release();
  }
});

publicRouter.post('/award-applications/:id/register', awardLimiter, async (req, res, next) => {
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const [[application]] = await db.execute(
      'SELECT * FROM award_applications WHERE public_id=? FOR UPDATE',
      [req.params.id],
    );
    if (!application) throw Object.assign(new Error('Application not found.'), { status: 404 });
    const { eventYear } = await currentAwardRegistration(db, true);
    if (Number(application.event_year) !== eventYear)
      throw Object.assign(new Error('This invitation belongs to a previous event.'), { status: 409 });
    const invitation = await lockAwardInvitation(
      db,
      req.session.awardInviteProof,
      application.email,
      eventYear,
      true,
    );
    const result = await registerWaivedAward(db, invitation, application.id);
    await db.commit();
    res.json(result);
  } catch (error) {
    await db.rollback();
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  } finally {
    db.release();
  }
});

publicRouter.get('/award-applications/:id/quote', async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[application]] = await connection.execute(
      "SELECT * FROM award_applications WHERE public_id=? AND status='payment_pending' AND archived_at IS NULL FOR UPDATE",
      [req.params.id],
    );
    if (!application) {
      await connection.rollback();
      return res.status(404).json({ error: 'Unpaid application not found.' });
    }
    const [[product]] = await connection.execute(
      "SELECT * FROM commerce_products WHERE code='awards-registration' AND is_active=1",
    );
    if (!product) {
      await connection.rollback();
      return res.status(404).json({ error: 'Award registration is unavailable.' });
    }
    if (Number(application.event_year) !== (await currentAwardYear(connection)))
      throw Object.assign(
        new Error('This application belongs to a previous event. Contact the organiser before paying.'),
        { status: 409 },
      );
    const feeWaived = await awardWaiver(connection, req.session.awardInviteProof, application);
    const discount = feeWaived
      ? 100
      : await subscriberDiscount(connection, application, config.sessionSecret);
    if (discount && !feeWaived)
      await reserveSubscriberBenefit(
        connection,
        application.subscriber_id,
        application.event_year,
        application.id,
      );
    const pricing = feeWaived
      ? waivedAwardPricing(product.sale_price_paise, product.tax_rate)
      : awardPricing(Number(product.sale_price_paise), Number(product.tax_rate), discount);
    await connection.commit();
    res.set('Cache-Control', 'no-store').json({ ...pricing, taxRate: Number(product.tax_rate) });
  } catch (error) {
    await connection.rollback();
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  } finally {
    connection.release();
  }
});

export async function getForumContent(forum) {
  const settings = (await query('SELECT * FROM forum_settings WHERE forum=? LIMIT 1', [forum]))[0] || {};
  settings.overview_stats = parseJson(settings.overview_stats, []);
  const speakers = await query(
    'SELECT id,name,role,image_url AS image,event_year,is_featured,sort_order FROM speakers WHERE forum=? AND is_published=1 ORDER BY is_featured DESC,sort_order,id',
    [forum],
  );
  const agenda = await query(
    'SELECT id,number,title,subtitle,body,sort_order FROM agenda_items WHERE forum=? AND is_visible=1 ORDER BY sort_order,id',
    [forum],
  );
  const gallery = await query(
    'SELECT id,image_url AS image,image_alt AS alt,target_url,event_year,sort_order FROM gallery_items WHERE forum=? AND is_visible=1 ORDER BY event_year DESC,sort_order,id',
    [forum],
  );
  const editions = speakerEditions(speakers, settings.speaker_event_year);
  return { settings, speakers: editions.pastSpeakers, ...editions, agenda, gallery };
}

publicRouter.get('/forum/:forum', async (req, res, next) => {
  try {
    const forum = String(req.params.forum);
    if (!['india', 'south'].includes(forum)) return res.status(404).json({ error: 'Forum not found' });
    if (forum === 'south' && !(await southForumVisible()))
      return res.status(404).json({ error: 'Forum not available' });
    res.json(await getForumContent(forum));
  } catch (error) {
    next(error);
  }
});

publicRouter.get('/highlights', async (req, res, next) => {
  try {
    const forum = ['india', 'south'].includes(String(req.query.forum)) ? String(req.query.forum) : 'india';
    res.json(
      await query(
        "SELECT id,forum,section,event_year,title,cover_image_url AS image,youtube_url AS url,sort_order FROM highlight_videos WHERE forum=? AND is_visible=1 ORDER BY event_year DESC,FIELD(section,'session','event'),sort_order,id",
        [forum],
      ),
    );
  } catch (error) {
    next(error);
  }
});

publicRouter.get('/testimonials', async (req, res, next) => {
  try {
    const forum = ['india', 'south'].includes(String(req.query.forum)) ? String(req.query.forum) : 'india';
    res.json(
      await query(
        'SELECT id,quote,name,role,image_url AS image,sort_order FROM exhibition_testimonials WHERE forum=? AND is_visible=1 ORDER BY sort_order,id',
        [forum],
      ),
    );
  } catch (error) {
    next(error);
  }
});

publicRouter.get('/articles', async (req, res, next) => {
  try {
    res.json(
      await query(
        "SELECT slug,title,excerpt,category,featured_image_url,COALESCE(publish_at,created_at) AS published_at FROM articles WHERE status='published' AND (publish_at IS NULL OR publish_at<=NOW()) ORDER BY published_at DESC LIMIT 100",
      ),
    );
  } catch (error) {
    next(error);
  }
});

publicRouter.get('/articles/:slug', async (req, res, next) => {
  try {
    const article = await getPublishedArticle(req.params.slug);
    if (!article) return res.status(404).json({ error: 'Article not found' });
    res.json(article);
  } catch (error) {
    next(error);
  }
});

const submissionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
});
publicRouter.post('/forms/:key/submit', submissionLimiter, async (req, res, next) => {
  try {
    const forms = await query(
      'SELECT id, title, fields, success_message, notification_email FROM forms WHERE form_key = ? AND is_active = 1 LIMIT 1',
      [req.params.key],
    );
    if (!forms[0]) return res.status(404).json({ error: 'This form is not available' });
    const fields = parseJson(forms[0].fields, []);
    const payload = {};
    const errors = {};
    for (const field of fields) {
      const value = typeof req.body[field.name] === 'string' ? req.body[field.name].trim() : '';
      if (field.required && !value) errors[field.name] = 'This field is required';
      if (field.type === 'email' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
        errors[field.name] = 'Enter a valid email';
      payload[field.name] = value.slice(0, field.maxLength || 2000);
    }
    if (Object.keys(errors).length)
      return res.status(422).json({ error: 'Please correct the highlighted fields', fields: errors });
    const result = await query(
      'INSERT INTO form_submissions (form_id, payload, ip_hash, user_agent) VALUES (?, ?, SHA2(?, 256), ?)',
      [forms[0].id, JSON.stringify(payload), req.ip, String(req.get('user-agent') || '').slice(0, 500)],
    );
    const recipient = forms[0].notification_email || config.smtp.notificationTo;
    if (recipient) {
      const text = Object.entries(payload)
        .map(([key, value]) => `${key.replaceAll('_', ' ')}: ${value}`)
        .join('\n');
      await query(
        "INSERT INTO email_jobs (kind,dedupe_key,recipient,payload) VALUES ('form_notification',?,?,?)",
        [
          `form:${result.insertId}`,
          recipient,
          JSON.stringify({ subject: `${forms[0].title}: ${payload.enquiry_type || 'new submission'}`, text }),
        ],
      );
    }
    res.status(201).json({ message: forms[0].success_message });
  } catch (error) {
    next(error);
  }
});
