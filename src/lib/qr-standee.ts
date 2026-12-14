import { formatTableDisplayName } from './restaurant-engine';

export interface QrStandeeOptions {
  qrDataUrl: string;
  restaurantName?: string;
  tableNumber: string;
  zone?: string;
  capacity?: number;
  primaryColor?: string;
  mode?: 'table' | 'zone';
}

export interface StandeeMeta {
  restaurantTitle: string;
  tableTitle: string;
  locationLine: string;
}

function slugifySegment(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildQrDownloadFileName(
  restaurantName: string | undefined,
  tableNumber: string,
  variant: 'qr' | 'standee',
  mode: 'table' | 'zone' = 'table'
): string {
  const brandSlug = slugifySegment(restaurantName || 'restaurant') || 'restaurant';
  const targetSlug =
    mode === 'zone'
      ? `area-${slugifySegment(tableNumber) || 'zone'}`
      : slugifySegment(formatTableDisplayName(tableNumber)) || 'table';
  return variant === 'standee'
    ? `${brandSlug}-${targetSlug}-qr-standee.png`
    : `${brandSlug}-${targetSlug}-qr-code.png`;
}

export function buildStandeeMeta(params: {
  restaurantName?: string;
  tableNumber: string;
  zone?: string;
  capacity?: number;
  mode?: 'table' | 'zone';
}): StandeeMeta {
  const restaurantTitle = (params.restaurantName || 'Digital Dining Menu').trim();
  if (params.mode === 'zone') {
    const areaTitle = (params.zone || params.tableNumber || 'Dining Area').trim();
    return {
      restaurantTitle,
      tableTitle: areaTitle,
      locationLine: 'Area QR  ·  Enter Table Number After Scanning',
    };
  }
  const tableTitle = formatTableDisplayName(params.tableNumber);
  const parts: string[] = [];
  if (params.zone && params.zone.trim()) {
    parts.push(params.zone.trim());
  }
  if (params.capacity && params.capacity > 0) {
    parts.push(`${params.capacity} ${params.capacity === 1 ? 'Seat' : 'Seats'}`);
  }
  return {
    restaurantTitle,
    tableTitle,
    locationLine: parts.join('  ·  ') || 'Dine-In Table',
  };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load QR graphic'));
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startSize: number,
  minSize: number,
  fontWeight: string,
  fontFamily: string
): number {
  let size = startSize;
  while (size > minSize) {
    ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
    if (ctx.measureText(text).width <= maxWidth) return size;
    size -= 2;
  }
  return minSize;
}

/**
 * Generates a crisp, pure-white 1000x1000 plain QR code PNG with balanced quiet zone.
 */
export async function renderPlainQrPng(qrDataUrl: string): Promise<string> {
  const size = 1000;
  const padding = 88;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return qrDataUrl;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, size, size);

  const qrImg = await loadImage(qrDataUrl);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrImg, padding, padding, size - padding * 2, size - padding * 2);

  return canvas.toDataURL('image/png');
}

/**
 * Generates a high-resolution 1200x1680 (5:7) print-ready luxury tabletop QR Standee PNG.
 */
export async function renderQrStandeePng(options: QrStandeeOptions): Promise<string> {
  const W = 1200;
  const H = 1680;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return options.qrDataUrl;

  const meta = buildStandeeMeta(options);
  const accent =
    options.primaryColor && /^#[0-9A-Fa-f]{6}$/.test(options.primaryColor)
      ? options.primaryColor
      : '#B45309';
  const displayFont = '"Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif';
  const bodyFont = '"Inter", system-ui, -apple-system, sans-serif';

  // 1. Warm ivory card surface
  ctx.fillStyle = '#FAF7F2';
  ctx.fillRect(0, 0, W, H);

  // Subtle double architectural frame around the entire standee
  ctx.strokeStyle = '#E5DDD0';
  ctx.lineWidth = 4;
  drawRoundedRect(ctx, 36, 36, W - 72, H - 72, 42);
  ctx.stroke();

  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.32;
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 52, 52, W - 104, H - 104, 32);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // 2. Deep espresso/obsidian luxury header panel
  const headerX = 72;
  const headerY = 72;
  const headerW = W - 144;
  const headerH = 310;
  ctx.fillStyle = '#191614';
  drawRoundedRect(ctx, headerX, headerY, headerW, headerH, 28);
  ctx.fill();

  // Warm gold/copper top accent bar inside header
  ctx.fillStyle = accent;
  drawRoundedRect(ctx, W / 2 - 72, headerY + 38, 144, 7, 4);
  ctx.fill();

  // Small eyebrow label
  ctx.fillStyle = '#D6C7B2';
  ctx.font = `600 22px ${bodyFont}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DIGITAL MENU & TABLE ORDERING', W / 2, headerY + 90);

  // Restaurant brand name (auto-fitted)
  const brandSize = fitFontSize(ctx, meta.restaurantTitle, headerW - 100, 62, 34, '800', displayFont);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${brandSize}px ${displayFont}`;
  ctx.fillText(meta.restaurantTitle, W / 2, headerY + 178);

  // Thin rule + welcome tagline
  ctx.fillStyle = '#A8A29E';
  ctx.font = `500 26px ${bodyFont}`;
  ctx.fillText('Freshly prepared · Served right to your table', W / 2, headerY + 250);

  // 3. Headline section: SCAN TO ORDER
  ctx.fillStyle = accent;
  ctx.font = `800 54px ${displayFont}`;
  ctx.fillText('SCAN TO ORDER', W / 2, 466);

  ctx.fillStyle = '#57534E';
  ctx.font = `500 27px ${bodyFont}`;
  ctx.fillText('Point your phone camera at the code below', W / 2, 520);

  // 4. Elevated white QR stage with subtle shadow and luxury corner brackets
  const cardSize = 650;
  const cardX = (W - cardSize) / 2;
  const cardY = 576;

  ctx.save();
  ctx.shadowColor = 'rgba(28, 25, 23, 0.10)';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, cardX, cardY, cardSize, cardSize, 36);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = '#E7E0D5';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, cardX, cardY, cardSize, cardSize, 36);
  ctx.stroke();

  // Corner registration brackets in warm copper
  const bPad = 28;
  const bLen = 44;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';

  // Top-left
  ctx.beginPath();
  ctx.moveTo(cardX + bPad, cardY + bPad + bLen);
  ctx.lineTo(cardX + bPad, cardY + bPad);
  ctx.lineTo(cardX + bPad + bLen, cardY + bPad);
  ctx.stroke();
  // Top-right
  ctx.beginPath();
  ctx.moveTo(cardX + cardSize - bPad - bLen, cardY + bPad);
  ctx.lineTo(cardX + cardSize - bPad, cardY + bPad);
  ctx.lineTo(cardX + cardSize - bPad, cardY + bPad + bLen);
  ctx.stroke();
  // Bottom-left
  ctx.beginPath();
  ctx.moveTo(cardX + bPad, cardY + cardSize - bPad - bLen);
  ctx.lineTo(cardX + bPad, cardY + cardSize - bPad);
  ctx.lineTo(cardX + bPad + bLen, cardY + cardSize - bPad);
  ctx.stroke();
  // Bottom-right
  ctx.beginPath();
  ctx.moveTo(cardX + cardSize - bPad - bLen, cardY + cardSize - bPad);
  ctx.lineTo(cardX + cardSize - bPad, cardY + cardSize - bPad);
  ctx.lineTo(cardX + cardSize - bPad, cardY + cardSize - bPad - bLen);
  ctx.stroke();

  // Draw crisp scannable QR image centered inside white card
  const qrImg = await loadImage(options.qrDataUrl);
  const qrSize = 524;
  const qrX = (W - qrSize) / 2;
  const qrY = cardY + (cardSize - qrSize) / 2;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

  // 5. Table Identity Plate below QR card
  const plateW = 720;
  const plateH = 164;
  const plateX = (W - plateW) / 2;
  const plateY = 1272;

  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, plateX, plateY, plateW, plateH, 24);
  ctx.fill();
  ctx.strokeStyle = '#E5DDD0';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const tableFontSize = fitFontSize(ctx, meta.tableTitle, plateW - 80, 56, 32, '800', displayFont);
  ctx.fillStyle = '#1C1917';
  ctx.font = `800 ${tableFontSize}px ${displayFont}`;
  ctx.fillText(meta.tableTitle, W / 2, plateY + 64);

  ctx.fillStyle = '#78716C';
  ctx.font = `600 26px ${bodyFont}`;
  ctx.fillText(meta.locationLine, W / 2, plateY + 122);

  // 6. Three-Step Guest Guide Strip at footer
  const footerY = 1528;
  const steps =
    options.mode === 'zone'
      ? [
          { num: '01', label: 'Scan Area QR' },
          { num: '02', label: 'Enter Table No.' },
          { num: '03', label: 'Browse & Order' },
        ]
      : [
          { num: '01', label: 'Scan QR Code' },
          { num: '02', label: 'Browse & Order' },
          { num: '03', label: 'Enjoy Fresh Meal' },
        ];

  // Subtle horizontal divider above footer steps
  ctx.strokeStyle = '#E5DDD0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(112, footerY - 52);
  ctx.lineTo(W - 112, footerY - 52);
  ctx.stroke();

  const colW = (W - 180) / 3;
  steps.forEach((step, idx) => {
    const cx = 90 + colW * idx + colW / 2;
    ctx.fillStyle = accent;
    ctx.font = `800 26px ${displayFont}`;
    ctx.fillText(step.num, cx, footerY - 8);

    ctx.fillStyle = '#44403C';
    ctx.font = `600 24px ${bodyFont}`;
    ctx.fillText(step.label, cx, footerY + 32);
  });

  return canvas.toDataURL('image/png');
}

export function triggerPngDownload(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
