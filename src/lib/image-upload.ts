import { MAX_DISH_IMAGE_DATA_URL_LENGTH } from './restaurant-engine';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024; // 15 MB raw camera file cap
const MAX_DIMENSION_PX = 900;

/**
 * Validates and compresses a dish photo selected from phone gallery/camera or computer
 * into a compact raster JPEG base64 data URI ready for persistent database storage.
 */
export async function compressDishImageFile(file: File): Promise<string> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) {
    throw new Error('Please choose a JPG, PNG, or WEBP food photo.');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Photo file is too large (max 15 MB). Please choose a smaller image.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not read the selected image file.'));
      image.src = objectUrl;
    });

    const sourceW = img.naturalWidth || img.width;
    const sourceH = img.naturalHeight || img.height;
    if (!sourceW || !sourceH) {
      throw new Error('Invalid image dimensions.');
    }

    const scale = Math.min(1, MAX_DIMENSION_PX / Math.max(sourceW, sourceH));
    const targetW = Math.max(1, Math.round(sourceW * scale));
    const targetH = Math.max(1, Math.round(sourceH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is not supported in this browser.');
    }

    // Fill warm-neutral white backdrop before drawing (handles transparent PNGs cleanly)
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    if (dataUrl.length > MAX_DISH_IMAGE_DATA_URL_LENGTH - 50_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    }
    if (dataUrl.length > MAX_DISH_IMAGE_DATA_URL_LENGTH) {
      throw new Error('Compressed photo is still too large. Try cropping or using a smaller photo.');
    }

    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const MAX_LOGO_DIMENSION_PX = 384;

/**
 * Validates and resizes a shop/restaurant logo image (PNG, JPG, or WEBP)
 * preserving transparency for PNG/WEBP logos while keeping payload compact.
 */
export async function compressShopLogoFile(file: File): Promise<string> {
  const mime = file.type.toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.has(mime)) {
    throw new Error('Please choose a PNG, JPG, or WEBP logo image.');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Logo file is too large (max 15 MB). Please choose a smaller image.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not read the selected logo image.'));
      image.src = objectUrl;
    });

    const sourceW = img.naturalWidth || img.width;
    const sourceH = img.naturalHeight || img.height;
    if (!sourceW || !sourceH) {
      throw new Error('Invalid logo image dimensions.');
    }

    const scale = Math.min(1, MAX_LOGO_DIMENSION_PX / Math.max(sourceW, sourceH));
    const targetW = Math.max(1, Math.round(sourceW * scale));
    const targetH = Math.max(1, Math.round(sourceH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is not supported in this browser.');
    }

    const keepAlpha = mime === 'image/png' || mime === 'image/webp';
    if (!keepAlpha) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let dataUrl = keepAlpha
      ? canvas.toDataURL('image/png')
      : canvas.toDataURL('image/jpeg', 0.88);

    if (dataUrl.length > MAX_DISH_IMAGE_DATA_URL_LENGTH - 50_000) {
      dataUrl = canvas.toDataURL('image/webp', 0.85);
    }
    if (dataUrl.length > MAX_DISH_IMAGE_DATA_URL_LENGTH) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    }
    if (dataUrl.length > MAX_DISH_IMAGE_DATA_URL_LENGTH) {
      throw new Error('Logo image is still too large after compression. Please use a simpler logo.');
    }

    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

let _supportsWebpCache: boolean | null = null;
function supportsWebpEncode(): boolean {
  if (_supportsWebpCache !== null) return _supportsWebpCache;
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    _supportsWebpCache = c.toDataURL('image/webp', 0.8).startsWith('data:image/webp');
  } catch {
    _supportsWebpCache = false;
  }
  return _supportsWebpCache;
}

async function decodeImageDimensions(file: File): Promise<{
  width: number;
  height: number;
  drawToCanvas: (ctx: CanvasRenderingContext2D, targetW: number, targetH: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        drawToCanvas: (ctx, targetW, targetH) => ctx.drawImage(bitmap, 0, 0, targetW, targetH),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to HTMLImageElement if createImageBitmap rejects a particular file variant
    }
  }

  const objectUrl = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read the selected image file.'));
    };
    image.src = objectUrl;
  });

  return {
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    drawToCanvas: (ctx, targetW, targetH) => ctx.drawImage(img, 0, 0, targetW, targetH),
    cleanup: () => URL.revokeObjectURL(objectUrl),
  };
}

function encodeCompactRaster(
  canvas: HTMLCanvasElement,
  targetLength: number,
  maxAllowedLength: number,
  initialQuality: number,
  fallbackQuality: number
): string {
  const mime = supportsWebpEncode() ? 'image/webp' : 'image/jpeg';
  let dataUrl = canvas.toDataURL(mime, initialQuality);
  if (dataUrl.length > targetLength) {
    dataUrl = canvas.toDataURL(mime, fallbackQuality);
  }
  if (dataUrl.length > maxAllowedLength && mime === 'image/webp') {
    dataUrl = canvas.toDataURL('image/webp', 0.45);
  } else if (dataUrl.length > maxAllowedLength) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.45);
  }
  return dataUrl;
}

const MAX_COVER_LONG_EDGE_PX = 1280;
const TARGET_COVER_DATA_URL_LENGTH = 210_000;

/**
 * Validates and compresses a restaurant cover / front photo (JPG, PNG, or WEBP)
 * preserving its exact original aspect ratio (portrait, square, or landscape)
 * into a compact WebP/JPEG data URI sized for fast upload & saving.
 */
export async function compressCoverImageFile(file: File): Promise<string> {
  const mime = file.type.toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.has(mime)) {
    throw new Error('Please choose a JPG, PNG, or WEBP cover photo.');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Cover photo is too large (max 15 MB). Please choose a smaller image.');
  }

  const decoded = await decodeImageDimensions(file);
  try {
    const sourceW = decoded.width;
    const sourceH = decoded.height;
    if (!sourceW || !sourceH) {
      throw new Error('Invalid cover image dimensions.');
    }

    const scale = Math.min(1, MAX_COVER_LONG_EDGE_PX / Math.max(sourceW, sourceH));
    const targetW = Math.max(1, Math.round(sourceW * scale));
    const targetH = Math.max(1, Math.round(sourceH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is not supported in this browser.');
    }

    ctx.fillStyle = '#1C1917';
    ctx.fillRect(0, 0, targetW, targetH);
    decoded.drawToCanvas(ctx, targetW, targetH);

    const dataUrl = encodeCompactRaster(
      canvas,
      TARGET_COVER_DATA_URL_LENGTH,
      MAX_DISH_IMAGE_DATA_URL_LENGTH,
      0.78,
      0.6
    );
    if (dataUrl.length > MAX_DISH_IMAGE_DATA_URL_LENGTH) {
      throw new Error('Compressed cover photo is still too large. Please try a simpler image.');
    }

    return dataUrl;
  } finally {
    decoded.cleanup();
  }
}

const MAX_AVATAR_DIMENSION_PX = 320;
const MAX_AVATAR_DATA_URL_LENGTH = 260_000;

/**
 * Validates, center-crops, and compresses a customer profile photo into a square raster JPEG data URI.
 */
export async function compressProfileAvatarFile(file: File): Promise<string> {
  const mime = file.type.toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.has(mime)) {
    throw new Error('Please choose a JPG, PNG, or WEBP profile photo.');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Photo is too large (max 15 MB). Please choose a smaller image.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not read the selected photo.'));
      image.src = objectUrl;
    });

    const sourceW = img.naturalWidth || img.width;
    const sourceH = img.naturalHeight || img.height;
    if (!sourceW || !sourceH) {
      throw new Error('Invalid image dimensions.');
    }

    // Center-crop to a clean square avatar
    const side = Math.min(sourceW, sourceH);
    const sx = Math.round((sourceW - side) / 2);
    const sy = Math.round((sourceH - side) / 2);
    const target = Math.min(MAX_AVATAR_DIMENSION_PX, side);

    const canvas = document.createElement('canvas');
    canvas.width = target;
    canvas.height = target;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is not supported in this browser.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, target, target);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, target, target);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    if (dataUrl.length > MAX_AVATAR_DATA_URL_LENGTH) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.68);
    }
    if (dataUrl.length > MAX_AVATAR_DATA_URL_LENGTH) {
      throw new Error('Profile photo is still too large after compression. Please pick another image.');
    }

    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const MAX_GALLERY_DIMENSION_PX = 1024;
const TARGET_GALLERY_DATA_URL_LENGTH = 140_000;
const MAX_GALLERY_DATA_URL_LENGTH = 260_000;

/**
 * Validates and compresses a restaurant website gallery photo (JPG, PNG, or WEBP)
 * into a lightweight, crisp WebP/JPEG data URI for near-instant multi-photo saving.
 */
export async function compressGalleryImageFile(file: File): Promise<string> {
  const mime = file.type.toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.has(mime)) {
    throw new Error('Please choose JPG, PNG, or WEBP photos for your gallery.');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Photo file is too large (max 15 MB). Please choose a smaller image.');
  }

  const decoded = await decodeImageDimensions(file);
  try {
    const sourceW = decoded.width;
    const sourceH = decoded.height;
    if (!sourceW || !sourceH) {
      throw new Error('Invalid image dimensions.');
    }

    const scale = Math.min(1, MAX_GALLERY_DIMENSION_PX / Math.max(sourceW, sourceH));
    const targetW = Math.max(1, Math.round(sourceW * scale));
    const targetH = Math.max(1, Math.round(sourceH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is not supported in this browser.');
    }

    ctx.fillStyle = '#141210';
    ctx.fillRect(0, 0, targetW, targetH);
    decoded.drawToCanvas(ctx, targetW, targetH);

    const dataUrl = encodeCompactRaster(
      canvas,
      TARGET_GALLERY_DATA_URL_LENGTH,
      MAX_GALLERY_DATA_URL_LENGTH,
      0.74,
      0.56
    );
    if (dataUrl.length > MAX_DISH_IMAGE_DATA_URL_LENGTH) {
      throw new Error('Compressed gallery photo is still too large. Please try a simpler image.');
    }

    return dataUrl;
  } finally {
    decoded.cleanup();
  }
}


