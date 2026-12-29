import { safeRequestPath } from './requestLogging.js';
import { operationsRouter } from './operations/router.js';
import { providerRouter } from './providerLeads.js';
import { southForumVisible, isSouthForumPath } from './forumVisibility.js';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import session from 'express-session';
import helmet from 'helmet';
import compression from 'compression';
import { config } from './config.js';
import { pool } from './db.js';
import { publicRouter, getPublishedArticle, getPublishedPage } from './routes/public.js';
import { adminRouter } from './routes/admin.js';
import { injectSeo, isUtilityPage } from './seo.js';
import { currentSeoPage } from './seoPages.js';
import { MySqlSessionStore } from './sessionStore.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(__dirname, '../../client/dist');

export function createApp() {
  const app = express();
  if (config.trustProxy) app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const started = Date.now(),
      suppliedRequestId = String(req.get('x-request-id') || ''),
      requestId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(suppliedRequestId)
        ? suppliedRequestId
        : crypto.randomUUID();
    req.requestId = requestId;
    res.set('X-Request-Id', requestId);
    res.on('finish', () =>
      console.log(
        JSON.stringify({
          level: 'info',
          type: 'http',
          requestId,
          method: req.method,
          path: safeRequestPath(req.originalUrl),
          status: res.statusCode,
          durationMs: Date.now() - started,
        }),
      ),
    );
    next();
  });
  app.use(
    helmet({
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: [
            "'self'",
            'blob:',
            'data:',
            'https://i.ytimg.com',
            'https://www.facebook.com',
            'https://*.google-analytics.com',
            'https://www.googletagmanager.com',
          ],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: [
            "'self'",
            'https://checkout.razorpay.com',
            'https://connect.facebook.net',
            'https://www.googletagmanager.com',
          ],
          connectSrc: [
            "'self'",
            'https://api.razorpay.com',
            'https://connect.facebook.net',
            'https://www.facebook.com',
            'https://*.google-analytics.com',
            'https://*.analytics.google.com',
            'https://www.googletagmanager.com',
          ],
          frameSrc: [
            "'self'",
            'https://www.youtube.com',
            'https://www.youtube-nocookie.com',
            'https://www.instagram.com',
            'https://api.razorpay.com',
            'https://checkout.razorpay.com',
          ],
        },
      },
    }),
  );
  app.use(compression());
  app.use(
    express.json({
      limit: '500kb',
      verify: (req, res, buffer) => {
        if (req.originalUrl === '/api/public/payments/razorpay/webhook') req.rawBody = Buffer.from(buffer);
      },
    }),
  );
  app.use(
    session({
      name: 'rjif.sid',
      secret: config.sessionSecret,
      resave: false,
      saveUninitialized: false,
      store: new MySqlSessionStore(pool),
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.env === 'production',
        maxAge: 8 * 60 * 60 * 1000,
      },
    }),
  );
  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  app.get('/api/ready', async (req, res) => {
    try {
      const files = (await fs.readdir(path.resolve(__dirname, '../../database/migrations'))).filter(
        (name) => name.endsWith('.sql') && (config.eventOperationsEnabled || Number(name.slice(0, 3)) < 38),
      );
      const [rows] = await pool.query('SELECT id FROM schema_migrations');
      const applied = new Set(rows.map((row) => row.id));
      if (files.some((file) => !applied.has(file))) throw new Error('Incomplete migrations');
      await fs.access(path.resolve(config.uploadDir));
      res.json({ status: 'ready' });
    } catch (error) {
      console.error(JSON.stringify({ level: 'error', type: 'readiness', code: error.code || 'not_ready' }));
      res.status(503).json({ status: 'not_ready' });
    }
  });
  app.use('/api/ops', operationsRouter);
  app.use('/api/public', publicRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/provider', providerRouter);
  app.use('/provider', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/media', express.static(path.resolve(config.uploadDir), { maxAge: '7d', immutable: false }));
  app.use('/assets', express.static(path.join(clientDist, 'assets'), { maxAge: '1y', immutable: true }));
  app.use(
    '/service-provider',
    (req, res, next) => {
      res.set('X-Robots-Tag', 'noindex, nofollow');
      next();
    },
    express.static(path.join(clientDist, 'service-provider'), { index: 'index.html', maxAge: 0 }),
  );
  app.get(['/favicon.png', '/favicon.ico'], (req, res) => res.sendFile('favicon.png', { root: clientDist }));
  app.use(
    '/reference',
    express.static(path.join(clientDist, 'reference'), { maxAge: '30d', immutable: false }),
  );
  app.get(['/leadership-awards', '/leadership-awards/'], (req, res) =>
    res.redirect(301, '/business-excellence-awards/'),
  );
  const removedArticlePaths = new Set([
    '/mastering-kachingo-for-your-jewelry-business-a-strategic-blueprint-for-artisans/',
    '/kachingo-a-practical-guide-for-modern-jewelry-businesses/',
    '/how-to-use-unique-handmade-gold-jewelry-to-create-a-personal-style-statement/',
  ]);
  app.get('*path', (req, res, next) =>
    removedArticlePaths.has(req.path.endsWith('/') ? req.path : `${req.path}/`)
      ? res.status(410).type('text/plain').send('This content has been permanently removed.')
      : next(),
  );
  app.get('/robots.txt', (req, res) =>
    res
      .type('text/plain')
      .send(
        config.stagingNoindex
          ? 'User-agent: *\nDisallow: /\n'
          : 'User-agent: *\nAllow: /\nDisallow: /admin\nSitemap: ' + config.publicOrigin + '/sitemap.xml\n',
      ),
  );
  app.get('/sitemap.xml', async (req, res, next) => {
    try {
      const [[pages], [articles]] = await Promise.all([
        pool.query('SELECT path, updated_at FROM pages WHERE is_published=1 ORDER BY path'),
        pool.query(
          "SELECT slug, updated_at FROM articles WHERE status='published' AND (publish_at IS NULL OR publish_at<=NOW()) ORDER BY slug",
        ),
      ]);
      const showSouth = await southForumVisible();
      const rows = [
        ...pages.filter((page) => !isUtilityPage(page.path) && (showSouth || !isSouthForumPath(page.path))),
        ...articles.map((article) => ({ path: `/blog/${article.slug}/`, updated_at: article.updated_at })),
      ];
      const escapeXml = (value) =>
        String(value).replace(
          /[&<>"']/g,
          (character) =>
            ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character],
        );
      res
        .type('application/xml')
        .send(
          `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${rows.map((row) => `<url><loc>${escapeXml(`${config.publicOrigin.replace(/\/$/, '')}${row.path}`)}</loc><lastmod>${new Date(row.updated_at).toISOString()}</lastmod></url>`).join('')}</urlset>`,
        );
    } catch (e) {
      next(e);
    }
  });
  app.get('*path', async (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/media/')) return next();
    try {
      if (isSouthForumPath(req.path) && !(await southForumVisible())) {
        res.set('Cache-Control', 'no-store');
        return res.redirect(302, '/');
      }
      const html = await fs.readFile(path.join(clientDist, 'index.html'), 'utf8');
      if (!req.path.startsWith('/admin') && req.path !== '/' && !req.path.endsWith('/')) {
        const slashPage = await getPublishedPage(`${req.path}/`);
        if (slashPage)
          return res.redirect(
            301,
            `${req.path}/${req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''}`,
          );
      }
      let page =
        req.path.startsWith('/admin') || /^\/provider(?:\/|$)/.test(req.path)
          ? {
              path: req.path,
              title: /^\/provider(?:\/|$)/.test(req.path) ? 'Service Provider Leads' : 'RJIF Administration',
              seo_title: /^\/provider(?:\/|$)/.test(req.path)
                ? 'Service Provider Leads'
                : 'RJIF Administration',
            }
          : await getPublishedPage(req.path);
      if (!page && req.path.startsWith('/blog/')) {
        const slug = req.path.replace(/^\/blog\//, '').replace(/\/$/, '');
        const article = slug ? await getPublishedArticle(slug) : null;
        if (article)
          page = {
            path: req.path,
            title: article.title,
            seo_title: article.seo_title || article.title,
            seo_description: article.seo_description || article.excerpt,
            social_image: article.featured_image_url,
            is_article: true,
            sections: [{ body_html: article.body_html }],
          };
      }
      page = await currentSeoPage(page);
      const status = page || isUtilityPage(req.path) ? 200 : 404;
      const noindex = config.stagingNoindex || isUtilityPage(req.path) || status === 404;
      const utilityTitle = /^\/provider-profile/.test(req.path)
        ? 'Service provider profile - India Forum'
        : /^\/event-pass/.test(req.path)
          ? 'Your event pass — India Forum'
          : /^\/gate/.test(req.path)
            ? 'Gate scanner — India Forum'
            : /^\/relationship-manager/.test(req.path)
              ? 'Relationship manager — India Forum'
              : /^\/activate-account/.test(req.path)
                ? 'Account access — India Forum'
                : /^\/meeting-feedback/.test(req.path)
                  ? 'Meeting feedback — India Forum'
                  : 'Event operations — India Forum';
      if (noindex) res.set('X-Robots-Tag', 'noindex, nofollow');
      res.status(status).send(
        injectSeo(
          html,
          {
            ...(page || {
              path: req.path,
              title: isUtilityPage(req.path) ? utilityTitle : 'Page not found',
            }),
            tracking_path: req.originalUrl,
          },
          config.publicOrigin,
          noindex,
        ),
      );
    } catch (e) {
      next(e);
    }
  });
  app.use((error, req, res, next) => {
    console.error(
      JSON.stringify({
        level: 'error',
        type: 'request',
        requestId: req.requestId,
        message: 'Request failed',
        code: req.path.startsWith('/api/ops')
          ? String(error.code || 'unexpected_error').slice(0, 80)
          : undefined,
        stack:
          config.env === 'production'
            ? undefined
            : String(error.stack || '')
                .split('\n')
                .filter((line) => line.trim().startsWith('at '))
                .join('\n'),
      }),
    );
    if (res.headersSent) return next(error);
    res.status(500).json({
      error:
        config.env === 'production' || req.path.startsWith('/api/ops')
          ? 'Internal server error'
          : error.message,
      requestId: req.requestId,
    });
  });
  return app;
}
