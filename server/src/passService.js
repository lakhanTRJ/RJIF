import { drawPassText } from './passPdfLayout.js';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import PDFDocument from 'pdfkit';
import nodemailer from 'nodemailer';
import { config } from './config.js';
import { pool, query } from './db.js';

const sign = (value, key) => crypto.createHmac('sha256', key).update(value).digest('base64url');
const safeEqual = (a, b) => {
  const left = Buffer.from(a),
    right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};
export const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
function signedToken(id, kind) {
  const version = config.activePassSigningKey,
    key = config.passSigningKeys[version];
  if (!key) throw new Error('Active pass signing key is unavailable');
  return `${version}.${id}.${sign(`${kind}:${id}`, key)}`;
}
export const orderToken = (publicId) => signedToken(publicId, 'order');
export const passToken = (passNumber) => signedToken(passNumber, 'pass');

function verifySigned(token, kind) {
  const value = String(token || ''),
    parts = value.split('.');
  if (parts.length === 3) {
    const [version, id, signature] = parts,
      key = config.passSigningKeys[version];
    if (!key) return null;
    const expected = sign(`${kind}:${id}`, key);
    return safeEqual(signature, expected) ? id : null;
  }
  // Transitional validation for links issued before dedicated signing keys.
  const split = value.lastIndexOf('.');
  if (split < 1) return null;
  const id = value.slice(0, split),
    signature = value.slice(split + 1),
    expected = sign(`${kind}:${id}`, config.sessionSecret);
  return safeEqual(signature, expected) ? id : null;
}
export const verifyOrderToken = (token) => verifySigned(token, 'order');
export const verifyPassToken = (token) => verifySigned(token, 'pass');
export function tokenFromScan(value) {
  const raw = String(value || '').trim();
  try {
    const url = new URL(raw);
    return url.searchParams.get('token') || url.pathname.split('/').filter(Boolean).at(-1) || raw;
  } catch {
    return raw;
  }
}
const publicPassUrl = (token) =>
  `${config.clientOrigin.replace(/\/$/, '')}/delegate-pass/?token=${encodeURIComponent(token)}`;

export async function issuePassesForOrder(orderId) {
  const connection = await pool.getConnection();
  const issued = [];
  try {
    await connection.beginTransaction();
    const [[order]] = await connection.execute(
      "SELECT o.*,p.forum,p.member_count,fs.event_date FROM commerce_orders o JOIN commerce_products p ON p.id=o.product_id LEFT JOIN forum_settings fs ON fs.forum=p.forum WHERE o.id=? AND o.status='paid' AND (o.complimentary_approval IS NULL OR o.complimentary_approval='approved') FOR UPDATE",
      [orderId],
    );
    if (!order) {
      await connection.rollback();
      return [];
    }
    const [attendees] = await connection.execute(
      'SELECT * FROM order_attendees WHERE order_id=? ORDER BY attendee_number',
      [orderId],
    );
    for (const attendee of attendees) {
      const [[existing]] = await connection.execute(
        'SELECT pass_number FROM digital_passes WHERE attendee_id=? LIMIT 1',
        [attendee.id],
      );
      if (existing) {
        issued.push(existing.pass_number);
        continue;
      }
      const prefix = order.forum === 'south' ? 'RJSF' : 'RJIF',
        year = String(order.event_date || '').match(/20\d{2}/)?.[0] || new Date().getFullYear();
      const number = `${prefix}-${year}-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
      const token = passToken(number);
      await connection.execute(
        'INSERT INTO digital_passes (order_id,attendee_id,pass_number,qr_token_hash) VALUES (?,?,?,?)',
        [orderId, attendee.id, number, sha256(token)],
      );
      issued.push(number);
    }
    await connection.commit();
    if (config.eventOperationsEnabled) {
      try {
        const { syncIssuedOrder } = await import('./operations/registrationSync.js');
        await syncIssuedOrder(orderId);
      } catch {
        console.error(
          JSON.stringify({
            level: 'error',
            type: 'operations_registration_sync',
            code: 'link_pending',
            order_id: orderId,
          }),
        );
      }
    }
    return issued;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function getPassByToken(rawToken) {
  const token = tokenFromScan(rawToken),
    number = verifyPassToken(token);
  if (!number) return null;
  const rows = await query(
    `SELECT dp.*,oa.full_name,oa.email,oa.phone,COALESCE(pl.label,'Delegate') AS pass_label,o.company,o.public_id,p.name AS product_name,p.forum,fs.event_date,fs.event_location
    FROM digital_passes dp JOIN commerce_orders o ON o.id=dp.order_id JOIN commerce_products p ON p.id=o.product_id
    LEFT JOIN order_attendees oa ON oa.id=dp.attendee_id LEFT JOIN participant_pass_labels pl ON pl.legacy_attendee_id=oa.id LEFT JOIN forum_settings fs ON fs.forum=p.forum
    WHERE dp.pass_number=? AND dp.qr_token_hash=? LIMIT 1`,
    [number, sha256(token)],
  );
  return rows[0] || null;
}

async function qrBuffer(token) {
  return QRCode.toBuffer(publicPassUrl(token), {
    type: 'png',
    width: 420,
    margin: 2,
    errorCorrectionLevel: 'H',
  });
}
export async function qrSvg(token) {
  return QRCode.toString(publicPassUrl(token), {
    type: 'svg',
    width: 420,
    margin: 2,
    errorCorrectionLevel: 'H',
  });
}
export async function passPdf(pass) {
  return renderDelegatePassPdf(pass, await qrBuffer(passToken(pass.pass_number)));
}
export function renderDelegatePassPdf(pass, qr) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const doc = new PDFDocument({ size: 'A5', margin: 40 });
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    if (pass.forum === 'south') {
      doc.rect(0, 0, doc.page.width, 120).fill('#c91622');
      doc.fillColor('#fff').fontSize(22).text('Retail Jeweller South Forum', 40, 38, { align: 'center' });
    } else {
      doc.rect(0, 0, doc.page.width, 120).fill('#fff');
      doc.image(
        fileURLToPath(
          new URL('../../client/public/reference/2027/india-forum-pass-logo.png', import.meta.url),
        ),
        40,
        12,
        { fit: [doc.page.width - 80, 96], align: 'center', valign: 'center' },
      );
      doc
        .moveTo(40, 123)
        .lineTo(doc.page.width - 40, 123)
        .lineWidth(2)
        .stroke('#c91622');
    }
    drawPassText(doc, `${pass.pass_label || 'Delegate'} PASS`.toUpperCase(), {
      x: 40,
      y: 150,
      width: doc.page.width - 80,
      fontSize: 12,
      minFontSize: 7,
      maxHeight: 20,
      characterSpacing: 2,
    });
    const width = doc.page.width - 80;
    const name = drawPassText(doc, pass.full_name || 'Delegate', {
      x: 40,
      y: 180,
      width,
      fontSize: 23,
      minFontSize: 11,
      maxHeight: 60,
    });
    const company = drawPassText(doc, pass.company, {
      x: 40,
      y: Math.max(215, name.bottom + 10),
      width,
      fontSize: 12,
      minFontSize: 9,
      maxHeight: 42,
      color: '#555',
    });
    const qrTop = Math.max(245, company.bottom + 16);
    const qrSize = Math.min(210, 455 - qrTop);
    doc.image(qr, (doc.page.width - qrSize) / 2, qrTop, { width: qrSize });
    doc.fillColor('#171717').fontSize(11).text(pass.pass_number, 40, 465, { align: 'center' });
    const footerTop = 505;
    doc.rect(0, footerTop, doc.page.width, doc.page.height - footerTop).fill('#c91622');
    doc.page.margins.bottom = 0;
    doc
      .fillColor('#fff')
      .fontSize(11)
      .text('retailjewellerindiaforum.com', 40, footerTop + 15, {
        width: doc.page.width - 80,
        align: 'center',
        lineBreak: false,
        link: 'https://retailjewellerindiaforum.com/',
      });
    doc.fontSize(10).text(pass.event_date || '', 40, footerTop + 38, {
      width: doc.page.width - 80,
      align: 'center',
      lineBreak: false,
    });
    doc.text(pass.event_location || '', 40, footerTop + 56, {
      width: doc.page.width - 80,
      align: 'center',
      height: 25,
      ellipsis: true,
    });
    doc.end();
  });
}

export async function emailOrderPasses(orderId, { sendMail } = {}) {
  if (!sendMail && (!config.smtp.host || !config.smtp.from))
    return { sent: false, reason: 'SMTP is not configured' };
  const orders = await query('SELECT * FROM commerce_orders WHERE id=? LIMIT 1', [orderId]);
  if (!orders[0]) return { sent: false, reason: 'Order not found' };
  const passes = await query(
    `SELECT dp.pass_number,oa.full_name,oa.email,oa.phone,COALESCE(pl.label,'Delegate') AS pass_label,o.company,p.name AS product_name,p.forum,fs.event_date,fs.event_location FROM digital_passes dp JOIN commerce_orders o ON o.id=dp.order_id JOIN commerce_products p ON p.id=o.product_id LEFT JOIN order_attendees oa ON oa.id=dp.attendee_id LEFT JOIN participant_pass_labels pl ON pl.legacy_attendee_id=oa.id LEFT JOIN forum_settings fs ON fs.forum=p.forum WHERE dp.order_id=?`,
    [orderId],
  );
  if (!passes.length) return { sent: false, reason: 'Attendee details are still required' };
  const transport = sendMail
    ? null
    : nodemailer.createTransport({
        host: config.smtp.host,
        port: config.smtp.port,
        secure: config.smtp.secure,
        auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.password } : undefined,
      });
  const attachments = [];
  for (const pass of passes)
    attachments.push({ filename: `${pass.pass_number}.pdf`, content: await passPdf(pass) });
  const escape = (value) =>
    String(value || '').replace(
      /[&<>"']/g,
      (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
    );
  const links = passes
    .map(
      (p) =>
        `<li><a href="${publicPassUrl(passToken(p.pass_number))}">${escape(p.full_name || p.pass_number)}</a></li>`,
    )
    .join('');
  const message = {
    from: config.smtp.from,
    to: orders[0].email,
    subject: 'Your Retail Jeweller Forum event pass',
    html: `<p>Your registration is confirmed.</p><p>Open or download each pass below. Please present its QR code at entry.</p><ul>${links}</ul>`,
    attachments,
  };
  if (sendMail) await sendMail(message);
  else await transport.sendMail(message);
  return { sent: true };
}

export async function sendGenericEmail({ to, subject, text }) {
  if (!config.smtp.host || !config.smtp.from) return { sent: false, reason: 'SMTP is not configured' };
  const transport = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.password } : undefined,
  });
  await transport.sendMail({ from: config.smtp.from, to, subject, text });
  return { sent: true };
}

export async function queuePassEmail(orderId, { force = false } = {}) {
  const order = (
    await query(
      "SELECT email FROM commerce_orders WHERE id=? AND status='paid' AND (complimentary_approval IS NULL OR complimentary_approval='approved') LIMIT 1",
      [orderId],
    )
  )[0];
  if (!order) return { queued: false, reason: 'Order not found' };
  const dedupe = force ? `delegate:${orderId}:${crypto.randomUUID()}` : `delegate:${orderId}:issued`;
  try {
    await query(
      "INSERT INTO email_jobs (kind,dedupe_key,order_id,recipient,payload) VALUES ('delegate_passes',?,?,?,JSON_OBJECT())",
      [dedupe, orderId, order.email],
    );
    return { queued: true };
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return { queued: true, duplicate: true };
    throw error;
  }
}
