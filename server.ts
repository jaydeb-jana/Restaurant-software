import 'dotenv/config';
import express from 'express';
import fs from 'fs/promises';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server as SocketIOServer } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import { ensureDatabaseSeeded } from './src/db/seed.ts';
import { resolveAuthContext } from './src/middleware/auth.ts';
import { publicAuthRouter } from './src/server/routes/publicAuth.ts';
import {
  publicShopSubdomainsRouter,
  workspaceShopSubdomainsRouter,
} from './src/server/routes/shopSubdomains.ts';
import { publicWebsiteRouter } from './src/server/routes/publicWebsite.ts';
import { operationsRouter } from './src/server/routes/operations.ts';
import { managementRouter } from './src/server/routes/management.ts';
import { setSocketServer } from './src/server/realtime.ts';
import { eq } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import { tenants } from './src/db/schema.ts';
import { buildRestaurantSitemapXml } from './src/lib/restaurant-website.ts';
import {
  fetchSubdomainStorefrontPayload,
  getRequestSubdomain,
  injectSubdomainHtmlBootstrap,
  isSubdomainHtmlPageRequest,
} from './src/server/subdomainRouting.ts';
import {
  fetchRestaurantSiteSeoSnapshot,
  getPublicRequestOrigin,
  injectRestaurantWebsiteSeoHtml,
  parsePublicSiteRoutePath,
} from './src/server/websiteSeo.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  // Trust reverse proxy headers (X-Forwarded-Host, X-Forwarded-Proto) for wildcard *.arventaventures.online routing
  app.set('trust proxy', true);

  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: {
      origin: true,
      credentials: true,
    },
    path: '/socket.io',
  });

  setSocketServer(io);

  io.on('connection', (socket) => {
    socket.on('join:tenant', (tenantId: number | string) => {
      if (tenantId) {
        socket.join(`tenant:${tenantId}`);
      }
    });
    socket.on('join:order', (orderNumber: string) => {
      if (orderNumber) {
        socket.join(`order:${orderNumber}`);
      }
    });
  });

  app.use(express.json({ limit: '12mb' }));

  // Health probe
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // Robots.txt for search engine crawlers
  app.get('/robots.txt', (req, res) => {
    const origin = getPublicRequestOrigin(req);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(
      [
        'User-agent: *',
        'Allow: /',
        'Allow: /site/',
        'Disallow: /api/',
        `# Restaurant sitemaps are automatically generated at ${origin}/site/<restaurant-slug>/sitemap.xml`,
      ].join('\n')
    );
  });

  // Canonical per-restaurant XML Sitemap (/site/:slug/sitemap.xml)
  app.get('/site/:slug/sitemap.xml', async (req, res) => {
    try {
      await ensureDatabaseSeeded();
      const rawSlug = (req.params.slug || '').trim().toLowerCase();
      if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(rawSlug)) {
        return res.status(404).type('text/plain').send('Sitemap not found');
      }
      const [tenant] = await db
        .select({ slug: tenants.slug, status: tenants.status })
        .from(tenants)
        .where(eq(tenants.slug, rawSlug))
        .limit(1);
      if (!tenant || tenant.status === 'suspended') {
        return res.status(404).type('text/plain').send('Sitemap not found');
      }
      const origin = getPublicRequestOrigin(req);
      const xml = buildRestaurantSitemapXml(tenant.slug, origin);
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.send(xml);
    } catch (error) {
      console.error('Root sitemap route failed:', error);
      return res.status(500).type('text/plain').send('Failed to generate sitemap');
    }
  });

  // Lazily ensure PostgreSQL seed data exists on first API call (no eager startup DB probes!)
  app.use('/api', async (_req, res, next) => {
    try {
      await ensureDatabaseSeeded();
      next();
    } catch (error) {
      console.error('Database initialization failed:', error);
      res.status(503).json({ error: 'Database is initializing. Please retry in a moment.' });
    }
  });

  // Public Landing Page, Authentication, Shop Subdomain & 5-Page Restaurant Website endpoints
  app.use('/api', publicAuthRouter);
  app.use('/api', publicShopSubdomainsRouter);
  app.use('/api', publicWebsiteRouter);

  // Guest QR routes allow public diners; all restaurant workspace routes strictly require verified auth
  app.use('/api', resolveAuthContext, operationsRouter);
  app.use('/api', resolveAuthContext, managementRouter);
  app.use('/api', resolveAuthContext, workspaceShopSubdomainsRouter);

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    // Wildcard Subdomain & Public Restaurant Website SEO Interceptor (Dev Mode)
    app.use(async (req, res, next) => {
      try {
        if (!isSubdomainHtmlPageRequest(req)) {
          return next();
        }
        const subdomain = getRequestSubdomain(req);
        if (subdomain) {
          await ensureDatabaseSeeded();
          const payload = await fetchSubdomainStorefrontPayload(subdomain);
          const rawHtml = await fs.readFile(path.resolve(__dirname, 'index.html'), 'utf-8');
          const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
          const hydratedHtml = injectSubdomainHtmlBootstrap(transformed, payload);
          return res
            .status(payload.found ? 200 : 404)
            .setHeader('Content-Type', 'text/html; charset=utf-8')
            .end(hydratedHtml);
        }

        const siteRoute = parsePublicSiteRoutePath(req.path);
        if (siteRoute) {
          await ensureDatabaseSeeded();
          const snapshot = await fetchRestaurantSiteSeoSnapshot(siteRoute.slug);
          if (snapshot) {
            const rawHtml = await fs.readFile(path.resolve(__dirname, 'index.html'), 'utf-8');
            const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
            const seoHtml = injectRestaurantWebsiteSeoHtml(
              transformed,
              snapshot,
              siteRoute.page,
              getPublicRequestOrigin(req)
            );
            return res
              .status(200)
              .setHeader('Content-Type', 'text/html; charset=utf-8')
              .end(seoHtml);
          }
        }
        return next();
      } catch (error) {
        return next(error);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const distIndexPath = path.join(distPath, 'index.html');
    app.use(express.static(distPath, { index: false }));

    // Wildcard Subdomain, Public Restaurant Website SEO & Main Site SPA Fallback (Production Mode)
    app.use(async (req, res, next) => {
      try {
        const subdomain = getRequestSubdomain(req);
        if (subdomain && isSubdomainHtmlPageRequest(req)) {
          await ensureDatabaseSeeded();
          const payload = await fetchSubdomainStorefrontPayload(subdomain);
          const rawHtml = await fs.readFile(distIndexPath, 'utf-8');
          const hydratedHtml = injectSubdomainHtmlBootstrap(rawHtml, payload);
          return res
            .status(payload.found ? 200 : 404)
            .setHeader('Content-Type', 'text/html; charset=utf-8')
            .end(hydratedHtml);
        }

        const siteRoute = isSubdomainHtmlPageRequest(req)
          ? parsePublicSiteRoutePath(req.path)
          : null;
        if (siteRoute) {
          await ensureDatabaseSeeded();
          const snapshot = await fetchRestaurantSiteSeoSnapshot(siteRoute.slug);
          if (snapshot) {
            const rawHtml = await fs.readFile(distIndexPath, 'utf-8');
            const seoHtml = injectRestaurantWebsiteSeoHtml(
              rawHtml,
              snapshot,
              siteRoute.page,
              getPublicRequestOrigin(req)
            );
            return res
              .status(200)
              .setHeader('Content-Type', 'text/html; charset=utf-8')
              .end(seoHtml);
          }
        }
        return res.sendFile(distIndexPath);
      } catch (error) {
        return next(error);
      }
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`RestoCraft server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
