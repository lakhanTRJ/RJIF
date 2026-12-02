import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { pool, query } from './db.js';
import { config } from './config.js';
import { razorpayForOrder, validRazorpaySignature } from './razorpayAccounts.js';
import { orderToken, verifyOrderToken } from './passService.js';
import { assertGatewayUnpaid } from './unpaidDuplicates.js';
import { detectMediaMime } from './mediaValidation.js';
import {
  serviceBooking,
  serviceChecklist,
  serviceFileTypes,
  serviceError,
  boothStatusAfterEdit,
} from './serviceProviderRules.js';

const privateRoot = path.resolve(config.uploadDir, '../service-provider-private');
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
const parse = (value) => (typeof value === 'string' ? JSON.parse(value) : value);
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: true,
  legacyHeaders: false,
});
const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
});
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 6, fields: 15, fieldSize: 16000 },
}).fields(Object.keys(serviceFileTypes).map((name) => ({ name, maxCount: 1 })));
async function gatewayFetch(endpoint, account, body) {
  const response = await fetch(`https://api.razorpay.com/v1/${endpoint}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Basic ${Buffer.from(`${account.keyId}:${account.keySecret}`).toString('base64')}`,
      'Content-Type': 'application/json',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok)
    throw serviceError('Unable to complete payment verification with Razorpay. Please try again.', 503);
  return response.json();
}
function bookingReply(row) {
  return {
    reference: row.public_id,
    token: orderToken(row.public_id),
    status: row.status,
    total_paise: Number(row.total_paise),
    ...(row.payment_method === 'razorpay' && row.provider_order_id && row.status !== 'paid'
      ? {
          gateway: {
            key: row.razorpay_key_id,
            order_id: row.provider_order_id,
            amount: Number(row.total_paise),
            currency: row.currency,
          },
        }
      : {}),
  };
}
export async function finalizeServicePayment(orderId, payment, account) {
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const [[booking]] = await db.execute(
      'SELECT * FROM service_bookings WHERE provider_order_id=? FOR UPDATE',
      [orderId],
    );
    if (!booking) throw serviceError('Booth booking not found.', 404);
    if (
      booking.razorpay_key_id !== account.keyId ||
      payment.order_id !== orderId ||
      Number(payment.amount) !== Number(booking.total_paise) ||
      payment.currency !== booking.currency
    )
      throw serviceError('Payment does not match this booth booking.', 409);
    if (payment.status !== 'captured')
      throw serviceError('Payment is awaiting capture. Please check again shortly.', 409);
    if (booking.status === 'paid') {
      await db.commit();
      return 'paid';
    }
    const [[booth]] = await db.execute('SELECT * FROM service_booths WHERE code=? FOR UPDATE', [
      booking.booth_code,
    ]);
    const canConfirm = Number(booth.active_booking_id) === Number(booking.id) || booth.status === 'available';
    const status = canConfirm ? 'paid' : 'payment_review';
    await db.execute(
      'UPDATE service_bookings SET status=?,provider_payment_id=?,paid_at=COALESCE(paid_at,NOW()) WHERE id=?',
      [status, payment.id, booking.id],
    );
    if (canConfirm)
      await db.execute(
        "UPDATE service_booths SET status='booked',active_booking_id=?,allocation_name=? WHERE code=?",
        [booking.id, booking.company, booking.booth_code],
      );
    await db.commit();
    return status;
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    db.release();
  }
}
export function mountServiceProviderPublic(router) {
  router.get('/service-provider/booths', async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store');
      res.json(
        await query(
          'SELECT code,tier,status,allocation_name,details,booth_name,price_paise,type_name,size_text,includes_text FROM service_booths ORDER BY code',
        ),
      );
    } catch (error) {
      next(error);
    }
  });
  router.post('/service-provider/bookings', limiter, async (req, res, next) => {
    const db = await pool.getConnection();
    try {
      await db.beginTransaction();
      const code = String(req.body.booth_code || '');
      const [[booth]] = await db.execute('SELECT * FROM service_booths WHERE code=? FOR UPDATE', [code]);
      const input = serviceBooking(req.body, booth);
      const requestHash = hash(JSON.stringify({ code, ...input }));
      const [[existing]] = await db.execute(
        'SELECT * FROM service_bookings WHERE idempotency_key=? FOR UPDATE',
        [input.idempotency_key],
      );
      if (existing) {
        if (existing.request_hash !== requestHash)
          throw serviceError('This booking attempt has different details. Start a new booking.', 409);
        await db.commit();
        return res.json(bookingReply(existing));
      }
      if (booth.status !== 'available')
        throw serviceError('This booth has already been reserved. Please choose another booth.', 409);
      if (input.payment_method === 'razorpay' && (!config.razorpay.keyId || !config.razorpay.keySecret))
        throw serviceError('Online payment is temporarily unavailable. Please contact the organiser.', 503);
      const publicId = crypto.randomUUID();
      const gateway =
        input.payment_method === 'razorpay'
          ? await gatewayFetch('orders', config.razorpay, {
              amount: input.total,
              currency: 'INR',
              receipt: publicId,
              notes: { service_booking: publicId, booth: code },
            })
          : null;
      const status = gateway ? 'payment_created' : 'awaiting_bank';
      const [created] = await db.execute(
        'INSERT INTO service_bookings (public_id,idempotency_key,request_hash,booth_code,company,full_name,email,phone,gstin,addons,subtotal_paise,tax_paise,total_paise,payment_method,status,razorpay_key_id,provider_order_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [
          publicId,
          input.idempotency_key,
          requestHash,
          code,
          input.company,
          input.full_name,
          input.email,
          input.phone,
          input.gstin,
          JSON.stringify(input.addons),
          input.subtotal,
          input.tax,
          input.total,
          input.payment_method,
          status,
          gateway ? config.razorpay.keyId : null,
          gateway?.id || null,
        ],
      );
      await db.execute(
        "UPDATE service_booths SET status='reserved',active_booking_id=?,allocation_name=? WHERE code=?",
        [created.insertId, input.company, code],
      );
      await db.commit();
      res.status(201).json(
        bookingReply({
          public_id: publicId,
          status,
          payment_method: input.payment_method,
          provider_order_id: gateway?.id,
          total_paise: input.total,
          razorpay_key_id: config.razorpay.keyId,
          currency: 'INR',
        }),
      );
    } catch (error) {
      await db.rollback();
      if (error.status) return res.status(error.status).json({ error: error.message });
      if (error.code === 'ER_DUP_ENTRY')
        return res.status(409).json({ error: 'This booking is already being processed. Please try again.' });
      next(error);
    } finally {
      db.release();
    }
  });
  router.get('/service-provider/bookings/:token', limiter, async (req, res, next) => {
    try {
      const publicId = verifyOrderToken(req.params.token);
      if (!publicId) throw serviceError('Booking not found.', 404);
      const [row] = await query('SELECT * FROM service_bookings WHERE public_id=?', [publicId]);
      if (!row) throw serviceError('Booking not found.', 404);
      res.set('Cache-Control', 'no-store');
      res.json(bookingReply(row));
    } catch (error) {
      if (error.status) return res.status(error.status).json({ error: error.message });
      next(error);
    }
  });
  router.post('/service-provider/payments/verify', limiter, async (req, res, next) => {
    try {
      const {
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signature,
      } = req.body;
      const [row] = await query('SELECT * FROM service_bookings WHERE provider_order_id=?', [
        String(orderId || ''),
      ]);
      if (!row) throw serviceError('Booking not found.', 404);
      const account = razorpayForOrder(row, config);
      if (!validRazorpaySignature(account.keySecret, `${orderId}|${paymentId}`, signature))
        throw serviceError('Invalid payment signature.', 400);
      const payment = await gatewayFetch(`payments/${encodeURIComponent(paymentId)}`, account);
      res.json({ status: await finalizeServicePayment(orderId, payment, account) });
    } catch (error) {
      if (error.status) return res.status(error.status).json({ error: error.message });
      next(error);
    }
  });
  router.post(
    '/service-provider/checklist',
    uploadLimiter,
    (req, res, next) =>
      upload(req, res, (error) =>
        error
          ? res.status(422).json({ error: 'Upload six PDF/PNG/JPEG files, each no larger than 8 MB.' })
          : next(),
      ),
    async (req, res, next) => {
      const saved = [];
      try {
        const input = serviceChecklist(req.body);
        const files = {};
        for (const [field, types] of Object.entries(serviceFileTypes)) {
          const file = req.files?.[field]?.[0];
          const mime = file && detectMediaMime(file.buffer);
          if (!file || !types.includes(mime))
            throw serviceError(`Upload a valid file for ${field.replaceAll('_', ' ')}.`);
          files[field] = {
            name: file.originalname.replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 120),
            mime,
            size: file.size,
            stored:
              crypto.randomUUID() +
              { 'application/pdf': '.pdf', 'image/png': '.png', 'image/jpeg': '.jpg' }[mime],
          };
        }
        await fs.mkdir(privateRoot, { recursive: true, mode: 0o750 });
        for (const [field, meta] of Object.entries(files)) {
          const target = path.join(privateRoot, meta.stored);
          await fs.writeFile(target, req.files[field][0].buffer, { flag: 'wx', mode: 0o640 });
          saved.push(target);
        }
        const publicId = crypto.randomUUID();
        await query(
          'INSERT INTO service_submissions (public_id,company,full_name,email,phone,gstin,booth_code,details,files) VALUES (?,?,?,?,?,?,?,?,?)',
          [
            publicId,
            input.company,
            input.full_name,
            input.email,
            input.phone,
            input.gstin,
            input.booth_code,
            JSON.stringify(input.details),
            JSON.stringify(files),
          ],
        );
        res.status(201).json({ reference: publicId });
      } catch (error) {
        await Promise.all(saved.map((file) => fs.unlink(file).catch(() => {})));
        if (error.status) return res.status(error.status).json({ error: error.message });
        next(error);
      }
    },
  );
}

export function mountServiceProviderAdmin(router, requireAdministrator, requireCsrf) {
  router.get('/service-provider', requireAdministrator, async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store');
      res.json({
        booths: await query('SELECT * FROM service_booths ORDER BY code'),
        bookings: await query('SELECT * FROM service_bookings ORDER BY id DESC LIMIT 500'),
        submissions: await query('SELECT * FROM service_submissions ORDER BY id DESC LIMIT 500'),
      });
    } catch (error) {
      next(error);
    }
  });
  router.put('/service-provider/booths/:code', requireAdministrator, requireCsrf, async (req, res, next) => {
    const db = await pool.getConnection();
    try {
      const name = String(req.body.allocation_name || '').trim();
      const details = String(req.body.details || '').trim();
      if (name.length > 255 || details.length > 3000)
        throw serviceError('Use up to 255 characters for the name and 3000 for details.');
      await db.beginTransaction();
      const [[row]] = await db.execute('SELECT * FROM service_booths WHERE code=? FOR UPDATE', [
        req.params.code,
      ]);
      if (!row) throw serviceError('Booth not found.', 404);
      const fields = {};
      for (const key of ['booth_name', 'type_name', 'size_text', 'includes_text']) {
        fields[key] = req.body[key] === undefined ? row[key] : String(req.body[key] || '').trim();
        if (!fields[key] || fields[key].length > (key === 'includes_text' ? 3000 : 255))
          throw serviceError('Enter a booth name, type, size and includes within the field limits.');
      }
      let price = row.price_paise;
      if (req.body.price !== undefined) {
        const value = String(req.body.price).trim();
        if (!value && !['blue', 'green'].includes(row.tier)) price = null;
        else {
          if (!/^\d{1,7}(\.\d{1,2})?$/.test(value) || Number(value) <= 0)
            throw serviceError('Enter a positive price in rupees with up to two decimal places.');
          price = Math.round(Number(value) * 100);
        }
      }
      await db.execute(
        'UPDATE service_booths SET allocation_name=?,details=?,booth_name=?,price_paise=?,type_name=?,size_text=?,includes_text=?,status=? WHERE code=?',
        [
          name || null,
          details || null,
          fields.booth_name,
          price,
          fields.type_name,
          fields.size_text,
          fields.includes_text,
          boothStatusAfterEdit(row, name),
          row.code,
        ],
      );
      await db.execute(
        'INSERT INTO admin_audit_log (admin_user_id,action,entity_type,entity_id,metadata) VALUES (?,?,?,?,?)',
        [
          req.session.adminId,
          'service_booth_updated',
          'service_booth',
          row.code,
          JSON.stringify({ allocation_name: name, details, status: boothStatusAfterEdit(row, name) }),
        ],
      );
      await db.commit();
      res.json({ ok: true });
    } catch (error) {
      await db.rollback();
      if (error.status) return res.status(error.status).json({ error: error.message });
      next(error);
    } finally {
      db.release();
    }
  });
  router.get(
    '/service-provider/submissions/:id/files/:field',
    requireAdministrator,
    async (req, res, next) => {
      try {
        const [row] = await query('SELECT files FROM service_submissions WHERE id=?', [req.params.id]);
        const meta = row && parse(row.files)[req.params.field];
        if (
          !meta ||
          !Object.hasOwn(serviceFileTypes, req.params.field) ||
          path.basename(meta.stored) !== meta.stored
        )
          throw serviceError('File not found.', 404);
        res.set('Cache-Control', 'private, no-store');
        res.download(path.join(privateRoot, meta.stored), meta.name, { dotfiles: 'allow' });
      } catch (error) {
        if (error.status) return res.status(error.status).json({ error: error.message });
        next(error);
      }
    },
  );
  router.post(
    '/service-provider/bookings/:id/:action',
    requireAdministrator,
    requireCsrf,
    async (req, res, next) => {
      const db = await pool.getConnection();
      try {
        await db.beginTransaction();
        const [[row]] = await db.execute('SELECT * FROM service_bookings WHERE id=? FOR UPDATE', [
          req.params.id,
        ]);
        if (!row) throw serviceError('Booking not found.', 404);
        if (['paid', 'payment_review'].includes(row.status) || row.paid_at)
          throw serviceError('This booking has a payment and cannot be changed here.', 409);
        if (req.params.action === 'mark-paid') {
          if (row.payment_method !== 'bank' || row.status !== 'awaiting_bank')
            throw serviceError('Only bank-transfer bookings awaiting payment can be confirmed.', 409);
          const amount = String(req.body.amount_received || '');
          const reference = String(req.body.reference || '').trim();
          if (
            !/^\d+(?:\.\d{1,2})?$/.test(amount) ||
            Math.round(Number(amount) * 100) !== Number(row.total_paise) ||
            !reference ||
            reference.length > 255
          )
            throw serviceError('Enter the exact received amount and bank transaction reference.');
          const [[booth]] = await db.execute('SELECT * FROM service_booths WHERE code=? FOR UPDATE', [
            row.booth_code,
          ]);
          if (Number(booth.active_booking_id) !== Number(row.id))
            throw serviceError('The booth allocation has changed. Reconcile this booking first.', 409);
          await db.execute(
            "UPDATE service_bookings SET status='paid',payment_reference=?,paid_at=NOW() WHERE id=?",
            [reference, row.id],
          );
          await db.execute("UPDATE service_booths SET status='booked' WHERE code=?", [row.booth_code]);
        } else if (req.params.action === 'cancel') {
          if (row.status === 'cancelled') {
            await db.commit();
            return res.json({ ok: true });
          }
          if (row.provider_order_id) await assertGatewayUnpaid(row, razorpayForOrder(row, config));
          await db.execute("UPDATE service_bookings SET status='cancelled' WHERE id=?", [row.id]);
          await db.execute(
            "UPDATE service_booths SET status='available',active_booking_id=NULL,allocation_name=NULL WHERE code=? AND active_booking_id=?",
            [row.booth_code, row.id],
          );
        } else throw serviceError('Unknown action.', 404);
        await db.execute(
          'INSERT INTO admin_audit_log (admin_user_id,action,entity_type,entity_id,metadata) VALUES (?,?,?,?,?)',
          [
            req.session.adminId,
            `service_booking_${req.params.action}`,
            'service_booking',
            String(row.id),
            JSON.stringify({ reference: String(req.body.reference || '').slice(0, 255) }),
          ],
        );
        await db.commit();
        res.json({ ok: true });
      } catch (error) {
        await db.rollback();
        if (error.status) return res.status(error.status).json({ error: error.message });
        next(error);
      } finally {
        db.release();
      }
    },
  );
}
