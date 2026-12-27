import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

const MIME_TYPES: Record<string, string> = {
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

function serveMainAppShopRoutes() {
  return {
    name: 'serve-main-app-shop-routes',
    configureServer(server: {
      middlewares: {
        use: (
          fn: (
            req: { url?: string; method?: string },
            res: {
              statusCode: number;
              setHeader: (k: string, v: string) => void;
              end: (data?: Buffer | string) => void;
            },
            next: () => void
          ) => void
        ) => void;
      };
    }) {
      const appDistDir = path.resolve(import.meta.dirname, '..', 'dist');
      server.middlewares.use((req, res, next) => {
        const rawUrl = (req.url || '').split('?')[0];
        if (!rawUrl || req.method !== 'GET') return next();

        // 1. Serve isolated shop website assets from main app ../dist when present
        if (
          rawUrl.startsWith('/assets/') ||
          rawUrl.startsWith('/src/assets/') ||
          rawUrl === '/manifest.webmanifest'
        ) {
          const candidate = path.resolve(appDistDir, `.${decodeURIComponent(rawUrl)}`);
          if (
            candidate.startsWith(appDistDir) &&
            fs.existsSync(candidate) &&
            fs.statSync(candidate).isFile()
          ) {
            const ext = path.extname(candidate).toLowerCase();
            res.statusCode = 200;
            res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
            res.end(fs.readFileSync(candidate));
            return;
          }
        }

        // 2. Serve the main app's isolated HTML shell for /shop/*, /site/*, /qr/* routes
        if (/^\/(?:shop|site|qr)(?:\/|$)/i.test(rawUrl)) {
          const indexHtmlPath = path.join(appDistDir, 'index.html');
          if (fs.existsSync(indexHtmlPath)) {
            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end(fs.readFileSync(indexHtmlPath));
            return;
          }
        }

        next();
      });
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      serveMainAppShopRoutes(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." still resolve in production builds.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const rootDir = import.meta.dirname;
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      allowedHosts: true as const,
      port: 3003,
      proxy: {
        '/api': {
          target: 'http://localhost:3002',
          changeOrigin: true,
        },
        '/socket.io': {
          target: 'http://localhost:3002',
          ws: true,
          changeOrigin: true,
        },
      },
    },
  };
});
