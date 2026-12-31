import { mountEventEmails } from './eventEmails.js';
import { mountOperationsPassLabelAdmin } from '../passLabelAdmin.js';
import { mountProviderProfileLinks } from './providerProfileLinks.js';
import { mountCutover } from './legacy.js';
import { mountFeedback } from './feedback.js';
import { mountStaffPhotos } from './staffPhotos.js';
import { mountNotifications } from './notifications.js';
import { mountReports } from './reports.js';
import { mountDashboard } from './adminDashboard.js';
import { mountSettings } from './settings.js';
import { operationsPublicRouter, mountPassManagement } from './passRoutes.js';
import { mountProviderAssets, mountAdminAssets } from './assets.js';
import { operationsProviderRouter, mountProviderManagement } from './providers.js';
import { mountAttendance } from './attendance.js';
import { mountManagers } from './managers.js';
import { mountParticipants } from './participants.js';
import crypto from 'node:crypto';
import { Router } from 'express';
import { config } from '../config.js';
import { query } from '../db.js';
import { issueCsrf, requireCsrf } from '../security.js';
import { operationsQuery, withOperationsConnection } from './db.js';
import { editionInput, requireOperationRole } from './policy.js';
const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res, next);
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    if (error.code === 'ER_DUP_ENTRY')
      return res.status(409).json({ error: 'This event edition already exists.' });
    next(error);
  }
};
export const operationsRouter = Router();
operationsRouter.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!config.eventOperationsEnabled)
    return res.status(404).json({ error: 'Event operations are not enabled.' });
  next();
});
operationsRouter.use('/public', operationsPublicRouter);
operationsRouter.use('/provider', operationsProviderRouter);
operationsRouter.use(
  wrap(async (req, res, next) => {
    if (!req.session?.adminId) return res.status(401).json({ error: 'Authentication required.' });
    const [user] = await query('SELECT id,role,is_active,auth_version FROM admin_users WHERE id=?', [
      req.session.adminId,
    ]);
    if (!user?.is_active || Number(user.auth_version) !== Number(req.session.authVersion || 0))
      return res.status(401).json({ error: 'Please log in again.' });
    requireOperationRole(user, ['administrator', 'relationship_manager', 'event_staff']);
    req.operationsActor = user;
    next();
  }),
);
operationsRouter.get('/session', (req, res) =>
  res.json({ role: req.operationsActor.role, csrfToken: issueCsrf(req) }),
);
operationsRouter.use(
  '/admin',
  wrap(async (req, res, next) => {
    requireOperationRole(req.operationsActor, ['administrator']);
    next();
  }),
);
operationsRouter.get(
  '/admin/editions',
  wrap(async (req, res) =>
    res.json(await operationsQuery('SELECT * FROM ops_event_editions ORDER BY starts_at DESC,id DESC')),
  ),
);
operationsRouter.post(
  '/admin/editions',
  requireCsrf,
  wrap(async (req, res) => {
    const input = editionInput(req.body);
    const created = await withOperationsConnection(async (db) => {
      await db.beginTransaction();
      try {
        const publicId = crypto.randomUUID();
        const [result] = await db.execute(
          'INSERT INTO ops_event_editions (public_id,forum,edition_key,name,starts_at,ends_at,timezone,venue,created_by) VALUES (?,?,?,?,?,?,?,?,?)',
          [
            publicId,
            input.forum,
            input.edition_key,
            input.name,
            input.starts_at,
            input.ends_at,
            input.timezone,
            input.venue,
            req.operationsActor.id,
          ],
        );
        await db.execute(
          'INSERT INTO ops_audit_log (event_id,admin_user_id,action,entity_type,entity_id,details) VALUES (?,?,?, ?,?,?)',
          [
            result.insertId,
            req.operationsActor.id,
            'edition_created',
            'event_edition',
            String(result.insertId),
            JSON.stringify({ status: 'draft', ops_enabled: false }),
          ],
        );
        await db.commit();
        return { id: result.insertId, public_id: publicId, ...input, status: 'draft', ops_enabled: 0 };
      } catch (error) {
        await db.rollback();
        throw error;
      }
    });
    res.status(201).json(created);
  }),
);
operationsRouter.get(
  '/admin/audits',
  wrap(async (req, res) => {
    const eventId = Number(req.query.event_id);
    if (!Number.isSafeInteger(eventId) || eventId < 1)
      return res.status(422).json({ error: 'Select a valid event edition.' });
    res.json(
      await operationsQuery(
        'SELECT a.id,a.event_id,a.action,a.entity_type,a.entity_id,a.reason,a.details,a.created_at,COALESCE(u.email,p.email,"System") AS actor FROM ops_audit_log a LEFT JOIN admin_users u ON u.id=a.admin_user_id LEFT JOIN provider_accounts p ON p.id=a.provider_account_id WHERE a.event_id=? ORDER BY a.id DESC LIMIT 100 OFFSET ' +
          (Math.max(1, Math.min(10000, Math.floor(Number(req.query.page) || 1))) - 1) * 100,
        [eventId],
      ),
    );
  }),
);

mountParticipants(operationsRouter);

mountManagers(operationsRouter);

mountAttendance(operationsRouter);

mountProviderManagement(operationsRouter);

mountProviderAssets(operationsProviderRouter);
mountAdminAssets(operationsRouter);

mountPassManagement(operationsRouter, operationsProviderRouter);

mountSettings(operationsRouter);

mountReports(operationsRouter, operationsProviderRouter);
mountDashboard(operationsRouter);

mountNotifications(operationsRouter, operationsPublicRouter);

mountFeedback(operationsRouter, operationsPublicRouter);
mountStaffPhotos(operationsRouter);

mountCutover(operationsRouter);

mountProviderProfileLinks(operationsRouter, operationsPublicRouter);

mountOperationsPassLabelAdmin(operationsRouter);

mountEventEmails(operationsRouter);
