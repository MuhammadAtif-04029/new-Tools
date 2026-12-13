import { detectClientImageFormat, uint8ToBase64 } from './browserUtils';

export interface ResizeDimensionsInput {
  srcWidth: number;
  srcHeight: number;
  targetWidth?: number;
  targetHeight?: number;
  lockAspect: boolean;
  scalePercent?: number;
}

export interface FastImageToolResult {
  filename: string;
  mimeType: string;
  base64?: string;
  previewPngBase64?: string;
  text?: string;
  swatches?: string[];
  meta?: Record<string, string | number | boolean>;
}

export function computeResizeDimensions(input: ResizeDimensionsInput): {
  width: number;
  height: number;
} {
  const srcW = Math.max(1, Math.round(input.srcWidth || 1));
  const srcH = Math.max(1, Math.round(input.srcHeight || 1));

  if (input.scalePercent && input.scalePercent > 0) {
    const scale = Math.min(4, Math.max(0.05, input.scalePercent / 100));
    return {
      width: Math.min(4096, Math.max(1, Math.round(srcW * scale))),
      height: Math.min(4096, Math.max(1, Math.round(srcH * scale))),
    };
  }

  let w = input.targetWidth && input.targetWidth > 0 ? Math.round(input.targetWidth) : srcW;
  let h = input.targetHeight && input.targetHeight > 0 ? Math.round(input.targetHeight) : srcH;

  if (input.lockAspect) {
    if (input.targetWidth && input.targetWidth > 0) {
      h = Math.max(1, Math.round((w * srcH) / srcW));
    } else if (input.targetHeight && input.targetHeight > 0) {
      w = Math.max(1, Math.round((h * srcW) / srcH));
    }
  }

  return {
    width: Math.min(4096, Math.max(1, w)),
    height: Math.min(4096, Math.max(1, h)),
  };
}

export function computeRoundedRadiusPx(
  width: number,
  height: number,
  radiusPercent: number,
  circleMask: boolean
): { width: number; height: number; radiusPx: number } {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  if (circleMask) {
    const side = Math.min(safeW, safeH);
    return { width: side, height: side, radiusPx: Math.floor(side / 2) };
  }
  const pct = Math.min(50, Math.max(0, radiusPercent));
  const minDim = Math.min(safeW, safeH);
  return {
    width: safeW,
    height: safeH,
    radiusPx: Math.round((minDim * pct) / 100),
  };
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode image in browser canvas.'));
    };
    img.src = url;
  });
}

async function canvasEncodeAsync(
  canvas: HTMLCanvasElement,
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp',
  quality = 0.92
): Promise<{ base64: string; mimeType: string; sizeBytes: number }> {
  const blob = await new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), mimeType, mimeType === 'image/png' ? undefined : quality);
    } catch {
      resolve(null);
    }
  });
  if (blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return {
      base64: uint8ToBase64(bytes),
      mimeType: blob.type || mimeType,
      sizeBytes: bytes.length,
    };
  }
  const dataUrl =
    mimeType === 'image/png' ? canvas.toDataURL('image/png') : canvas.toDataURL(mimeType, quality);
  const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/);
  const base64 = dataUrl.split(',')[1] || '';
  return {
    base64,
    mimeType: mimeMatch ? mimeMatch[1] : mimeType,
    sizeBytes: Math.floor((base64.length * 3) / 4),
  };
}

function sanitizeBaseName(name: string, fallback: string): string {
  const stem = name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return stem || fallback;
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const clamped = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, clamped);
    return;
  }
  ctx.moveTo(x + clamped, y);
  ctx.lineTo(x + w - clamped, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + clamped);
  ctx.lineTo(x + w, y + h - clamped);
  ctx.quadraticCurveTo(x + w, y + h, x + w - clamped, y + h);
  ctx.lineTo(x + clamped, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - clamped);
  ctx.lineTo(x, y + clamped);
  ctx.quadraticCurveTo(x, y, x + clamped, y);
}

export async function normalizeRasterImageFileForServer(
  file: File,
  opts?: { forAiVision?: boolean }
): Promise<File> {
  const mime = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  const needsTranscode =
    mime === 'image/webp' ||
    mime === 'image/svg+xml' ||
    mime === 'image/avif' ||
    /\.(webp|svg|avif)$/i.test(name) ||
    (opts?.forAiVision &&
      (mime === 'image/bmp' ||
        mime === 'image/tiff' ||
        mime === 'image/gif' ||
        /\.(bmp|tiff?|gif)$/i.test(name)));

  if (!needsTranscode) return file;

  let img: HTMLImageElement;
  try {
    img = await loadImageFromFile(file);
  } catch {
    return file;
  }
  const width = Math.max(1, img.naturalWidth || img.width || 480);
  const height = Math.max(1, img.naturalHeight || img.height || 320);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;
  ctx.drawImage(img, 0, 0, width, height);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/png');
  });
  if (!blob) return file;

  const cleanStem = sanitizeBaseName(file.name, 'image');
  return new File([blob], `${cleanStem}.png`, { type: 'image/png' });
}

export async function applyRoundedCornersCanvas(
  file: File,
  opts: { radiusPercent: number; circleMask: boolean }
): Promise<{
  filename: string;
  mimeType: string;
  base64: string;
  meta: { width: number; height: number; radiusPx: number; sizeBytes: number };
}> {
  const img = await loadImageFromFile(file);
  const { width, height, radiusPx } = computeRoundedRadiusPx(
    img.naturalWidth || img.width,
    img.naturalHeight || img.height,
    opts.radiusPercent,
    opts.circleMask
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable.');

  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.beginPath();
  if (opts.circleMask) {
    ctx.arc(width / 2, height / 2, radiusPx, 0, Math.PI * 2);
  } else {
    traceRoundedRect(ctx, 0, 0, width, height, radiusPx);
  }
  ctx.closePath();
  ctx.clip();

  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const sx = opts.circleMask ? Math.max(0, Math.floor((srcW - width) / 2)) : 0;
  const sy = opts.circleMask ? Math.max(0, Math.floor((srcH - height) / 2)) : 0;
  ctx.drawImage(img, sx, sy, width, height, 0, 0, width, height);
  ctx.restore();

  const { base64, sizeBytes } = await canvasEncodeAsync(canvas, 'image/png');
  return {
    filename: `${sanitizeBaseName(file.name, 'image')}-rounded.png`,
    mimeType: 'image/png',
    base64,
    meta: { width, height, radiusPx, sizeBytes },
  };
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !line) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

export async function applyMemeTextCanvas(
  file: File,
  opts: { topText: string; bottomText: string; uppercase?: boolean }
): Promise<{
  filename: string;
  mimeType: string;
  base64: string;
  meta: { width: number; height: number; sizeBytes: number };
}> {
  const formatLine = (raw: string) =>
    (opts.uppercase !== false ? raw.toUpperCase() : raw).trim();

  const top = formatLine(opts.topText);
  const bottom = formatLine(opts.bottomText);
  if (!top && !bottom) {
    throw new Error('Enter a top or bottom caption before rendering.');
  }

  const img = await loadImageFromFile(file);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable.');

  ctx.drawImage(img, 0, 0, width, height);

  const fontSize = Math.max(20, Math.round(Math.min(width, height) * 0.105));
  ctx.font = `900 ${fontSize}px Impact, "Arial Black", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#110C0D';
  ctx.lineWidth = Math.max(3, Math.round(fontSize * 0.14));
  ctx.lineJoin = 'round';
  const maxTextWidth = width * 0.9;
  const lineHeight = Math.round(fontSize * 1.12);

  if (top) {
    ctx.textBaseline = 'top';
    const lines = wrapCanvasLines(ctx, top, maxTextWidth);
    const startY = Math.round(height * 0.045);
    lines.forEach((ln, idx) => {
      const y = startY + idx * lineHeight;
      ctx.strokeText(ln, width / 2, y, maxTextWidth);
      ctx.fillText(ln, width / 2, y, maxTextWidth);
    });
  }
  if (bottom) {
    ctx.textBaseline = 'bottom';
    const lines = wrapCanvasLines(ctx, bottom, maxTextWidth);
    const endY = Math.round(height * 0.955);
    lines.forEach((ln, idx) => {
      const y = endY - (lines.length - 1 - idx) * lineHeight;
      ctx.strokeText(ln, width / 2, y, maxTextWidth);
      ctx.fillText(ln, width / 2, y, maxTextWidth);
    });
  }

  const { base64, sizeBytes } = await canvasEncodeAsync(canvas, 'image/png');
  return {
    filename: `${sanitizeBaseName(file.name, 'meme')}-captioned.png`,
    mimeType: 'image/png',
    base64,
    meta: { width, height, sizeBytes },
  };
}

export async function applyWatermarkCanvas(
  file: File,
  opts: { text: string; opacity: number; color: string; tiled: boolean }
): Promise<{
  filename: string;
  mimeType: string;
  base64: string;
  meta: { width: number; height: number; tiled: boolean; sizeBytes: number };
}> {
  const stamp = opts.text.trim() || 'PICO TOOLS';
  const img = await loadImageFromFile(file);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable.');

  ctx.drawImage(img, 0, 0, width, height);
  ctx.save();
  ctx.globalAlpha = Math.min(0.95, Math.max(0.08, opts.opacity));
  ctx.fillStyle = opts.color || '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const baseSize = Math.max(16, Math.round(Math.min(width, height) * (opts.tiled ? 0.065 : 0.11)));
  ctx.font = `800 ${baseSize}px system-ui, sans-serif`;

  if (opts.tiled) {
    const stepX = Math.max(140, Math.round(width * 0.34));
    const stepY = Math.max(96, Math.round(height * 0.3));
    for (let y = stepY * 0.45; y < height; y += stepY) {
      for (let x = stepX * 0.45; x < width; x += stepX) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(-0.42);
        ctx.fillText(stamp, 0, 0);
        ctx.restore();
      }
    }
  } else {
    ctx.translate(width / 2, height / 2);
    ctx.rotate(-0.42);
    ctx.fillText(stamp, 0, 0, width * 0.88);
  }
  ctx.restore();

  const { base64, sizeBytes } = await canvasEncodeAsync(canvas, 'image/png');
  return {
    filename: `${sanitizeBaseName(file.name, 'image')}-watermarked.png`,
    mimeType: 'image/png',
    base64,
    meta: { width, height, tiled: opts.tiled, sizeBytes },
  };
}

export function sanitizeSvgMarkup(rawSvg: string): string {
  let cleaned = rawSvg
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<foreignObject\b[^<]*(?:(?!<\/foreignObject>)<[^<]*)*<\/foreignObject>/gis, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\b(?:xlink:)?href\s*=\s*(["'])\s*(?:javascript|vbscript|data:text\/html)[^"']*\1/gi, '');
  if (!/<svg[\s>]/i.test(cleaned)) {
    throw new Error('Input does not contain valid SVG vector markup.');
  }
  if (!/<svg\b[^>]*\bxmlns\s*=/i.test(cleaned)) {
    cleaned = cleaned.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return cleaned;
}

function parseSvgIntrinsicDimensions(svgMarkup: string): { w?: number; h?: number } {
  const openTagMatch = svgMarkup.match(/<svg\b([^>]*)>/i);
  if (!openTagMatch) return {};
  const attrs = openTagMatch[1];
  const wAttr = attrs.match(/\bwidth\s*=\s*["']\s*([0-9.]+)(?:px)?\s*["']/i);
  const hAttr = attrs.match(/\bheight\s*=\s*["']\s*([0-9.]+)(?:px)?\s*["']/i);
  if (wAttr && hAttr) {
    const w = Number(wAttr[1]);
    const h = Number(hAttr[1]);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return { w, h };
    }
  }
  const vbMatch = attrs.match(
    /\bviewBox\s*=\s*["']\s*[-0-9.]+[\s,]+[-0-9.]+[\s,]+([0-9.]+)[\s,]+([0-9.]+)\s*["']/i
  );
  if (vbMatch) {
    const w = Number(vbMatch[1]);
    const h = Number(vbMatch[2]);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return { w, h };
    }
  }
  return {};
}

export function buildIcoFromPngBytes(pngBytes: Uint8Array, size: number): Uint8Array {
  const dim = size >= 256 ? 0 : Math.max(16, Math.min(255, Math.round(size)));
  const headerSize = 6 + 16;
  const out = new Uint8Array(headerSize + pngBytes.length);
  const view = new DataView(out.buffer);
  view.setUint16(0, 0, true);
  view.setUint16(2, 1, true);
  view.setUint16(4, 1, true);
  out[6] = dim;
  out[7] = dim;
  out[8] = 0;
  out[9] = 0;
  view.setUint16(10, 1, true);
  view.setUint16(12, 32, true);
  view.setUint32(14, pngBytes.length, true);
  view.setUint32(18, headerSize, true);
  out.set(pngBytes, headerSize);
  return out;
}

export async function convertCanvasImageFormat(
  file: File,
  opts: { target: 'webp' | 'png' | 'jpg' | 'jpeg'; quality?: number; bgColor?: string }
): Promise<{
  filename: string;
  mimeType: string;
  base64: string;
  meta: { format: string; width: number; height: number; originalBytes: number; sizeBytes: number };
}> {
  const img = await loadImageFromFile(file);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable.');

  const isJpeg = opts.target === 'jpg' || opts.target === 'jpeg';
  if (isJpeg) {
    ctx.fillStyle = opts.bgColor || '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(img, 0, 0, width, height);

  const requestedMime =
    opts.target === 'webp' ? 'image/webp' : isJpeg ? 'image/jpeg' : 'image/png';
  const quality = Math.min(1, Math.max(0.1, (opts.quality ?? 90) / 100));
  const { base64, mimeType: actualMime, sizeBytes } = await canvasEncodeAsync(
    canvas,
    requestedMime,
    quality
  );
  const ext = actualMime === 'image/png' && opts.target === 'webp' ? 'png' : opts.target;

  return {
    filename: `${sanitizeBaseName(file.name, 'image')}.${ext}`,
    mimeType: actualMime,
    base64,
    meta: {
      format: ext.toUpperCase(),
      width,
      height,
      originalBytes: file.size,
      sizeBytes,
    },
  };
}

export async function rasterizeSvgToImage(
  svgMarkup: string,
  opts: { target: 'png' | 'jpg'; scale: 1 | 2 | 3; bgColor?: string; filename?: string }
): Promise<{
  filename: string;
  mimeType: string;
  base64: string;
  meta: { format: string; width: number; height: number; scale: number; sizeBytes: number };
}> {
  const safeSvg = sanitizeSvgMarkup(svgMarkup);
  const parsedDims = parseSvgIntrinsicDimensions(safeSvg);
  const blob = new Blob([safeSvg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not render SVG artwork.'));
      el.src = url;
    });

    const baseW = Math.max(32, img.naturalWidth || parsedDims.w || 480);
    const baseH = Math.max(32, img.naturalHeight || parsedDims.h || 320);
    const scale = Math.min(3, Math.max(1, opts.scale || 2));
    const width = Math.min(4096, Math.round(baseW * scale));
    const height = Math.min(4096, Math.round(baseH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable.');

    if (opts.target === 'jpg') {
      ctx.fillStyle = opts.bgColor || '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(img, 0, 0, width, height);

    const mimeType = opts.target === 'jpg' ? 'image/jpeg' : 'image/png';
    const { base64, sizeBytes } = await canvasEncodeAsync(canvas, mimeType, 0.92);

    return {
      filename: `${sanitizeBaseName(opts.filename || 'vector-export', 'vector')}-${scale}x.${opts.target}`,
      mimeType,
      base64,
      meta: { format: opts.target.toUpperCase(), width, height, scale, sizeBytes },
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function convertImageToIcoCanvas(
  file: File,
  iconSize: 16 | 32 | 48 | 64 | 128
): Promise<{
  filename: string;
  mimeType: string;
  base64: string;
  previewPngBase64: string;
  meta: { width: number; height: number; sizeBytes: number };
}> {
  const img = await loadImageFromFile(file);
  const size = iconSize;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable.');

  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const scale = Math.min(size / srcW, size / srcH);
  const drawW = Math.max(1, Math.round(srcW * scale));
  const drawH = Math.max(1, Math.round(srcH * scale));
  const dx = Math.floor((size - drawW) / 2);
  const dy = Math.floor((size - drawH) / 2);
  ctx.drawImage(img, dx, dy, drawW, drawH);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode ICO frame.'))), 'image/png');
  });
  const pngBytes = new Uint8Array(await blob.arrayBuffer());
  const pngBase64 = uint8ToBase64(pngBytes);
  const icoBytes = buildIcoFromPngBytes(pngBytes, size);

  return {
    filename: `${sanitizeBaseName(file.name, 'favicon')}-${size}x${size}.ico`,
    mimeType: 'image/x-icon',
    base64: uint8ToBase64(icoBytes),
    previewPngBase64: pngBase64,
    meta: { width: size, height: size, sizeBytes: icoBytes.length },
  };
}

// ====================================================================
// Native Canvas + Typed-Array Raster Acceleration (5-25ms vs Server Jimp)
// Returns null if format requires server codec (e.g., TIFF or BMP/TIFF/GIF export).
// ====================================================================
function parseHexRgbFast(hex: string): { r: number; g: number; b: number } {
  let clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
  }
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    throw new Error('Color must match #RRGGBB format.');
  }
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function fastBoxBlurRgba(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.max(1, Math.min(30, Math.round(radius)));
  if (width <= 1 || height <= 1) return;
  const temp = new Uint8ClampedArray(data.length);
  const rEach = Math.max(1, Math.round(r * 0.72));
  const winW = rEach * 2 + 1;

  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < height; y++) {
      const rowStart = y * width * 4;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sa = 0;
      for (let k = -rEach; k <= rEach; k++) {
        const sx = k < 0 ? 0 : k >= width ? width - 1 : k;
        const idx = rowStart + sx * 4;
        sr += data[idx];
        sg += data[idx + 1];
        sb += data[idx + 2];
        sa += data[idx + 3];
      }
      for (let x = 0; x < width; x++) {
        const outIdx = rowStart + x * 4;
        temp[outIdx] = (sr / winW) | 0;
        temp[outIdx + 1] = (sg / winW) | 0;
        temp[outIdx + 2] = (sb / winW) | 0;
        temp[outIdx + 3] = (sa / winW) | 0;
        const subIdx = rowStart + Math.max(0, x - rEach) * 4;
        const addIdx = rowStart + Math.min(width - 1, x + rEach + 1) * 4;
        sr += data[addIdx] - data[subIdx];
        sg += data[addIdx + 1] - data[subIdx + 1];
        sb += data[addIdx + 2] - data[subIdx + 2];
        sa += data[addIdx + 3] - data[subIdx + 3];
      }
    }

    const rowStride = width * 4;
    for (let x = 0; x < width; x++) {
      const colOffset = x * 4;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sa = 0;
      for (let k = -rEach; k <= rEach; k++) {
        const sy = k < 0 ? 0 : k >= height ? height - 1 : k;
        const idx = sy * rowStride + colOffset;
        sr += temp[idx];
        sg += temp[idx + 1];
        sb += temp[idx + 2];
        sa += temp[idx + 3];
      }
      for (let y = 0; y < height; y++) {
        const outIdx = y * rowStride + colOffset;
        data[outIdx] = (sr / winW) | 0;
        data[outIdx + 1] = (sg / winW) | 0;
        data[outIdx + 2] = (sb / winW) | 0;
        data[outIdx + 3] = (sa / winW) | 0;
        const subIdx = Math.max(0, y - rEach) * rowStride + colOffset;
        const addIdx = Math.min(height - 1, y + rEach + 1) * rowStride + colOffset;
        sr += temp[addIdx] - temp[subIdx];
        sg += temp[addIdx + 1] - temp[subIdx + 1];
        sb += temp[addIdx + 2] - temp[subIdx + 2];
        sa += temp[addIdx + 3] - temp[subIdx + 3];
      }
    }
  }
}

export async function runFastBrowserImageTool(
  toolId: string,
  file: File,
  opts: Record<string, unknown>
): Promise<FastImageToolResult | null> {
  // Check if a server-only target format is requested
  if (toolId === 'image-convert' && opts.target !== 'png' && opts.target !== 'jpeg') {
    return null;
  }
  if (toolId === 'gif-converter' && opts.target !== 'png' && opts.target !== 'jpg') {
    return null;
  }

  let img: HTMLImageElement;
  try {
    img = await loadImageFromFile(file);
  } catch {
    return null;
  }

  const srcW = Math.max(1, img.naturalWidth || img.width);
  const srcH = Math.max(1, img.naturalHeight || img.height);
  const base = sanitizeBaseName(file.name, 'image');

  if (toolId === 'color-palette') {
    const c = document.createElement('canvas');
    c.width = Math.min(96, srcW);
    c.height = Math.max(1, Math.round((c.width * srcH) / srcW));
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    const counts = new Map<string, { r: number; g: number; b: number; count: number }>();
    let sampled = 0;

    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      const r = Math.min(255, Math.round(data[i] / 24) * 24);
      const g = Math.min(255, Math.round(data[i + 1] / 24) * 24);
      const b = Math.min(255, Math.round(data[i + 2] / 24) * 24);
      const key = `${r},${g},${b}`;
      const prev = counts.get(key);
      if (prev) prev.count += 1;
      else counts.set(key, { r, g, b, count: 1 });
      sampled++;
    }

    const sorted = [...counts.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 6)
      .map((item) => {
        const hex =
          '#' +
          [item.r, item.g, item.b]
            .map((v) => v.toString(16).padStart(2, '0').toUpperCase())
            .join('');
        const pct = sampled > 0 ? Math.round((item.count / sampled) * 100) : 0;
        return { hex, line: `${hex} (${pct}%)` };
      });

    const cssVars = sorted.map((s, idx) => `--palette-${idx + 1}: ${s.hex};`).join('\n');
    return {
      filename: 'palette-tokens.css',
      mimeType: 'text/css',
      text: `${cssVars}\n\n/* Breakdown:\n${sorted.map((s) => s.line).join('\n')}\n*/`,
      swatches: sorted.map((s) => s.hex),
      meta: { swatchCount: sorted.length, width: srcW, height: srcH },
    };
  }

  if (toolId === 'image-metadata') {
    const strip = opts.strip !== false && String(opts.strip) !== 'false';
    const detected = await detectClientImageFormat(file);
    const megapixels = Number(((srcW * srcH) / 1_000_000).toFixed(2));
    const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
    const d = gcd(srcW, srcH);
    const aspectRatio = `${Math.round(srcW / d)}:${Math.round(srcH / d)}`;
    const reportLines = [
      `File: ${file.name}`,
      `Detected Format: ${detected}`,
      `Original Size: ${file.size} bytes`,
      `Dimensions: ${srcW} × ${srcH} px (${megapixels} MP)`,
      `Exact Ratio: ${aspectRatio}`,
      `EXIF / Metadata Strip: ${strip ? 'Clean PNG re-encoded (0 EXIF tags)' : 'Inspect only'}`,
    ];
    if (!strip) {
      return {
        filename: `${base}-info.txt`,
        mimeType: 'text/plain',
        text: reportLines.join('\n'),
        meta: { width: srcW, height: srcH, megapixels, aspectRatio },
      };
    }
    const c = document.createElement('canvas');
    c.width = srcW;
    c.height = srcH;
    c.getContext('2d')!.drawImage(img, 0, 0, srcW, srcH);
    const { base64, sizeBytes } = await canvasEncodeAsync(c, 'image/png');
    return {
      filename: `${base}-clean.png`,
      mimeType: 'image/png',
      base64,
      text: reportLines.join('\n'),
      meta: { width: srcW, height: srcH, megapixels, aspectRatio, sizeBytes },
    };
  }

  if (toolId === 'image-crop') {
    const ratio = String(opts.ratio || '1:1');
    const [rw, rh] =
      ratio === '16:9' ? [16, 9] : ratio === '4:3' ? [4, 3] : ratio === '4:5' ? [4, 5] : [1, 1];
    const srcRatio = srcW / srcH;
    const targetRatio = rw / rh;
    let cropW = srcW;
    let cropH = srcH;
    if (srcRatio > targetRatio) {
      cropW = Math.max(1, Math.round(srcH * targetRatio));
    } else {
      cropH = Math.max(1, Math.round(srcW / targetRatio));
    }
    const sx = Math.max(0, Math.floor((srcW - cropW) / 2));
    const sy = Math.max(0, Math.floor((srcH - cropH) / 2));

    const c = document.createElement('canvas');
    c.width = cropW;
    c.height = cropH;
    c.getContext('2d')!.drawImage(img, sx, sy, cropW, cropH, 0, 0, cropW, cropH);
    const { base64, sizeBytes } = await canvasEncodeAsync(c, 'image/png');
    return {
      filename: `${base}-${ratio.replace(':', 'x')}.png`,
      mimeType: 'image/png',
      base64,
      meta: { ratio, width: cropW, height: cropH, sizeBytes },
    };
  }

  if (toolId === 'image-resize') {
    const { width: outW, height: outH } = computeResizeDimensions({
      srcWidth: srcW,
      srcHeight: srcH,
      targetWidth: Number(opts.width || 0),
      targetHeight: Number(opts.height || 0),
      lockAspect: String(opts.lockAspect ?? 'true') !== 'false',
      scalePercent: Number(opts.scalePercent || 0),
    });
    const c = document.createElement('canvas');
    c.width = outW;
    c.height = outH;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, outW, outH);
    const { base64, sizeBytes } = await canvasEncodeAsync(c, 'image/png');
    return {
      filename: `${base}-${outW}x${outH}.png`,
      mimeType: 'image/png',
      base64,
      meta: { width: outW, height: outH, sizeBytes },
    };
  }

  if (toolId === 'image-compress') {
    const quality = Math.min(100, Math.max(10, Math.round(Number(opts.quality ?? 75))));
    const maxWidth = Math.min(4096, Math.max(0, Math.round(Number(opts.maxWidth ?? 0))));
    const format = opts.format === 'png' ? 'png' : 'jpeg';
    let outW = srcW;
    let outH = srcH;
    if (maxWidth > 0 && srcW > maxWidth) {
      outW = maxWidth;
      outH = Math.max(1, Math.round((srcH * outW) / srcW));
    }
    const c = document.createElement('canvas');
    c.width = outW;
    c.height = outH;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (format === 'jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);
    }
    ctx.drawImage(img, 0, 0, outW, outH);
    const mime = format === 'png' ? 'image/png' : 'image/jpeg';
    const { base64, sizeBytes } = await canvasEncodeAsync(c, mime, quality / 100);
    const savings =
      file.size > 0 ? Math.round(((file.size - sizeBytes) / file.size) * 100) : 0;
    return {
      filename: `${base}-compressed.${format === 'png' ? 'png' : 'jpg'}`,
      mimeType: mime,
      base64,
      meta: {
        width: outW,
        height: outH,
        originalBytes: file.size,
        outputBytes: sizeBytes,
        savingsPercent: savings,
      },
    };
  }

  if (
    toolId === 'png-to-jpg' ||
    toolId === 'png-to-jpeg' ||
    toolId === 'jpg-to-png' ||
    toolId === 'jpeg-to-png' ||
    toolId === 'image-convert' ||
    toolId === 'gif-converter'
  ) {
    let target: 'png' | 'jpg' | 'jpeg' = 'png';
    if (toolId === 'png-to-jpg') target = 'jpg';
    else if (toolId === 'png-to-jpeg') target = 'jpeg';
    else if (toolId === 'image-convert') target = opts.target === 'jpeg' ? 'jpeg' : 'png';
    else if (toolId === 'gif-converter') target = opts.target === 'jpg' ? 'jpg' : 'png';

    const bgColor =
      opts.bgHex && typeof opts.bgHex === 'string'
        ? `#${parseHexRgbFast(opts.bgHex).r.toString(16).padStart(2, '0')}${parseHexRgbFast(opts.bgHex).g.toString(16).padStart(2, '0')}${parseHexRgbFast(opts.bgHex).b.toString(16).padStart(2, '0')}`
        : '#FFFFFF';

    return await convertCanvasImageFormat(file, {
      target,
      quality: Number(opts.quality ?? 90),
      bgColor,
    });
  }

  if (toolId === 'image-rotate' || toolId === 'image-editor') {
    const rawAngle = toolId === 'image-rotate' ? Number(opts.angle ?? 90) : Number(opts.rotate ?? 0);
    const angle = ((rawAngle % 360) + 360) % 360;
    const flipH = opts.flipH === true || String(opts.flipH) === 'true';
    const flipV = opts.flipV === true || String(opts.flipV) === 'true';
    const swapDims = angle === 90 || angle === 270;
    const outW = swapDims ? srcH : srcW;
    const outH = swapDims ? srcW : srcH;

    const c = document.createElement('canvas');
    c.width = outW;
    c.height = outH;
    const ctx = c.getContext('2d')!;

    const wantJpg = toolId === 'image-rotate' && opts.format === 'jpg';
    if (wantJpg) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);
    }

    ctx.save();
    ctx.translate(outW / 2, outH / 2);
    if (angle !== 0) ctx.rotate((angle * Math.PI) / 180);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    ctx.drawImage(img, -srcW / 2, -srcH / 2, srcW, srcH);
    ctx.restore();

    if (toolId === 'image-editor') {
      const filter = String(opts.filter || 'none');
      const brightness = Math.max(-0.8, Math.min(0.8, Number(opts.brightness ?? 0)));
      const contrast = Math.max(-0.8, Math.min(0.8, Number(opts.contrast ?? 0)));
      if (filter !== 'none' || brightness !== 0 || contrast !== 0) {
        const imgData = ctx.getImageData(0, 0, outW, outH);
        const data = imgData.data;
        const bOff = brightness * 255;
        const cFactor = contrast === 0 ? 1 : (1 + contrast) / (1 - contrast + 1e-6);
        const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
        for (let i = 0; i < data.length; i += 4) {
          let r = data[i];
          let g = data[i + 1];
          let b = data[i + 2];
          if (brightness !== 0) {
            r += bOff;
            g += bOff;
            b += bOff;
          }
          if (contrast !== 0) {
            r = (r - 128) * cFactor + 128;
            g = (g - 128) * cFactor + 128;
            b = (b - 128) * cFactor + 128;
          }
          r = clamp(r);
          g = clamp(g);
          b = clamp(b);
          if (filter === 'greyscale') {
            const l = clamp(0.2126 * r + 0.7152 * g + 0.0722 * b);
            r = l;
            g = l;
            b = l;
          } else if (filter === 'sepia') {
            const nr = clamp(0.393 * r + 0.769 * g + 0.189 * b);
            const ng = clamp(0.349 * r + 0.686 * g + 0.168 * b);
            const nb = clamp(0.272 * r + 0.534 * g + 0.131 * b);
            r = nr;
            g = ng;
            b = nb;
          } else if (filter === 'invert') {
            r = 255 - r;
            g = 255 - g;
            b = 255 - b;
          }
          data[i] = r;
          data[i + 1] = g;
          data[i + 2] = b;
        }
        ctx.putImageData(imgData, 0, 0);
      }
      const { base64, sizeBytes } = await canvasEncodeAsync(c, 'image/png');
      return {
        filename: `${base}-graded.png`,
        mimeType: 'image/png',
        base64,
        meta: { width: outW, height: outH, sizeBytes },
      };
    }

    const mime = wantJpg ? 'image/jpeg' : 'image/png';
    const ext = wantJpg ? 'jpg' : 'png';
    const { base64, sizeBytes } = await canvasEncodeAsync(c, mime, 0.92);
    return {
      filename: `${base}-oriented.${ext}`,
      mimeType: mime,
      base64,
      meta: { width: outW, height: outH, angle, sizeBytes },
    };
  }

  if (toolId === 'image-pixelate') {
    const blockSize = Math.max(2, Math.min(40, Math.round(Number(opts.blockSize ?? 12))));
    const smallW = Math.max(1, Math.round(srcW / blockSize));
    const smallH = Math.max(1, Math.round(srcH / blockSize));
    const tiny = document.createElement('canvas');
    tiny.width = smallW;
    tiny.height = smallH;
    const tCtx = tiny.getContext('2d')!;
    tCtx.imageSmoothingEnabled = true;
    tCtx.drawImage(img, 0, 0, smallW, smallH);

    const c = document.createElement('canvas');
    c.width = srcW;
    c.height = srcH;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tiny, 0, 0, smallW, smallH, 0, 0, srcW, srcH);
    const { base64, sizeBytes } = await canvasEncodeAsync(c, 'image/png');
    return {
      filename: `${base}-pixelated.png`,
      mimeType: 'image/png',
      base64,
      meta: { width: srcW, height: srcH, blockSize, sizeBytes },
    };
  }

  if (toolId === 'image-grayscale') {
    const contrast = Math.max(-0.4, Math.min(0.6, Number(opts.contrast ?? 0)));
    const c = document.createElement('canvas');
    c.width = srcW;
    c.height = srcH;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0, srcW, srcH);
    const imgData = ctx.getImageData(0, 0, srcW, srcH);
    const data = imgData.data;
    const factor = contrast === 0 ? 1 : (1 + contrast) / (1 - contrast + 1e-6);
    for (let i = 0; i < data.length; i += 4) {
      let l = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      if (contrast !== 0) l = (l - 128) * factor + 128;
      const v = l < 0 ? 0 : l > 255 ? 255 : Math.round(l);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
    }
    ctx.putImageData(imgData, 0, 0);
    const { base64, sizeBytes } = await canvasEncodeAsync(c, 'image/png');
    return {
      filename: `${base}-mono.png`,
      mimeType: 'image/png',
      base64,
      meta: { width: srcW, height: srcH, contrast, sizeBytes },
    };
  }

  if (toolId === 'image-invert') {
    const c = document.createElement('canvas');
    c.width = srcW;
    c.height = srcH;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0, srcW, srcH);
    const imgData = ctx.getImageData(0, 0, srcW, srcH);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 255 - data[i];
      data[i + 1] = 255 - data[i + 1];
      data[i + 2] = 255 - data[i + 2];
    }
    ctx.putImageData(imgData, 0, 0);
    const { base64, sizeBytes } = await canvasEncodeAsync(c, 'image/png');
    return {
      filename: `${base}-inverted.png`,
      mimeType: 'image/png',
      base64,
      meta: { width: srcW, height: srcH, sizeBytes },
    };
  }

  if (toolId === 'image-blur') {
    const radius = Math.max(1, Math.min(20, Math.round(Number(opts.radius ?? 6))));
    const c = document.createElement('canvas');
    c.width = srcW;
    c.height = srcH;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0, srcW, srcH);
    const imgData = ctx.getImageData(0, 0, srcW, srcH);
    fastBoxBlurRgba(imgData.data, srcW, srcH, radius);
    ctx.putImageData(imgData, 0, 0);
    const { base64, sizeBytes } = await canvasEncodeAsync(c, 'image/png');
    return {
      filename: `${base}-blurred.png`,
      mimeType: 'image/png',
      base64,
      meta: { width: srcW, height: srcH, radius, sizeBytes },
    };
  }

  if (toolId === 'image-sharpen') {
    const scale = Math.max(1, Math.min(2, Number(opts.scale ?? 1.5)));
    const outW = Math.min(4096, Math.round(srcW * scale));
    const outH = Math.min(4096, Math.round(srcH * scale));
    const c = document.createElement('canvas');
    c.width = outW;
    c.height = outH;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, outW, outH);

    if (outW >= 3 && outH >= 3) {
      const imgData = ctx.getImageData(0, 0, outW, outH);
      const data = imgData.data;
      const copy = new Uint8ClampedArray(data);
      const rowStride = outW * 4;
      const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
      for (let y = 1; y < outH - 1; y++) {
        const rowOff = y * rowStride;
        for (let x = 1; x < outW - 1; x++) {
          const i = rowOff + x * 4;
          const up = i - rowStride;
          const dn = i + rowStride;
          const lf = i - 4;
          const rt = i + 4;
          data[i] = clamp(5 * copy[i] - copy[up] - copy[dn] - copy[lf] - copy[rt]);
          data[i + 1] = clamp(5 * copy[i + 1] - copy[up + 1] - copy[dn + 1] - copy[lf + 1] - copy[rt + 1]);
          data[i + 2] = clamp(5 * copy[i + 2] - copy[up + 2] - copy[dn + 2] - copy[lf + 2] - copy[rt + 2]);
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }

    const { base64, sizeBytes } = await canvasEncodeAsync(c, 'image/png');
    return {
      filename: `${base}-sharpened.png`,
      mimeType: 'image/png',
      base64,
      meta: { width: outW, height: outH, scale, sizeBytes },
    };
  }

  if (toolId === 'remove-bg') {
    const rawTarget = String(opts.targetHex || 'auto').trim();
    const tol = Math.max(5, Math.min(180, Number(opts.tolerance ?? 42)));
    const feather = Math.max(0, Math.min(60, Number(opts.feather ?? 16)));
    const c = document.createElement('canvas');
    c.width = srcW;
    c.height = srcH;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0, srcW, srcH);
    const imgData = ctx.getImageData(0, 0, srcW, srcH);
    const data = imgData.data;

    let target: { r: number; g: number; b: number };
    if (rawTarget && rawTarget.toLowerCase() !== 'auto') {
      target = parseHexRgbFast(rawTarget);
    } else {
      const sampleCoords = [
        [0, 0],
        [Math.max(0, srcW - 1), 0],
        [0, Math.max(0, srcH - 1)],
        [Math.max(0, srcW - 1), Math.max(0, srcH - 1)],
      ];
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let count = 0;
      for (const [sx, sy] of sampleCoords) {
        const idx = (sy * srcW + sx) * 4;
        if (data[idx + 3] < 128) continue;
        sr += data[idx];
        sg += data[idx + 1];
        sb += data[idx + 2];
        count++;
      }
      target =
        count > 0
          ? { r: Math.round(sr / count), g: Math.round(sg / count), b: Math.round(sb / count) }
          : { r: 255, g: 255, b: 255 };
    }

    const maxDist = tol + feather;
    const tolSq = tol * tol;
    const maxDistSq = maxDist * maxDist;
    const tr = target.r;
    const tg = target.g;
    const tb = target.b;
    let removedPixels = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue;
      const dr = data[i] - tr;
      const dg = data[i + 1] - tg;
      const db = data[i + 2] - tb;
      const distSq = dr * dr + dg * dg + db * db;
      if (distSq <= tolSq) {
        data[i + 3] = 0;
        removedPixels++;
      } else if (feather > 0 && distSq < maxDistSq) {
        const alphaScale = (Math.sqrt(distSq) - tol) / feather;
        data[i + 3] = Math.round(data[i + 3] * alphaScale);
      }
    }

    ctx.putImageData(imgData, 0, 0);
    const { base64, sizeBytes } = await canvasEncodeAsync(c, 'image/png');
    const detectedHex =
      '#' + [tr, tg, tb].map((n) => n.toString(16).padStart(2, '0')).join('');
    return {
      filename: `${base}-nobg.png`,
      mimeType: 'image/png',
      base64,
      meta: {
        width: srcW,
        height: srcH,
        detectedHex,
        removedPercent: Math.round((removedPixels / (srcW * srcH)) * 100),
        sizeBytes,
      },
    };
  }

  return null;
}
