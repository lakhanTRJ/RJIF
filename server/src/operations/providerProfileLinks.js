import crypto from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { requireCsrf } from '../security.js';
import { sha256 } from '../passService.js';
import { transaction, wrap, id, fail, audit, json } from './transactions.js';
import { profileInput } from './providers.js';
import { brandingLogoUrl } from './branding.js';
const tokenFor = (publicId) =>
  `${publicId}.${crypto.createHmac('sha256', config.sessionSecret).update(`ops-provider-profile:${publicId}`).digest('base64url')}`;
const profileKeys = [
  'description',
  'address',
  'contact_person',
  'designation',
  'email',
  'mobile',
  'whatsapp',
  'website',
  'social_links',
  'service_categories',
  'products_services',
];
async function authorisedLink(db, token) {
  if (typeof token !== 'string' || !/^[-a-f0-9]{36}\.[A-Za-z0-9_-]{43}$/.test(token))
    fail(404, 'This form link is invalid or unavailable.');
  const [[link]] = await db.execute(
    'SELECT l.*,UTC_TIMESTAMP(3) AS operation_now FROM ops_provider_profile_links l WHERE BINARY l.token_hash=BINARY ?',
    [sha256(token)],
  );
  if (link) {
    await db.execute('SELECT id FROM ops_event_editions WHERE id=? FOR UPDATE', [link.event_id]);
    const [[fresh]] = await db.execute(
      'SELECT *,UTC_TIMESTAMP(3) AS operation_now FROM ops_provider_profile_links WHERE id=? FOR UPDATE',
      [link.id],
    );
    Object.assign(link, fresh);
  }
  if (!link || link.revoked_at || link.expires_at <= link.operation_now)
    fail(410, 'This form link has expired or been withdrawn. Ask the organiser for a new link.');
  const [[profile]] = await db.execute(
    'SELECT pr.*,o.name,e.name AS event_name,e.forum,e.starts_at,e.timezone,e.branding,e.status AS event_status FROM ops_provider_profiles pr JOIN ops_provider_organisations o ON o.id=pr.organisation_id JOIN ops_event_editions e ON e.id=pr.event_id WHERE pr.event_id=? AND pr.organisation_id=? FOR UPDATE',
    [link.event_id, link.organisation_id],
  );
  if (!profile || profile.event_status === 'closed') fail(410, 'This form is no longer available.');
  return { link, profile };
}
export function mountProviderProfileLinks(admin, publicRouter) {
  admin.post(
    '/admin/editions/:eventId/providers/:organisationId/profile-link',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        orgId = id(req.params.organisationId);
      const result = await transaction(async (db) => {
        await db.execute('SELECT id FROM ops_event_editions WHERE id=? FOR UPDATE', [eventId]);
        const [[profile]] = await db.execute(
          'SELECT id FROM ops_provider_profiles WHERE event_id=? AND organisation_id=? FOR UPDATE',
          [eventId, orgId],
        );
        if (!profile) fail(404, 'Provider not found.');
        if (req.body.rotate === true)
          await db.execute(
            'UPDATE ops_provider_profile_links SET revoked_at=UTC_TIMESTAMP(3) WHERE event_id=? AND organisation_id=? AND revoked_at IS NULL AND submitted_at IS NULL',
            [eventId, orgId],
          );
        const [[existing]] = await db.execute(
          'SELECT public_id,expires_at FROM ops_provider_profile_links WHERE event_id=? AND organisation_id=? AND revoked_at IS NULL AND submitted_at IS NULL AND expires_at>UTC_TIMESTAMP(3) ORDER BY id DESC LIMIT 1',
          [eventId, orgId],
        );
        let grant = existing;
        if (!grant) {
          const publicId = crypto.randomUUID();
          await db.execute(
            'INSERT INTO ops_provider_profile_links(public_id,event_id,organisation_id,token_hash,created_by,expires_at) VALUES (?,?,?,?,?,UTC_TIMESTAMP(3)+INTERVAL 14 DAY)',
            [publicId, eventId, orgId, sha256(tokenFor(publicId)), req.operationsActor.id],
          );
          const [[created]] = await db.execute(
            'SELECT public_id,expires_at FROM ops_provider_profile_links WHERE public_id=?',
            [publicId],
          );
          grant = created;
          await audit(
            db,
            req.operationsActor,
            eventId,
            'provider_profile_link_created',
            'organisation',
            orgId,
            { expires_at: grant.expires_at },
          );
        }
        return {
          url: `${config.clientOrigin.replace(/\/$/, '')}/provider-profile/#token=${encodeURIComponent(tokenFor(grant.public_id))}`,
          expires_at: grant.expires_at,
        };
      });
      res.json(result);
    }),
  );
  admin.post(
    '/admin/editions/:eventId/providers/:organisationId/profile-link/revoke',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        orgId = id(req.params.organisationId);
      await transaction(async (db) => {
        await db.execute('SELECT id FROM ops_event_editions WHERE id=? FOR UPDATE', [eventId]);
        const [[profile]] = await db.execute(
          'SELECT id FROM ops_provider_profiles WHERE event_id=? AND organisation_id=? FOR UPDATE',
          [eventId, orgId],
        );
        if (!profile) fail(404, 'Provider not found.');
        await db.execute(
          'UPDATE ops_provider_profile_links SET revoked_at=UTC_TIMESTAMP(3) WHERE event_id=? AND organisation_id=? AND revoked_at IS NULL',
          [eventId, orgId],
        );
        await audit(db, req.operationsActor, eventId, 'provider_profile_link_revoked', 'organisation', orgId);
      });
      res.json({ ok: true });
    }),
  );
  publicRouter.post(
    '/provider-profile/view',
    wrap(async (req, res) => {
      const result = await transaction(async (db) => {
        const { link, profile } = await authorisedLink(db, req.body.token);
        if (link.submitted_at)
          fail(
            410,
            'Your profile has already been submitted. Ask the organiser if you need to make changes.',
          );
        const details = json(profile.details) || {};
        const [booths] = await db.execute(
          'SELECT booth_code FROM ops_booth_allocations WHERE event_id=? AND organisation_id=? ORDER BY booth_code',
          [link.event_id, link.organisation_id],
        );
        return {
          company_name: profile.name,
          booths: booths.map((b) => b.booth_code),
          event_name: profile.event_name,
          logo_url: brandingLogoUrl(profile),
          expires_at: link.expires_at,
          details: Object.fromEntries(profileKeys.map((key) => [key, details[key] || ''])),
        };
      });
      res.json(result);
    }),
  );
  publicRouter.post(
    '/provider-profile/submit',
    rateLimit({ windowMs: 15 * 60 * 1000, limit: 15, standardHeaders: true, legacyHeaders: false }),
    wrap(async (req, res) => {
      const result = await transaction(async (db) => {
        const { link, profile } = await authorisedLink(db, req.body.token);
        if (link.submitted_at) return { ok: true, already_submitted: true };
        const details = profileInput({ ...req.body.details, company_name: profile.name });
        await db.execute(
          "UPDATE ops_provider_profiles SET details=?,approval_status='pending',approved_by=NULL WHERE event_id=? AND organisation_id=?",
          [JSON.stringify(details), link.event_id, link.organisation_id],
        );
        await db.execute('UPDATE ops_provider_profile_links SET submitted_at=UTC_TIMESTAMP(3) WHERE id=?', [
          link.id,
        ]);
        await db.execute(
          "INSERT INTO ops_audit_log(event_id,action,entity_type,entity_id,details) VALUES (?,'provider_profile_link_submitted','organisation',?,?)",
          [link.event_id, String(link.organisation_id), JSON.stringify({ profile_link_id: link.id })],
        );
        return { ok: true };
      });
      res.json(result);
    }),
  );
}
