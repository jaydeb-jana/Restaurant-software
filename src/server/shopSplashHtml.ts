export interface ShopBootBrand {
  slug: string;
  name: string;
  logoUrl?: string;
  brandColor?: string;
}

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHexColor(hex?: string): string {
  return hex && /^#[0-9a-fA-F]{6}$/.test(hex.trim()) ? hex.trim() : '#B45309';
}

function serializeInlineJson(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

/**
 * Replaces the default RestoCraft `.rc-boot` splash inside `<div id="root">`
 * with a shop-branded splash screen and injects `window.__SHOP_BRAND_BOOT__`
 * so public shop/subdomain routes never flash the platform logo before the shop loads.
 */
export function injectShopBrandSplashHtml(html: string, brand: ShopBootBrand): string {
  const safeName = escapeHtml(brand.name || 'Restaurant');
  const accent = sanitizeHexColor(brand.brandColor);
  const logoUrl = (brand.logoUrl || '').trim();
  const safeLogoUrl = logoUrl ? escapeHtml(logoUrl) : '';

  const tileContent = safeLogoUrl
    ? `<img src="${safeLogoUrl}" alt="${safeName}" referrerpolicy="no-referrer" decoding="sync" style="width:100%;height:100%;object-fit:contain;" />`
    : `<div style="width:100%;height:100%;border-radius:14px;display:flex;align-items:center;justify-content:center;background:${accent};color:#ffffff;">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7" />
          <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
          <path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4" />
          <path d="M2 7h20" />
          <path d="M22 7v3a2 2 0 0 1-2 2a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7" />
        </svg>
      </div>`;

  const splashHtml = `<div class="rc-boot" role="status" aria-live="polite" aria-label="Loading ${safeName}" style="background:#FAF8F4;background-image:none;">
        <div style="position:relative;display:flex;flex-direction:column;align-items:center;gap:20px;">
          <div style="position:relative;width:96px;height:96px;display:flex;align-items:center;justify-content:center;">
            <div aria-hidden="true" style="position:absolute;inset:0;border-radius:26px;border:2px solid rgba(231,229,228,0.7);"></div>
            <div aria-hidden="true" style="position:absolute;inset:-6px;border-radius:30px;border:2px solid transparent;border-top-color:${accent};border-right-color:${accent}44;animation:rcShopSpin 1.15s linear infinite;"></div>
            <div style="width:80px;height:80px;border-radius:22px;background:#ffffff;border:1px solid rgba(231,229,228,0.85);box-shadow:0 14px 34px -12px rgba(20,18,16,0.16);display:flex;align-items:center;justify-content:center;overflow:hidden;padding:8px;box-sizing:border-box;">
              ${tileContent}
            </div>
          </div>
          <div style="max-width:320px;text-align:center;">
            <div style="font-family:'Playfair Display',Georgia,serif;font-size:22px;font-weight:600;color:#0c0a09;letter-spacing:-0.02em;line-height:1.25;">${safeName}</div>
            <div style="margin-top:6px;display:inline-flex;align-items:center;justify-content:center;gap:6px;font-size:12px;font-weight:500;color:#78716c;">
              <span style="width:6px;height:6px;border-radius:9999px;background:${accent};"></span>
              <span>Opening restaurant...</span>
            </div>
          </div>
        </div>
      </div>`;

  const bootPayload = {
    slug: brand.slug,
    name: brand.name,
    logoUrl,
    brandColor: accent,
  };
  const headExtras = [
    `<style>@keyframes rcShopSpin{to{transform:rotate(360deg)}}</style>`,
    `<script>window.__SHOP_BRAND_BOOT__=${serializeInlineJson(bootPayload)};</script>`,
  ].join('\n  ');

  let updated = html;
  if (safeLogoUrl && !logoUrl.startsWith('data:')) {
    updated = updated.replace(
      /<link\s+rel="icon"[\s\S]*?\/>/i,
      `<link rel="icon" href="${safeLogoUrl}" />`
    );
    updated = updated.replace(
      /<link\s+rel="apple-touch-icon"[\s\S]*?\/>/i,
      `<link rel="apple-touch-icon" href="${safeLogoUrl}" />`
    );
  }

  if (updated.includes('</head>')) {
    updated = updated.replace('</head>', `  ${headExtras}\n  </head>`);
  }

  updated = updated.replace(
    /<div id="root">[\s\S]*?<\/div>\s*(?=<script\s+type="module")/i,
    `<div id="root">\n      ${splashHtml}\n    </div>\n    `
  );

  return updated;
}
