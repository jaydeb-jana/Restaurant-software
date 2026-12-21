import QRCode from 'qrcode';
import { roundInr } from './restaurant-engine';

const UPI_ID_RE = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/;

export function normalizeUpiId(raw: string | null | undefined): string {
  return (raw || '').trim().toLowerCase();
}

export function isValidUpiId(raw: string | null | undefined): boolean {
  const cleaned = normalizeUpiId(raw);
  if (!cleaned) return false;
  return UPI_ID_RE.test(cleaned);
}

/**
 * Builds a standard NPCI UPI deep-link URI locked to an exact INR amount.
 * Compatible with GPay, PhonePe, Paytm, BHIM, and all Indian UPI apps.
 */
export function buildUpiPaymentUri(params: {
  upiId: string;
  merchantName: string;
  amountInr: number;
  orderNumber: string;
}): string | null {
  const pa = normalizeUpiId(params.upiId);
  if (!isValidUpiId(pa)) return null;

  const amount = roundInr(Number(params.amountInr) || 0);
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const pn = (params.merchantName || 'Restaurant').trim().slice(0, 60);
  const tn = `Order ${params.orderNumber}`.trim().slice(0, 50);

  const query = new URLSearchParams({
    pa,
    pn,
    am: amount.toFixed(2),
    cu: 'INR',
    tn,
  });

  return `upi://pay?${query.toString()}`;
}

/**
 * Generates an inline SVG path synchronously for crisp thermal & laser receipt printing
 * with zero async delay before window.print().
 */
export function buildUpiQrSvgData(
  uri: string | null | undefined,
  marginModules = 2
): { viewBoxSize: number; pathData: string } | null {
  const text = (uri || '').trim();
  if (!text) return null;
  try {
    const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
    const size = qr.modules.size;
    if (!size) return null;

    const margin = Math.max(0, Math.floor(marginModules));
    const commands: string[] = [];
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        if (qr.modules.get(row, col)) {
          commands.push(`M${col + margin},${row + margin}h1v1h-1z`);
        }
      }
    }
    return {
      viewBoxSize: size + margin * 2,
      pathData: commands.join(''),
    };
  } catch {
    return null;
  }
}
