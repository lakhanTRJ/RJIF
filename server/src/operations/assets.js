import { normalisePhotograph } from './photos.js';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { config } from '../config.js';
import { detectMediaMime } from '../mediaValidation.js';
import { requireCsrf } from '../security.js';
import { withOperationsConnection } from './db.js';
import { transaction, wrap, fail, id, audit } from './transactions.js';
import { ownCompany } from './providers.js';
import { gateAccess } from './attendance.js';
import { operatorAccess } from './meetings.js';
import { resolvePass, validParticipant } from './passes.js';
export const privateAssetRoot = path.resolve(config.uploadDir, '../event-operations-private');
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024, files: 1 },
}).single('file');
const receive = (req, res, next) =>
  upload(req, res, (e) =>
    e
      ? res
          .status(e.code === 'LIMIT_FILE_SIZE' ? 413 : 422)
          .json({ error: 'Upload one supported file up to 12 MB.' })
      : next(),
  );
const extensions = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};
export async function participantPhoto(db, participant) {
  const [[asset]] = await db.execute(
    'SELECT storage_key,mime_type FROM ops_assets WHERE id=? AND participant_id=?',
    [participant.photo_asset_id || 0, participant.id],
  );
  return asset;
}
export async function assetBuffer(asset) {
  if (!asset || !/^[a-f0-9-]{36}\.(png|jpg|webp|pdf)$/.test(asset.storage_key)) return null;
  return fs.readFile(path.join(privateAssetRoot, asset.storage_key));
}
function sendFile(res, asset, download = false) {
  if (!asset || !/^[a-f0-9-]{36}\.(png|jpg|webp|pdf)$/.test(asset.storage_key)) fail(404, 'File not found.');
  res.type(asset.mime_type).set('X-Content-Type-Options', 'nosniff');
  if (download) res.attachment(asset.original_name || 'download');
  return res.sendFile(asset.storage_key, { root: privateAssetRoot, dotfiles: 'deny' });
}
export function mountProviderAssets(router) {
  router.post(
    '/photos/delegate',
    requireCsrf,
    wrap(async (req, res) => {
      const asset = await withOperationsConnection(async (db) => {
        await operatorAccess(db, req.operationsActor, req.body.membership_id, req.body.event_id);
        const { participant } = await resolvePass(db, req.body.event_id, req.body.credential, {
          allowManual: true,
        });
        if (participant.category !== 'delegate') fail(404, 'Delegate not found.');
        return participantPhoto(db, participant);
      });
      sendFile(res, asset);
    }),
  );
  router.post(
    '/editions/:eventId/representatives/:id/photo',
    requireCsrf,
    receive,
    wrap(async (req, res) => {
      req.file = await normalisePhotograph(req.file);
      const mime = req.file && detectMediaMime(req.file.buffer),
        extension = extensions[mime];
      if (
        !extension ||
        mime === 'application/pdf' ||
        mime !== req.file.mimetype ||
        req.file.size > 3 * 1024 * 1024
      )
        fail(422, 'Upload a valid profile photo up to 3 MB.');
      const key = `${crypto.randomUUID()}.${extension}`;
      let saved = false;
      try {
        await transaction(async (db) => {
          const [[representative]] = await db.execute(
            'SELECT p.id,p.event_id,r.organisation_id FROM ops_participants p JOIN ops_representatives r ON r.participant_id=p.id WHERE p.id=? AND p.event_id=? FOR UPDATE',
            [id(req.params.id), id(req.params.eventId)],
          );
          if (!representative) fail(404, 'Representative not found.');
          await ownCompany(db, req.operationsActor, representative.event_id, representative.organisation_id);
          await fs.mkdir(privateAssetRoot, { recursive: true, mode: 0o750 });
          await fs.writeFile(path.join(privateAssetRoot, key), req.file.buffer, { flag: 'wx', mode: 0o640 });
          saved = true;
          const [made] = await db.execute(
            'INSERT INTO ops_assets(participant_id,uploaded_by_provider,storage_key,mime_type,byte_size,content_hash) VALUES (?,?,?,?,?,?)',
            [
              representative.id,
              req.operationsActor.id,
              key,
              mime,
              req.file.size,
              crypto.createHash('sha256').update(req.file.buffer).digest('hex'),
            ],
          );
          await db.execute(
            "UPDATE ops_participants SET photo_asset_id=?,approval_status='pending' WHERE id=?",
            [made.insertId, representative.id],
          );
          await audit(
            db,
            req.operationsActor,
            representative.event_id,
            'representative_photo_submitted',
            'participant',
            representative.id,
          );
        });
      } catch (e) {
        if (saved) await fs.unlink(path.join(privateAssetRoot, key)).catch(() => {});
        throw e;
      }
      res.status(201).json({ ok: true });
    }),
  );
  for (const method of ['get', 'post'])
    router[method](
      '/editions/:eventId/companies/:organisationId/assets',
      ...(method === 'post' ? [requireCsrf, receive] : []),
      wrap(async (req, res) => {
        const eventId = id(req.params.eventId),
          organisationId = id(req.params.organisationId);
        if (method === 'get') {
          const rows = await withOperationsConnection(async (db) => {
            await ownCompany(db, req.operationsActor, eventId, organisationId);
            return (
              await db.execute(
                'SELECT id,kind,original_name,mime_type,byte_size,created_at FROM ops_provider_assets WHERE event_id=? AND organisation_id=? ORDER BY id DESC LIMIT 100',
                [eventId, organisationId],
              )
            )[0];
          });
          return res.json(rows);
        }
        const kind = String(req.body.kind || ''),
          mime = req.file && detectMediaMime(req.file.buffer),
          extension = extensions[mime];
        if (
          ![
            'logo',
            'catalogue',
            'brochure',
            'product_photo',
            'company_photo',
            'promotional_material',
          ].includes(kind) ||
          !extension ||
          mime !== req.file.mimetype
        )
          fail(422, 'Choose an asset type and upload a valid PNG, JPEG, WebP or PDF.');
        if (['logo', 'product_photo', 'company_photo'].includes(kind) && mime === 'application/pdf')
          fail(422, 'This asset type requires an image.');
        const key = `${crypto.randomUUID()}.${extension}`;
        let saved = false;
        try {
          await transaction(async (db) => {
            await ownCompany(db, req.operationsActor, eventId, organisationId);
            await fs.mkdir(privateAssetRoot, { recursive: true, mode: 0o750 });
            await fs.writeFile(path.join(privateAssetRoot, key), req.file.buffer, {
              flag: 'wx',
              mode: 0o640,
            });
            saved = true;
            const [asset] = await db.execute(
              'INSERT INTO ops_provider_assets(event_id,organisation_id,kind,storage_key,original_name,mime_type,byte_size,content_hash,uploaded_by_provider) VALUES (?,?,?,?,?,?,?,?,?)',
              [
                eventId,
                organisationId,
                kind,
                key,
                path
                  .basename(req.file.originalname)
                  .split('')
                  .filter((c) => c.charCodeAt(0) >= 32)
                  .join('')
                  .slice(0, 255),
                mime,
                req.file.size,
                crypto.createHash('sha256').update(req.file.buffer).digest('hex'),
                req.operationsActor.id,
              ],
            );
            await audit(
              db,
              req.operationsActor,
              eventId,
              'provider_asset_uploaded',
              'provider_asset',
              asset.insertId,
              { kind },
            );
          });
        } catch (e) {
          if (saved) await fs.unlink(path.join(privateAssetRoot, key)).catch(() => {});
          throw e;
        }
        res.status(201).json({ ok: true });
      }),
    );
  router.get(
    '/assets/:id',
    wrap(async (req, res) => {
      const asset = await withOperationsConnection(async (db) => {
        const [[asset]] = await db.execute('SELECT * FROM ops_provider_assets WHERE id=?', [
          id(req.params.id),
        ]);
        if (!asset) fail(404, 'File not found.');
        await ownCompany(db, req.operationsActor, asset.event_id, asset.organisation_id);
        return asset;
      });
      sendFile(res, asset, true);
    }),
  );
}
export function mountAdminAssets(router) {
  router.post(
    '/admin/editions/:eventId/providers/:organisationId/assets',
    requireCsrf,
    receive,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        organisationId = id(req.params.organisationId);
      const kind = String(req.body.kind || ''),
        mime = req.file && detectMediaMime(req.file.buffer),
        extension = extensions[mime];
      if (
        !['logo', 'catalogue', 'brochure', 'product_photo', 'company_photo', 'promotional_material'].includes(
          kind,
        ) ||
        !extension ||
        mime !== req.file.mimetype
      )
        fail(422, 'Choose an asset type and upload a valid PNG, JPEG, WebP or PDF.');
      if (['logo', 'product_photo', 'company_photo'].includes(kind) && mime === 'application/pdf')
        fail(422, 'This asset type requires an image.');
      const key = `${crypto.randomUUID()}.${extension}`;
      let saved = false;
      try {
        await transaction(async (db) => {
          const [[profile]] = await db.execute(
            'SELECT id FROM ops_provider_profiles WHERE event_id=? AND organisation_id=? FOR UPDATE',
            [eventId, organisationId],
          );
          if (!profile) fail(404, 'Provider not found.');
          await fs.mkdir(privateAssetRoot, { recursive: true, mode: 0o750 });
          await fs.writeFile(path.join(privateAssetRoot, key), req.file.buffer, {
            flag: 'wx',
            mode: 0o640,
          });
          saved = true;
          const [asset] = await db.execute(
            'INSERT INTO ops_provider_assets(event_id,organisation_id,kind,storage_key,original_name,mime_type,byte_size,content_hash,uploaded_by_admin) VALUES (?,?,?,?,?,?,?,?,?)',
            [
              eventId,
              organisationId,
              kind,
              key,
              path
                .basename(req.file.originalname)
                .split('')
                .filter((c) => c.charCodeAt(0) >= 32)
                .join('')
                .slice(0, 255),
              mime,
              req.file.size,
              crypto.createHash('sha256').update(req.file.buffer).digest('hex'),
              req.operationsActor.id,
            ],
          );
          await audit(
            db,
            req.operationsActor,
            eventId,
            'provider_asset_uploaded',
            'provider_asset',
            asset.insertId,
            { kind },
          );
        });
      } catch (e) {
        if (saved) await fs.unlink(path.join(privateAssetRoot, key)).catch(() => {});
        throw e;
      }
      res.status(201).json({ ok: true });
    }),
  );
  router.get(
    '/admin/editions/:eventId/providers/:organisationId/assets',
    wrap(async (req, res) =>
      res.json(
        await withOperationsConnection(
          async (db) =>
            (
              await db.execute(
                'SELECT id,kind,original_name,mime_type,byte_size,is_approved FROM ops_provider_assets WHERE event_id=? AND organisation_id=? ORDER BY id DESC LIMIT 100',
                [id(req.params.eventId), id(req.params.organisationId)],
              )
            )[0],
        ),
      ),
    ),
  );
  router.put(
    '/admin/provider-assets/:id/approval',
    requireCsrf,
    wrap(async (req, res) => {
      if (typeof req.body.is_approved !== 'boolean') fail(422, 'Choose approval status.');
      await transaction(async (db) => {
        const [[asset]] = await db.execute('SELECT event_id FROM ops_provider_assets WHERE id=? FOR UPDATE', [
          id(req.params.id),
        ]);
        if (!asset) fail(404, 'Asset not found.');
        await db.execute('UPDATE ops_provider_assets SET is_approved=?,approved_by=? WHERE id=?', [
          req.body.is_approved ? 1 : 0,
          req.operationsActor.id,
          req.params.id,
        ]);
        await audit(
          db,
          req.operationsActor,
          asset.event_id,
          'provider_asset_reviewed',
          'provider_asset',
          req.params.id,
          { is_approved: req.body.is_approved },
        );
      });
      res.json({ ok: true });
    }),
  );
  router.get(
    '/rm/editions/:eventId/provider-assets/:id',
    wrap(async (req, res) => {
      const asset = await withOperationsConnection(async (db) => {
        const [[asset]] = await db.execute(
          "SELECT a.* FROM ops_provider_assets a JOIN ops_provider_profiles p ON p.event_id=a.event_id AND p.organisation_id=a.organisation_id WHERE a.id=? AND a.event_id=? AND a.is_approved=1 AND (p.approval_status='approved' OR p.approved_details IS NOT NULL) AND EXISTS(SELECT 1 FROM ops_staff_memberships m WHERE m.event_id=a.event_id AND m.admin_user_id=? AND m.is_active=1)",
          [id(req.params.id), id(req.params.eventId), req.operationsActor.id],
        );
        return asset;
      });
      sendFile(res, asset, true);
    }),
  );

  router.get(
    '/gate/editions/:eventId/participants/:id/photo',
    wrap(async (req, res) => {
      const asset = await withOperationsConnection(async (db) => {
        await gateAccess(db, req.operationsActor, req.params.eventId);
        const p = await validParticipant(db, req.params.id, req.params.eventId);
        return participantPhoto(db, p);
      });
      sendFile(res, asset);
    }),
  );
  router.get(
    '/admin/provider-assets/:id',
    wrap(async (req, res) => {
      const asset = await withOperationsConnection(
        async (db) =>
          (await db.execute('SELECT * FROM ops_provider_assets WHERE id=?', [id(req.params.id)]))[0][0],
      );
      sendFile(res, asset, true);
    }),
  );
}
