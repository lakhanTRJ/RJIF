import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { requireCsrf } from '../security.js';
import { normalisePhotograph } from './photos.js';
import { privateAssetRoot } from './assets.js';
import { wrap, fail, id, transaction, audit } from './transactions.js';
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fileSize: 3 * 1024 * 1024 },
}).single('photo');
export function mountStaffPhotos(router) {
  for (const role of ['admin', 'rm']) {
    const route =
      role === 'admin'
        ? '/admin/editions/:eventId/staff/:staffId/photo'
        : '/rm/editions/:eventId/profile/photo';
    const permission = async (db, req) => {
      const staffId = role === 'admin' ? id(req.params.staffId) : req.operationsActor.id,
        eventId = id(req.params.eventId);
      const [[m]] = await db.execute(
        'SELECT id FROM ops_staff_memberships WHERE event_id=? AND admin_user_id=? AND is_active=1',
        [eventId, staffId],
      );
      if (!m) fail(404, 'Staff membership not found.');
      return { staffId, eventId };
    };
    router.post(
      route,
      requireCsrf,
      (req, res, next) =>
        upload(req, res, (e) =>
          e ? res.status(422).json({ error: 'Upload one profile photo up to 3 MB.' }) : next(),
        ),
      wrap(async (req, res) => {
        const photo = await normalisePhotograph(req.file),
          key = `${crypto.randomUUID()}.jpg`;
        let saved = false,
          oldKey = null;
        try {
          await transaction(async (db) => {
            const { staffId, eventId } = await permission(db, req);
            const [[old]] = await db.execute(
              'SELECT storage_key FROM ops_staff_photos WHERE event_id=? AND staff_user_id=? FOR UPDATE',
              [eventId, staffId],
            );
            oldKey = old?.storage_key;
            await fs.mkdir(privateAssetRoot, { recursive: true, mode: 0o750 });
            await fs.writeFile(path.join(privateAssetRoot, key), photo.buffer, { flag: 'wx', mode: 0o640 });
            saved = true;
            await db.execute(
              'INSERT INTO ops_staff_photos(event_id,staff_user_id,storage_key,mime_type,content_hash) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE storage_key=VALUES(storage_key),mime_type=VALUES(mime_type),content_hash=VALUES(content_hash)',
              [
                eventId,
                staffId,
                key,
                photo.mimetype,
                crypto.createHash('sha256').update(photo.buffer).digest('hex'),
              ],
            );
            await audit(db, req.operationsActor, eventId, 'staff_photo_updated', 'staff', staffId);
          });
        } catch (e) {
          if (saved) await fs.unlink(path.join(privateAssetRoot, key)).catch(() => {});
          throw e;
        }
        if (oldKey && /^[a-f0-9-]{36}\.jpg$/.test(oldKey))
          await fs.unlink(path.join(privateAssetRoot, oldKey)).catch(() => {});
        res.status(201).json({ ok: true });
      }),
    );
    router.get(
      route,
      wrap(async (req, res) => {
        let asset;
        await transaction(async (db) => {
          const { staffId, eventId } = await permission(db, req);
          [[asset]] = await db.execute(
            'SELECT storage_key,mime_type FROM ops_staff_photos WHERE event_id=? AND staff_user_id=?',
            [eventId, staffId],
          );
        });
        if (!asset || !/^[a-f0-9-]{36}\.jpg$/.test(asset.storage_key)) fail(404, 'Photo not found.');
        res.type(asset.mime_type).sendFile(asset.storage_key, { root: privateAssetRoot });
      }),
    );
  }
}
