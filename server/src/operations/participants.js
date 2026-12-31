import { registrationImportCandidates } from './importCandidates.js';
import { normalisePhotograph } from './photos.js';
import { linkLegacyPasses } from './passes.js';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { config } from '../config.js';
import { detectMediaMime } from '../mediaValidation.js';
import { requireCsrf } from '../security.js';
import { operationsQuery, withOperationsConnection } from './db.js';
import { operationError, requireOperationRole, eventDateKey } from './policy.js';
function editionId(value) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw operationError(422, 'Select a valid edition.');
  return id;
}
const fail = (status, message) => {
  throw operationError(status, message);
};
const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res, next);
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    if (error.code === 'LIMIT_FILE_SIZE')
      return res.status(413).json({ error: 'Use an image no larger than 3 MB.' });
    next(error);
  }
};
export const participantFields = [
  'full_name',
  'designation',
  'company',
  'email',
  'mobile',
  'whatsapp',
  'city',
  'state',
  'country',
  'business_category',
  'service_interests',
  'product_interests',
];
export function participantInput(input, { partial = false } = {}) {
  const result = {};
  for (const key of participantFields) {
    if (partial && input[key] === undefined) continue;
    const value = input[key];
    if (key.endsWith('_interests')) {
      if (
        value !== undefined &&
        (!Array.isArray(value) ||
          value.length > 50 ||
          value.some((item) => typeof item !== 'string' || !item.trim() || item.length > 120))
      )
        fail(422, `Enter valid ${key}.`);
      result[key] = JSON.stringify(value || []);
      continue;
    }
    if (value !== undefined && typeof value !== 'string') fail(422, `Enter valid ${key}.`);
    result[key] = String(value || '').trim();
    const max = ['mobile', 'whatsapp'].includes(key)
      ? 40
      : ['city', 'state', 'country', 'business_category'].includes(key)
        ? 120
        : 255;
    if (result[key].length > max) fail(422, `${key} is too long.`);
  }
  if ((!partial || input.full_name !== undefined) && !result.full_name) fail(422, 'A full name is required.');
  if (result.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email)) fail(422, 'Enter a valid email.');
  return result;
}
export function sourceOrderIds(input) {
  if (
    !Array.isArray(input) ||
    !input.length ||
    input.length > 500 ||
    input.some((id) => !Number.isSafeInteger(id) || id < 1)
  )
    fail(422, 'Select between 1 and 500 source order IDs.');
  return [...new Set(input)].sort((a, b) => a - b);
}
export async function participantAccess(db, actor, id, { edit = false, lock = false } = {}) {
  requireOperationRole(actor, ['administrator', 'relationship_manager']);
  const [[row]] = await db.execute(
    'SELECT p.*,a.manager_user_id FROM ops_participants p LEFT JOIN ops_rm_assignments a ON a.participant_id=p.id WHERE p.id=?' +
      (lock ? ' FOR UPDATE' : ''),
    [id],
  );
  if (!row) fail(404, 'Participant not found.');
  if (actor.role === 'relationship_manager') {
    const [[membership]] = await db.execute(
      'SELECT can_edit_delegates FROM ops_staff_memberships WHERE event_id=? AND admin_user_id=? AND is_active=1' +
        (lock ? ' FOR UPDATE' : ''),
      [row.event_id, actor.id],
    );
    if (row.category !== 'delegate' || Number(row.manager_user_id) !== Number(actor.id) || !membership)
      fail(404, 'Participant not found.');
    row.can_edit_profile = Boolean(membership.can_edit_delegates);
    if (edit && !membership.can_edit_delegates) fail(403, 'Delegate editing is disabled for your account.');
  }
  if (actor.role === 'administrator') row.can_edit_profile = true;
  return row;
}
async function audit(db, actor, eventId, action, id, details = {}) {
  await db.execute(
    'INSERT INTO ops_audit_log(event_id,admin_user_id,action,entity_type,entity_id,details) VALUES (?,?,?,?,?,?)',
    [eventId, actor.id, action, 'participant', String(id), JSON.stringify(details)],
  );
}
function view(row) {
  return {
    ...row,
    service_interests:
      typeof row.service_interests === 'string'
        ? JSON.parse(row.service_interests)
        : row.service_interests || [],
    product_interests:
      typeof row.product_interests === 'string'
        ? JSON.parse(row.product_interests)
        : row.product_interests || [],
  };
}
async function sources(db, eventId, ids) {
  const [[edition]] = await db.execute('SELECT * FROM ops_event_editions WHERE id=? FOR UPDATE', [eventId]);
  if (!edition) fail(404, 'Edition not found.');
  const [orders] = await db.execute(
    `SELECT o.id,p.forum,p.kind FROM commerce_orders o JOIN commerce_products p ON p.id=o.product_id WHERE o.id IN (${ids.map(() => '?').join(',')})`,
    ids,
  );
  if (
    orders.length !== ids.length ||
    orders.some((order) => order.forum !== edition.forum || order.kind !== 'delegate_pass')
  )
    fail(422, 'All source orders must be delegate registrations for the selected forum.');
  const [attendees] = await db.execute(
    `SELECT a.*,o.company,o.status AS payment_status,o.total_paise,o.payment_method,o.complimentary_approval,o.billing_address FROM order_attendees a JOIN commerce_orders o ON o.id=a.order_id WHERE o.id IN (${ids.map(() => '?').join(',')}) ORDER BY a.id`,
    ids,
  );
  const [passes] = await db.execute(
    `SELECT dp.pass_number,dp.attendee_id FROM digital_passes dp WHERE dp.order_id IN (${ids.map(() => '?').join(',')})`,
    ids,
  );
  const year = eventDateKey(edition.starts_at, edition.timezone).slice(0, 4),
    prefix = edition.forum === 'south' ? 'RJSF' : 'RJIF';
  if (passes.some((pass) => !pass.pass_number.startsWith(`${prefix}-${year}-`)))
    fail(422, 'A source pass belongs to another event year or forum.');
  if (passes.some((pass) => !pass.attendee_id))
    fail(409, 'Some source passes have no attendee. Reconcile these records before importing.');
  return attendees;
}
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024, files: 1 },
}).single('photo');
const privateRoot = path.resolve(config.uploadDir, '../event-operations-private');
function noteInput(input) {
  const body = typeof input.body === 'string' ? input.body.trim() : '';
  if (!body || body.length > 4000) fail(422, 'Enter a note within 4000 characters.');
  const status = input.status || 'open';
  if (!['open', 'completed'].includes(status)) fail(422, 'Choose a valid follow-up status.');
  let due = null;
  if (input.follow_up_at) {
    if (
      typeof input.follow_up_at !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(input.follow_up_at) ||
      !Number.isFinite(Date.parse(input.follow_up_at))
    )
      fail(422, 'Use an ISO follow-up timestamp with a timezone offset.');
    due = new Date(input.follow_up_at);
  }
  return { body, status, due };
}
export function mountParticipants(router) {
  router.get(
    '/admin/editions/:eventId/import/candidates',
    wrap(async (req, res) => {
      requireOperationRole(req.operationsActor, ['administrator']);
      res.json(await registrationImportCandidates(Number(req.params.eventId), req.query));
    }),
  );
  router.use(
    '/rm',
    wrap(async (req, res, next) => {
      requireOperationRole(req.operationsActor, ['relationship_manager']);
      next();
    }),
  );
  for (const role of ['admin', 'rm']) {
    router.get(
      `/${role}/editions/:eventId/participants`,
      wrap(async (req, res) => {
        const id = Number(req.params.eventId),
          q = String(req.query.q || '')
            .trim()
            .slice(0, 100),
          page = Math.max(1, Math.min(100000, Number(req.query.page) || 1));
        if (!Number.isSafeInteger(id) || id < 1) fail(422, 'Select a valid edition.');
        const manager = role === 'rm',
          category = ['delegate', 'provider_representative'].includes(req.query.category)
            ? req.query.category
            : null,
          approval = ['pending', 'approved', 'revoked'].includes(req.query.approval)
            ? req.query.approval
            : null;
        const where = `p.event_id=?${category ? ' AND p.category=?' : ''}${approval ? ' AND p.approval_status=?' : ''}${manager ? " AND p.category='delegate' AND a.manager_user_id=? AND EXISTS(SELECT 1 FROM ops_staff_memberships sm WHERE sm.event_id=p.event_id AND sm.admin_user_id=? AND sm.is_active=1)" : ''} AND (p.full_name LIKE ? OR p.company LIKE ? OR p.email LIKE ? OR p.mobile LIKE ?)`;
        const values = [
          id,
          ...(category ? [category] : []),
          ...(approval ? [approval] : []),
          ...(manager ? [req.operationsActor.id, req.operationsActor.id] : []),
          ...Array(4).fill(`%${q}%`),
        ];
        const from =
          ' FROM ops_participants p LEFT JOIN ops_rm_assignments a ON a.participant_id=p.id LEFT JOIN order_attendees oa ON oa.id=p.legacy_attendee_id LEFT JOIN commerce_orders o ON o.id=oa.order_id LEFT JOIN ops_presence pr ON pr.participant_id=p.id';
        const [[count], rows] = await Promise.all([
          operationsQuery('SELECT COUNT(*) AS total' + from + ' WHERE ' + where, values),
          operationsQuery(
            `SELECT p.*,a.manager_user_id,o.status AS payment_status,pr.is_inside,(SELECT COUNT(DISTINCT m.organisation_id) FROM ops_meetings m WHERE m.participant_id=p.id AND m.status<>'cancelled') AS providers_visited,(SELECT COUNT(*) FROM ops_meetings m WHERE m.participant_id=p.id AND m.status='in_progress') AS active_meetings` +
              from +
              ' WHERE ' +
              where +
              ' ORDER BY p.full_name,p.id LIMIT 30 OFFSET ' +
              Math.floor((page - 1) * 30),
            values,
          ),
        ]);
        res.json({ total: count.total, page, items: rows.map(view) });
      }),
    );
    router.get(
      `/${role}/participants/:id`,
      wrap(async (req, res) =>
        res.json(
          view(
            await withOperationsConnection((db) => participantAccess(db, req.operationsActor, req.params.id)),
          ),
        ),
      ),
    );
    router.put(
      `/${role}/participants/:id`,
      requireCsrf,
      wrap(async (req, res) => {
        const patch = participantInput(req.body, { partial: true });
        if (!Object.keys(patch).length) fail(422, 'Choose profile fields to update.');
        await withOperationsConnection(async (db) => {
          await db.beginTransaction();
          try {
            const row = await participantAccess(db, req.operationsActor, req.params.id, {
              edit: true,
              lock: true,
            });
            await db.execute(
              `UPDATE ops_participants SET ${Object.keys(patch)
                .map((key) => `${key}=?`)
                .join(',')},updated_at=UTC_TIMESTAMP(3) WHERE id=?`,
              [...Object.values(patch), row.id],
            );
            await audit(db, req.operationsActor, row.event_id, 'participant_updated', row.id, {
              fields: Object.keys(patch),
            });
            await db.commit();
          } catch (error) {
            await db.rollback();
            throw error;
          }
        });
        res.json({ ok: true });
      }),
    );
    router.put(
      `/${role}/participants/:id/notes/:noteId`,
      requireCsrf,
      wrap(async (req, res) => {
        const { body, status, due } = noteInput(req.body);
        await withOperationsConnection(async (db) => {
          await db.beginTransaction();
          try {
            const p = await participantAccess(db, req.operationsActor, req.params.id, { lock: true });
            const [[note]] = await db.execute(
              'SELECT author_id FROM ops_participant_notes WHERE id=? AND participant_id=? FOR UPDATE',
              [req.params.noteId, p.id],
            );
            if (
              !note ||
              (req.operationsActor.role !== 'administrator' && note.author_id !== req.operationsActor.id)
            )
              fail(404, 'Note not found.');
            await db.execute('UPDATE ops_participant_notes SET body=?,status=?,follow_up_at=? WHERE id=?', [
              body,
              status,
              due,
              req.params.noteId,
            ]);
            await audit(db, req.operationsActor, p.event_id, 'participant_follow_up_updated', p.id, {
              note_id: Number(req.params.noteId),
              status,
            });
            await db.commit();
          } catch (e) {
            await db.rollback();
            throw e;
          }
        });
        res.json({ ok: true });
      }),
    );
    router.get(
      `/${role}/participants/:id/notes`,
      wrap(async (req, res) => {
        const rows = await withOperationsConnection(async (db) => {
          await participantAccess(db, req.operationsActor, req.params.id);
          return (
            await db.execute(
              'SELECT n.*,u.email AS author_email FROM ops_participant_notes n JOIN admin_users u ON u.id=n.author_id WHERE participant_id=? ORDER BY n.id DESC LIMIT 100',
              [req.params.id],
            )
          )[0];
        });
        res.json(rows);
      }),
    );
    router.post(
      `/${role}/participants/:id/notes`,
      requireCsrf,
      wrap(async (req, res) => {
        const { body, status, due } = noteInput(req.body);
        await withOperationsConnection(async (db) => {
          await db.beginTransaction();
          try {
            const row = await participantAccess(db, req.operationsActor, req.params.id, { lock: true });
            await db.execute(
              'INSERT INTO ops_participant_notes(participant_id,author_id,body,status,follow_up_at) VALUES (?,?,?,?,?)',
              [row.id, req.operationsActor.id, body, status, due],
            );
            await audit(db, req.operationsActor, row.event_id, 'participant_note_added', row.id);
            await db.commit();
          } catch (error) {
            await db.rollback();
            throw error;
          }
        });
        res.status(201).json({ ok: true });
      }),
    );
    router.post(
      `/${role}/participants/:id/photo`,
      requireCsrf,
      (req, res, next) =>
        upload(req, res, (error) =>
          error
            ? res.status(422).json({ error: 'Upload one PNG, JPEG or WebP image no larger than 3 MB.' })
            : next(),
        ),
      wrap(async (req, res) => {
        req.file = await normalisePhotograph(req.file);
        const mime = req.file && detectMediaMime(req.file.buffer),
          extension = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[mime];
        if (!extension || mime !== req.file.mimetype) fail(422, 'Upload a valid PNG, JPEG or WebP photo.');
        const key = `${crypto.randomUUID()}.${extension}`,
          filename = path.join(privateRoot, key);
        let saved = false;
        try {
          await withOperationsConnection(async (db) => {
            await db.beginTransaction();
            try {
              const row = await participantAccess(db, req.operationsActor, req.params.id, {
                edit: true,
                lock: true,
              });
              await fs.mkdir(privateRoot, { recursive: true, mode: 0o750 });
              await fs.writeFile(filename, req.file.buffer, { flag: 'wx', mode: 0o640 });
              saved = true;
              const [asset] = await db.execute(
                'INSERT INTO ops_assets(participant_id,uploaded_by,storage_key,mime_type,byte_size,content_hash) VALUES (?,?,?,?,?,?)',
                [
                  row.id,
                  req.operationsActor.id,
                  key,
                  mime,
                  req.file.size,
                  crypto.createHash('sha256').update(req.file.buffer).digest('hex'),
                ],
              );
              await db.execute('UPDATE ops_participants SET photo_asset_id=? WHERE id=?', [
                asset.insertId,
                row.id,
              ]);
              await audit(db, req.operationsActor, row.event_id, 'participant_photo_updated', row.id, {
                asset_id: asset.insertId,
              });
              await db.commit();
            } catch (error) {
              await db.rollback();
              throw error;
            }
          });
        } catch (error) {
          if (saved) await fs.unlink(filename).catch(() => {});
          throw error;
        }
        res.status(201).json({ ok: true });
      }),
    );
    router.get(
      `/${role}/participants/:id/photo`,
      wrap(async (req, res) => {
        const asset = await withOperationsConnection(async (db) => {
          const row = await participantAccess(db, req.operationsActor, req.params.id);
          const [[item]] = await db.execute(
            'SELECT storage_key,mime_type FROM ops_assets WHERE id=? AND participant_id=?',
            [row.photo_asset_id || 0, row.id],
          );
          return item;
        });
        if (!asset || !/^[a-f0-9-]{36}\.(png|jpg|webp)$/.test(asset.storage_key))
          fail(404, 'Photo not found.');
        res
          .type(asset.mime_type)
          .set('X-Content-Type-Options', 'nosniff')
          .sendFile(asset.storage_key, { root: privateRoot, dotfiles: 'deny' });
      }),
    );
  }
  router.post(
    '/admin/editions/:eventId/participants',
    requireCsrf,
    wrap(async (req, res) => {
      const input = participantInput(req.body),
        eventId = editionId(req.params.eventId);
      const created = await withOperationsConnection(async (db) => {
        await db.beginTransaction();
        try {
          const [[edition]] = await db.execute('SELECT id FROM ops_event_editions WHERE id=?', [eventId]);
          if (!edition) fail(404, 'Edition not found.');
          const fields = Object.keys(input);
          const [row] = await db.execute(
            `INSERT INTO ops_participants(public_id,event_id,${fields.join(',')}) VALUES (?,?,${fields.map(() => '?').join(',')})`,
            [crypto.randomUUID(), eventId, ...Object.values(input)],
          );
          await audit(db, req.operationsActor, eventId, 'participant_created', row.insertId, {
            source: 'manual',
            approval_status: 'pending',
          });
          await db.commit();
          return row.insertId;
        } catch (error) {
          await db.rollback();
          throw error;
        }
      });
      res.status(201).json({ id: created });
    }),
  );
  for (const mode of ['preview', 'confirm'])
    router.post(
      `/admin/editions/:eventId/import/${mode}`,
      requireCsrf,
      wrap(async (req, res) => {
        const ids = sourceOrderIds(req.body.source_order_ids),
          eventId = editionId(req.params.eventId);
        const result = await withOperationsConnection(async (db) => {
          await db.beginTransaction();
          try {
            const attendees = await sources(db, eventId, ids);
            if (mode === 'preview') {
              await db.rollback();
              return {
                source_order_ids: ids,
                total: attendees.length,
                items: attendees.map((row) => ({
                  attendee_id: row.id,
                  order_id: row.order_id,
                  full_name: row.full_name,
                  company: row.company,
                  email: row.email,
                  payment_status: row.payment_status,
                })),
              };
            }
            let imported = 0,
              existing = 0;
            for (const row of attendees) {
              const [[present]] = await db.execute(
                'SELECT id FROM ops_participants WHERE event_id=? AND legacy_attendee_id=? FOR UPDATE',
                [eventId, row.id],
              );
              if (present) {
                await linkLegacyPasses(db, eventId, row.id);
                existing++;
                continue;
              }
              await db.execute(
                `INSERT INTO ops_participants(public_id,event_id,legacy_attendee_id,registration_type,approval_status,full_name,company,email,mobile,approval_mode) VALUES (?,?,?,?,?,?,?,?,?,'commerce')`,
                [
                  crypto.randomUUID(),
                  eventId,
                  row.id,
                  row.total_paise === 0
                    ? 'complimentary'
                    : ['neft', 'rtgs', 'bank_transfer', 'cash', 'cheque', 'upi', 'other'].includes(
                          row.payment_method,
                        )
                      ? 'manual'
                      : 'paid',
                  row.payment_status === 'paid' &&
                  (!row.complimentary_approval || row.complimentary_approval === 'approved')
                    ? 'approved'
                    : 'pending',
                  row.full_name,
                  row.company || '',
                  row.email,
                  row.phone,
                ],
              );
              await linkLegacyPasses(db, eventId, row.id);
              imported++;
            }
            await audit(db, req.operationsActor, eventId, 'participants_imported', String(eventId), {
              source_order_ids: ids,
              imported,
              existing,
            });
            await db.commit();
            return { imported, existing, total: attendees.length };
          } catch (error) {
            await db.rollback();
            throw error;
          }
        });
        res.json(result);
      }),
    );
}
