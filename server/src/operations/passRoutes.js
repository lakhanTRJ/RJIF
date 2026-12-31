import { participantPassLabel } from '../passLabels.js';
import { drawPassText } from '../passPdfLayout.js';
import { brandingLogoUrl, logoBuffer } from './branding.js';
import { photoForPdf } from './photos.js';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import QRCode from 'qrcode';
import PDFDocument from 'pdfkit';
import { config } from '../config.js';
import { requireCsrf } from '../security.js';
import { sha256, passToken, verifyPassToken } from '../passService.js';
import { operationsQuery as sql, withOperationsConnection } from './db.js';
import { wrap, fail, id, audit, transaction } from './transactions.js';
import { issueIndividualPass, issuePassInTransaction, resolvePass, scanToken } from './passes.js';
import { participantPhoto, assetBuffer } from './assets.js';
import { ownCompany } from './providers.js';
const passLink = (token) =>
  `${config.clientOrigin.replace(/\/$/, '')}/event-pass/#token=${encodeURIComponent(token)}`;
export const operationsPublicRouter = Router();
operationsPublicRouter.use(
  rateLimit({ windowMs: 60000, limit: 90, standardHeaders: true, legacyHeaders: false }),
);
async function publicPass(token) {
  return withOperationsConnection(async (db) => {
    const number = verifyPassToken(scanToken(token));
    if (!number) fail(404, 'Pass not found.');
    const [[record]] = await db.execute(
      'SELECT event_id FROM ops_passes WHERE pass_number=? AND credential_hash=?',
      [number, sha256(scanToken(token))],
    );
    if (!record) fail(404, 'Pass not found.');
    const { pass, participant } = await resolvePass(db, record.event_id, token);
    participant.pass_label = await participantPassLabel(db, participant);
    const [[edition]] = await db.execute(
      'SELECT id,forum,name,edition_key,starts_at,ends_at,timezone,venue,branding FROM ops_event_editions WHERE id=?',
      [record.event_id],
    );
    return { pass, participant, edition, photo: await participantPhoto(db, participant) };
  });
}
export async function renderOperationsPassPdf(token) {
  const { pass, participant, edition, photo } = await publicPass(token);
  const qr = await QRCode.toBuffer(passLink(token), { width: 420, margin: 2, errorCorrectionLevel: 'H' }),
    portrait = await photoForPdf(await assetBuffer(photo)).catch(() =>
      fail(422, 'The profile photo needs to be uploaded again before generating a PDF.'),
    );
  const logo = await logoBuffer(brandingLogoUrl(edition));
  const buffer = await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A5', margin: 30 }),
      chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    if (logo) doc.image(logo, 40, 15, { fit: [340, 90], align: 'center' });
    else
      doc
        .fillColor('#c91622')
        .fontSize(24)
        .text(
          edition.forum === 'south' ? 'Retail Jeweller South Forum' : 'Retail Jeweller India Forum',
          30,
          30,
          { align: 'center' },
        );
    doc.fillColor('#222').fontSize(13).text(edition.name, 30, 115, { width: 360, align: 'center' });
    let y = 150;
    if (portrait) {
      try {
        doc.image(portrait, 170, y, { fit: [80, 80], align: 'center' });
        y += 88;
      } catch {
        fail(422, 'The stored profile image cannot be rendered.');
      }
    }
    const name = drawPassText(doc, participant.full_name, {
      x: 30,
      y,
      width: 360,
      fontSize: 19,
      minFontSize: 11,
      maxHeight: 44,
      color: '#222',
    });
    const company = drawPassText(
      doc,
      [participant.company, participant.designation].filter(Boolean).join(' - '),
      { x: 30, y: name.bottom + 6, width: 360, fontSize: 11, minFontSize: 8.5, maxHeight: 28, color: '#222' },
    );
    const categoryTop = company.bottom + 8;
    drawPassText(doc, participant.pass_label.toUpperCase(), {
      x: 30,
      y: categoryTop,
      width: 360,
      fontSize: 10,
      minFontSize: 7,
      maxHeight: 18,
      color: '#c91622',
    });
    const footer = doc.page.height - 65;
    const qrTop = categoryTop + 22;
    const qrSize = Math.min(180, footer - 36 - qrTop);
    doc.image(qr, (doc.page.width - qrSize) / 2, qrTop, { width: qrSize });
    doc
      .fillColor('#222')
      .fontSize(9)
      .text(pass.pass_number, 30, qrTop + qrSize + 9, { width: 360, align: 'center' });
    doc.rect(0, footer, doc.page.width, 65).fill('#c91622');
    doc.page.margins.bottom = 0;
    doc
      .fillColor('#fff')
      .fontSize(9)
      .text('retailjewellerindiaforum.com', 25, footer + 10, { align: 'center', width: 370 });
    doc.text(
      new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: edition.timezone }).format(
        edition.starts_at,
      ),
      25,
      footer + 25,
      { align: 'center', width: 370 },
    );
    doc.text(edition.venue, 25, footer + 40, { align: 'center', width: 370, height: 20, ellipsis: true });
    doc.end();
  });
  return buffer;
}
for (const mode of ['view', 'photo', 'pdf'])
  operationsPublicRouter.post(
    `/pass/${mode}`,
    wrap(async (req, res) => {
      const token = scanToken(req.body.token),
        { pass, participant, edition, photo } = await publicPass(token);
      if (mode === 'photo') {
        const buffer = await assetBuffer(photo);
        if (!buffer) fail(404, 'Photo not found.');
        return res.type(photo.mime_type).set('X-Content-Type-Options', 'nosniff').send(buffer);
      }
      const display = {
        pass_number: pass.pass_number,
        full_name: participant.full_name,
        company: participant.company,
        designation: participant.designation,
        category: participant.category,
        pass_label: participant.pass_label,
        has_photo: Boolean(photo),
        edition: { ...edition, logo_url: brandingLogoUrl(edition) },
      };
      if (mode === 'view')
        return res.json({
          ...display,
          qr: await QRCode.toDataURL(passLink(token), { width: 420, margin: 2, errorCorrectionLevel: 'H' }),
        });
      const buffer = await renderOperationsPassPdf(token);
      res.type('application/pdf').attachment(`${pass.pass_number}.pdf`).send(buffer);
    }),
  );
export function mountPassManagement(router, providerRouter) {
  router.get(
    '/admin/participants/:id/passes',
    wrap(async (req, res) =>
      res.json(
        await sql(
          'SELECT id,pass_number,status,created_at FROM ops_passes WHERE participant_id=? ORDER BY id DESC',
          [id(req.params.id)],
        ),
      ),
    ),
  );
  router.get(
    '/admin/editions/:eventId/passes',
    wrap(async (req, res) =>
      res.json(
        await sql(
          'SELECT ps.id,ps.participant_id,ps.pass_number,ps.status,ps.created_at,p.full_name,p.company,p.category FROM ops_passes ps JOIN ops_participants p ON p.id=ps.participant_id WHERE ps.event_id=? ORDER BY ps.id DESC LIMIT 200',
          [id(req.params.eventId)],
        ),
      ),
    ),
  );
  router.post(
    '/admin/participants/:id/approval',
    requireCsrf,
    wrap(async (req, res) => {
      if (!['approved', 'pending', 'revoked'].includes(req.body.approval_status))
        fail(422, 'Choose a valid approval status.');
      const reason = String(req.body.reason || '').trim();
      if (!reason || reason.length > 1000) fail(422, 'Enter a review reason.');
      await transaction(async (db) => {
        const [[reference]] = await db.execute('SELECT event_id FROM ops_participants WHERE id=?', [
          id(req.params.id),
        ]);
        if (!reference) fail(404, 'Participant not found.');
        await db.execute('SELECT id FROM ops_event_editions WHERE id=? FOR UPDATE', [reference.event_id]);
        const [[p]] = await db.execute('SELECT * FROM ops_participants WHERE id=? FOR UPDATE', [
          id(req.params.id),
        ]);
        if (!p) fail(404, 'Participant not found.');
        if (req.body.approval_status === 'approved' && p.legacy_attendee_id) {
          const [[o]] = await db.execute(
            "SELECT o.id FROM order_attendees a JOIN commerce_orders o ON o.id=a.order_id WHERE a.id=? AND o.status='paid' AND (o.complimentary_approval IS NULL OR o.complimentary_approval='approved')",
            [p.legacy_attendee_id],
          );
          if (!o) fail(409, 'Use the existing payment and complimentary approval workflow first.');
        }
        await db.execute("UPDATE ops_participants SET approval_status=?,approval_mode='admin' WHERE id=?", [
          req.body.approval_status,
          p.id,
        ]);
        if (req.body.approval_status === 'approved')
          await issuePassInTransaction(db, p.event_id, p.id, req.operationsActor, { automatic: true });
        await audit(
          db,
          req.operationsActor,
          p.event_id,
          'participant_reviewed',
          'participant',
          p.id,
          { approval_status: req.body.approval_status },
          reason,
        );
      });
      res.json({ ok: true });
    }),
  );
  router.post(
    '/admin/participants/:id/pass',
    requireCsrf,
    wrap(async (req, res) => {
      const [p] = await sql('SELECT event_id FROM ops_participants WHERE id=?', [id(req.params.id)]);
      if (!p) fail(404, 'Participant not found.');
      const issued = await issueIndividualPass(p.event_id, Number(req.params.id), req.operationsActor, {
        reissue: req.body.reissue === true,
        reason: String(req.body.reason || '')
          .trim()
          .slice(0, 1000),
      });
      res.status(201).json({ id: issued.id, pass_number: issued.pass_number, url: passLink(issued.token) });
    }),
  );
  router.post(
    '/admin/passes/:id/revoke',
    requireCsrf,
    wrap(async (req, res) => {
      const reason = String(req.body.reason || '').trim();
      if (!reason || reason.length > 1000) fail(422, 'Give a revocation reason.');
      await transaction(async (db) => {
        const [[reference]] = await db.execute('SELECT event_id FROM ops_passes WHERE id=?', [
          id(req.params.id),
        ]);
        if (!reference) fail(404, 'Pass not found.');
        await db.execute('SELECT id FROM ops_event_editions WHERE id=? FOR UPDATE', [reference.event_id]);
        const [[pass]] = await db.execute('SELECT * FROM ops_passes WHERE id=? FOR UPDATE', [
          id(req.params.id),
        ]);
        if (!pass) fail(404, 'Pass not found.');
        await db.execute("UPDATE ops_passes SET status='revoked' WHERE id=?", [pass.id]);
        if (pass.legacy_pass_id)
          await db.execute("UPDATE digital_passes SET status='cancelled' WHERE id=?", [pass.legacy_pass_id]);
        await audit(db, req.operationsActor, pass.event_id, 'pass_revoked', 'pass', pass.id, {}, reason);
      });
      res.json({ ok: true });
    }),
  );
  providerRouter.get(
    '/editions/:eventId/representatives/:id/pass',
    wrap(async (req, res) => {
      const result = await withOperationsConnection(async (db) => {
        const [[rep]] = await db.execute(
          'SELECT r.organisation_id,p.event_id FROM ops_representatives r JOIN ops_participants p ON p.id=r.participant_id WHERE p.id=? AND p.event_id=?',
          [id(req.params.id), id(req.params.eventId)],
        );
        if (!rep) fail(404, 'Representative not found.');
        await ownCompany(db, req.operationsActor, rep.event_id, rep.organisation_id);
        const [[pass]] = await db.execute(
          "SELECT * FROM ops_passes WHERE participant_id=? AND status='active' ORDER BY id DESC LIMIT 1",
          [req.params.id],
        );
        if (!pass) fail(404, 'An approved event pass has not been issued yet.');
        const token = passToken(pass.pass_number);
        await resolvePass(db, rep.event_id, token);
        return { url: passLink(token), pass_number: pass.pass_number };
      });
      res.json(result);
    }),
  );
}
