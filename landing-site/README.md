# RestoCraft — Standalone Public Landing Site

Extracted from the main RestoCraft application without modifying any design, typography, images, or layout. Ready to deploy on any static hosting provider (Vercel, Netlify, Cloudflare Pages, etc.).

## Run Locally
```bash
npm install
npm run dev
```
Runs on **http://localhost:3003**.

## Build for Production
```bash
npm run build
```
Outputs static files to `dist/` (including `dist/src/assets/images/*` and `dist/assets/aistudio/*`).

## Included Pages
- `/` & `/landing` — Home landing page
- `/features` — Features & Modules
- `/solutions` — Solutions
- `/integrations` — Integrations
- `/security` — Security
- `/customers` & `/case-studies` — Customers
- `/pricing` — Pricing
- `/about` — About
- `/contact` — Contact
- `/faq` — FAQ
- `/privacy`, `/terms`, `/refund-policy`, `/cookie-policy` — Legal pages

## Deployment Configs
- `vercel.json` — SPA fallback rewrite for Vercel
- `public/_redirects` — SPA fallback rewrite for Netlify / Cloudflare Pages
