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
import { reportsRouter } from './src/server/routes/reports.ts';
import { cctvRouter } from './src/server/routes/cctv.ts';
import { stopAllCctvStreams } from './src/server/cctvService.ts';
import { publicWifiRouter, wifiRouter } from './src/server/routes/wifi.ts';
import { startWifiExpirySweeper, stopWifiExpirySweeper } from './src/server/wifiService.ts';
import { superAdminRouter } from './src/server/routes/superAdmin.ts';
import { getPlatformSettings } from './src/server/platformSettingsStore.ts';
import { setSocketServer } from './src/server/realtime.ts';
import { recordRequestMetricsMiddleware } from './src/server/systemMetrics.ts';
import { startAutoBroadcastScheduler } from './src/server/autoBroadcastService.ts';
import { startAutoAcceptScheduler } from './src/server/autoAcceptService.ts';
import { bindAuditRequestContext, startAuditLogMaintenance } from './src/server/auditLog.ts';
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
import { resolvePlatformPageFromPath } from './src/lib/platform-seo.ts';
import {
  generateRootPlatformSitemapXml,
  injectPlatformPageSeoHtml,
} from './src/server/platformSeo.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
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

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (
      origin &&
      (origin === 'http://tauri.localhost' ||
        origin === 'https://tauri.localhost' ||
        origin === 'tauri://localhost' ||
        origin === 'capacitor://localhost' ||
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin))
    ) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, x-tenant-id, x-device-id, x-client-device, x-requested-with'
      );
      res.setHeader('Access-Control-Expose-Headers', 'X-Rasoi-Session');
      res.setHeader('Vary', 'Origin');
      if (req.method === 'OPTIONS') {
        return res.sendStatus(204);
      }
    }
    next();
  });

  app.use(express.json({ limit: '12mb' }));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=*, microphone=(self), geolocation=()');
    res.setHeader(
      'Accept-CH',
      'Sec-CH-UA-Model, Sec-CH-UA-Platform, Sec-CH-UA-Platform-Version, Sec-CH-UA-Mobile, Sec-CH-UA-Full-Version-List, Sec-CH-UA-Arch'
    );
    next();
  });
  app.use(recordRequestMetricsMiddleware);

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
        'Allow: /features',
        'Allow: /solutions',
        'Allow: /integrations',
        'Allow: /security',
        'Allow: /customers',
        'Allow: /pricing',
        'Allow: /about',
        'Allow: /contact',
        'Allow: /faq',
        'Allow: /privacy',
        'Allow: /terms',
        'Allow: /refund-policy',
        'Allow: /cookie-policy',
        'Allow: /shop/',
        'Allow: /site/',
        'Disallow: /api/',
        `Sitemap: ${origin}/sitemap.xml`,
      ].join('\n')
    );
  });

  // Canonical Root XML Sitemap (/sitemap.xml) for all platform public pages & restaurant sites
  app.get('/sitemap.xml', async (req, res) => {
    try {
      await ensureDatabaseSeeded();
      const origin = getPublicRequestOrigin(req);
      const xml = await generateRootPlatformSitemapXml(origin);
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.send(xml);
    } catch (error) {
      console.error('Root platform sitemap route failed:', error);
      return res.status(500).type('text/plain').send('Failed to generate sitemap');
    }
  });

  // Canonical per-restaurant XML Sitemap (/shop/:slug/sitemap.xml & legacy /site/:slug/sitemap.xml)
  const serveRestaurantSitemap = async (req: express.Request, res: express.Response) => {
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
  };
  app.get('/shop/:slug/sitemap.xml', serveRestaurantSitemap);
  app.get('/site/:slug/sitemap.xml', serveRestaurantSitemap);

  // Lazily ensure PostgreSQL seed data exists on first API call (no eager startup DB probes!)
  app.use('/api', bindAuditRequestContext, async (_req, res, next) => {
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
  app.use('/api', publicWifiRouter);

  // Guest QR routes allow public diners; all restaurant workspace routes strictly require verified auth
  app.use('/api', resolveAuthContext, operationsRouter);
  app.use('/api', resolveAuthContext, managementRouter);
  app.use('/api', resolveAuthContext, reportsRouter);
  app.use('/api', resolveAuthContext, cctvRouter);
  app.use('/api', resolveAuthContext, wifiRouter);
  app.use('/api', resolveAuthContext, superAdminRouter);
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

        const platformPage = resolvePlatformPageFromPath(req.path);
        if (platformPage) {
          const rawHtml = await fs.readFile(path.resolve(__dirname, 'index.html'), 'utf-8');
          const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
          const liveSettings = await getPlatformSettings().catch(() => undefined);
          const seoHtml = injectPlatformPageSeoHtml(
            transformed,
            platformPage,
            getPublicRequestOrigin(req),
            liveSettings
          );
          return res
            .status(200)
            .setHeader('Content-Type', 'text/html; charset=utf-8')
            .end(seoHtml);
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

        const platformPage = isSubdomainHtmlPageRequest(req)
          ? resolvePlatformPageFromPath(req.path)
          : null;
        if (platformPage) {
          const rawHtml = await fs.readFile(distIndexPath, 'utf-8');
          const liveSettings = await getPlatformSettings().catch(() => undefined);
          const seoHtml = injectPlatformPageSeoHtml(
            rawHtml,
            platformPage,
            getPublicRequestOrigin(req),
            liveSettings
          );
          return res
            .status(200)
            .setHeader('Content-Type', 'text/html; charset=utf-8')
            .end(seoHtml);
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
    startAutoBroadcastScheduler();
    startAutoAcceptScheduler();
    startAuditLogMaintenance();
    startWifiExpirySweeper();
  });

  const handleShutdown = () => {
    stopAllCctvStreams();
    stopWifiExpirySweeper();
  };
  process.on('SIGINT', handleShutdown);
  process.on('SIGTERM', handleShutdown);
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
