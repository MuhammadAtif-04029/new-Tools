import { base64ToUint8, uint8ToBase64 } from './browserUtils';
import { runFastBrowserImageTool } from './clientImageTools';

export interface ClientFallbackResult {
  filename?: string;
  mimeType?: string;
  base64?: string;
  previewPngBase64?: string;
  text?: string;
  pngBase64?: string;
  svgText?: string;
  htmlPreview?: string;
  entries?: Array<{ name: string; dir: boolean }>;
  swatches?: string[];
  meta?: Record<string, string | number | boolean>;
}

function strToBase64(text: string): string {
  return uint8ToBase64(new TextEncoder().encode(text));
}

function sanitizeBaseName(name: string, fallback = 'output'): string {
  const stem = (name || '')
    .split(/[\\/]/)
    .pop()!
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return stem || fallback;
}

function toWinAnsiSafeText(input: string): string {
  const replaced = input
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u2194/g, '<->')
    .replace(/[\u2713\u2714]/g, '[x]')
    .replace(/\u2022/g, '*')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u00D7/g, 'x')
    .replace(/\u00F7/g, '/')
    .replace(/\u2248/g, '~=')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=');
  let out = '';
  for (let i = 0; i < replaced.length; i++) {
    const code = replaced.charCodeAt(i);
    if (
      code === 0x09 ||
      code === 0x0a ||
      code === 0x0d ||
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa0 && code <= 0xff)
    ) {
      out += replaced[i];
    } else {
      out += ' ';
    }
  }
  return out;
}

function parseHexRgb(hex: string): { r: number; g: number; b: number } {
  let clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    clean = clean
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return { r: 208, g: 28, b: 53 };
  }
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function parsePageRanges(rangeStr: string, totalPages: number): number[] {
  const trimmed = rangeStr.trim().toLowerCase();
  if (!trimmed || trimmed === 'all') {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  const indices: number[] = [];
  for (const rawPart of trimmed.split(',')) {
    const part = rawPart.trim();
    if (!part) continue;
    const rangeMatch = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (start < 1 || end < 1 || start > totalPages || end > totalPages || start > end) {
        throw new Error(`Page range "${part}" is out of bounds (document has ${totalPages} pages).`);
      }
      for (let p = start; p <= end; p++) indices.push(p - 1);
      continue;
    }
    if (/^\d+$/.test(part)) {
      const page = Number(part);
      if (page < 1 || page > totalPages) {
        throw new Error(`Page ${page} is out of bounds (document has ${totalPages} pages).`);
      }
      indices.push(page - 1);
      continue;
    }
    throw new Error(`Invalid page range syntax: "${part}". Use e.g. "1-3, 5".`);
  }
  if (indices.length === 0) throw new Error('No valid pages specified.');
  return indices;
}

function wrapLines(text: string, maxChars: number): string[] {
  const limit = Math.max(8, Math.floor(maxChars));
  const lines: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const trimmed = rawLine.trimEnd();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of trimmed.split(/\s+/)) {
      if (word.length > limit) {
        if (current) {
          lines.push(current);
          current = '';
        }
        for (let i = 0; i < word.length; i += limit) {
          const slice = word.slice(i, i + limit);
          if (slice.length === limit) lines.push(slice);
          else current = slice;
        }
        continue;
      }
      if (!current) current = word;
      else if (current.length + 1 + word.length <= limit) current += ' ' + word;
      else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

async function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not read uploaded image.'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function canvasEncode(
  canvas: HTMLCanvasElement,
  mimeType: 'image/png' | 'image/jpeg',
  quality = 0.92
): Promise<{ base64: string; bytes: Uint8Array }> {
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), mimeType, mimeType === 'image/jpeg' ? quality : undefined);
  });
  if (blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return { base64: uint8ToBase64(bytes), bytes };
  }
  const dataUrl =
    mimeType === 'image/jpeg' ? canvas.toDataURL(mimeType, quality) : canvas.toDataURL(mimeType);
  const base64 = dataUrl.split(',')[1] || '';
  return { base64, bytes: base64ToUint8(base64) };
}

export async function generateClientSample(
  kind: 'pdf' | 'pdf-b' | 'image' | 'jpg' | 'svg' | 'csv' | 'txt'
): Promise<ClientFallbackResult> {
  if (kind === 'pdf' || kind === 'pdf-b') {
    const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
    const doc = await PDFDocument.create();
    const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
    const fontReg = await doc.embedFont(StandardFonts.Helvetica);
    const pages =
      kind === 'pdf'
        ? ['01 - Telemetry Overview', '02 - Aero Spec Sheet', '03 - Pit Strategy Notes']
        : ['04 - Lap Sector Splits', '05 - Fuel Load Curve'];
    pages.forEach((heading, idx) => {
      const page = doc.addPage([595, 842]);
      page.drawRectangle({ x: 48, y: 740, width: 499, height: 48, color: rgb(0.81, 0.11, 0.21) });
      page.drawText(heading, { x: 64, y: 757, size: 18, font: fontBold, color: rgb(1, 0.96, 0.95) });
      page.drawText(`Pico Tools Sample Document - Page ${idx + 1}`, {
        x: 48,
        y: 700,
        size: 12,
        font: fontReg,
        color: rgb(0.15, 0.12, 0.12),
      });
      page.drawText(
        'Sample document generated locally so you can test PDF and document tools cleanly.',
        { x: 48, y: 668, size: 11, font: fontReg, maxWidth: 490, lineHeight: 16, color: rgb(0.3, 0.27, 0.27) }
      );
    });
    const bytes = await doc.save();
    return {
      filename: kind === 'pdf' ? 'sample-telemetry.pdf' : 'sample-splits.pdf',
      mimeType: 'application/pdf',
      base64: uint8ToBase64(bytes),
    };
  }

  if (kind === 'image' || kind === 'jpg') {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 320;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#F5F3F2';
    ctx.fillRect(0, 0, 480, 320);
    ctx.fillStyle = '#D01C35';
    ctx.beginPath();
    ctx.ellipse(240, 160, 130, 90, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#151112';
    ctx.fillRect(165, 135, 150, 50);
    const isJpg = kind === 'jpg';
    const mime = isJpg ? 'image/jpeg' : 'image/png';
    const { base64 } = await canvasEncode(canvas, mime, 0.9);
    return {
      filename: isJpg ? 'sample-photo.jpg' : 'sample-studio-badge.png',
      mimeType: mime,
      base64,
    };
  }

  if (kind === 'svg') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320" viewBox="0 0 480 320"><rect width="480" height="320" rx="28" fill="#151112"/><circle cx="240" cy="160" r="96" fill="#D01C35"/><rect x="190" y="138" width="100" height="44" rx="10" fill="#F5F3F2"/></svg>`;
    return {
      filename: 'sample-mark.svg',
      mimeType: 'image/svg+xml',
      base64: strToBase64(svg),
      text: svg,
    };
  }

  if (kind === 'csv') {
    const csv = [
      'tool,category,format,latency_ms',
      'Merge PDF,PDF Tools,PDF,18',
      'Split PDF,PDF Tools,PDF/ZIP,22',
      'PNG to JPG,Image Tools,JPG/PNG,24',
      'QR Studio,Utilities,PNG/SVG,12',
    ].join('\n');
    return { filename: 'sample-tools.csv', mimeType: 'text/csv', text: csv };
  }

  return {
    filename: 'sample-notes.txt',
    mimeType: 'text/plain',
    text: 'Pico Tools Release Notes\n\nZero watermarks, zero sign-up walls, instant exports.',
  };
}

export async function runClientFallbackTool(
  toolId: string,
  payload: {
    files?: File[];
    body?: Record<string, unknown>;
  }
): Promise<ClientFallbackResult | null> {
  const files = payload.files || [];
  const body = payload.body || {};

  if (toolId === 'qr-generator') {
    const QRCode = (await import('qrcode')).default;
    const text = String(body.payload || '').trim();
    if (!text) throw new Error('QR payload is required.');
    const fg = String(body.fgColor || '#151112');
    const bg = String(body.bgColor || '#FFFFFF');
    const ecc = (['L', 'M', 'Q', 'H'].includes(String(body.errorCorrection))
      ? String(body.errorCorrection)
      : 'M') as 'L' | 'M' | 'Q' | 'H';
    const format = String(body.format) === 'svg' ? 'svg' : 'png';
    const opts = { errorCorrectionLevel: ecc, width: 512, margin: 2, color: { dark: fg, light: bg } };
    const dataUrl = await QRCode.toDataURL(text, opts);
    const svgText = await QRCode.toString(text, { ...opts, type: 'svg' });
    const pngBase64 = dataUrl.replace(/^data:image\/png;base64,/, '');
    return {
      filename: format === 'svg' ? 'picotools-qr.svg' : 'picotools-qr.png',
      mimeType: format === 'svg' ? 'image/svg+xml' : 'image/png',
      base64: format === 'svg' ? strToBase64(svgText) : pngBase64,
      pngBase64,
      svgText,
      meta: { width: 512, errorCorrectionLevel: ecc, format },
    };
  }

  if (toolId === 'markdown-pdf') {
    const markdown = String(body.markdown || '');
    if (!markdown.trim()) throw new Error('Enter Markdown content to export.');
    const title = String(body.title || 'Pico Tools Document').trim() || 'Pico Tools Document';
    const exportFormat = String(body.exportFormat) === 'html' ? 'html' : 'pdf';
    const { marked } = await import('marked');
    const rawHtml = await marked.parse(markdown);
    const safeHtml = rawHtml
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

    if (exportFormat === 'html') {
      const fullHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title.replace(/[<>&"']/g, '')}</title></head><body>${safeHtml}</body></html>`;
      return {
        filename: `${sanitizeBaseName(title, 'document')}.html`,
        mimeType: 'text/html',
        base64: strToBase64(fullHtml),
        htmlPreview: safeHtml,
        meta: { exportFormat: 'html', sizeBytes: fullHtml.length },
      };
    }

    const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
    const doc = await PDFDocument.create();
    const fontReg = await doc.embedFont(StandardFonts.Helvetica);
    const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
    let page = doc.addPage([595.28, 841.89]);
    let y = 784;
    page.drawText(toWinAnsiSafeText(title), { x: 52, y, size: 22, font: fontBold, color: rgb(0.08, 0.06, 0.07) });
    y -= 32;
    for (const rawLine of markdown.split(/\r?\n/)) {
      const isHeading = rawLine.startsWith('#');
      const clean = toWinAnsiSafeText(rawLine.replace(/^#{1,6}\s+/, '').replace(/[*_`]/g, ''));
      const size = rawLine.startsWith('# ') ? 17 : isHeading ? 14 : 11;
      const wrapped = wrapLines(clean, 80);
      if (wrapped.length === 0) {
        y -= 10;
        continue;
      }
      for (const wLine of wrapped) {
        if (y < 56) {
          page = doc.addPage([595.28, 841.89]);
          y = 784;
        }
        if (wLine) page.drawText(wLine, { x: 52, y, size, font: isHeading ? fontBold : fontReg });
        y -= size + 6;
      }
    }
    const bytes = await doc.save();
    return {
      filename: `${sanitizeBaseName(title, 'document')}.pdf`,
      mimeType: 'application/pdf',
      base64: uint8ToBase64(bytes),
      htmlPreview: safeHtml,
      meta: { exportFormat: 'pdf', pageCount: doc.getPageCount(), sizeBytes: bytes.length },
    };
  }

  if (toolId === 'text-to-pdf') {
    const rawText = files[0] ? await files[0].text() : String(body.text || '');
    if (!rawText.trim()) throw new Error('Enter text or upload a .txt file to convert.');
    const title = String(body.title || 'Notes Document').trim();
    const pageSize = String(body.pageSize) === 'Letter' ? 'Letter' : 'A4';
    const dims: [number, number] = pageSize === 'Letter' ? [612, 792] : [595.28, 841.89];
    const { PDFDocument, StandardFonts } = await import('pdf-lib');
    const doc = await PDFDocument.create();
    const fontReg = await doc.embedFont(StandardFonts.Helvetica);
    const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
    let page = doc.addPage(dims);
    let y = dims[1] - 58;
    if (title) {
      page.drawText(toWinAnsiSafeText(title), { x: 52, y, size: 18, font: fontBold });
      y -= 28;
    }
    for (const line of wrapLines(toWinAnsiSafeText(rawText), 82)) {
      if (y < 54) {
        page = doc.addPage(dims);
        y = dims[1] - 58;
      }
      if (line) page.drawText(line, { x: 52, y, size: 11, font: fontReg });
      y -= 16;
    }
    const bytes = await doc.save();
    return {
      filename: `${sanitizeBaseName(title || 'notes', 'notes')}.pdf`,
      mimeType: 'application/pdf',
      base64: uint8ToBase64(bytes),
      meta: { pageCount: doc.getPageCount(), pageSize, sizeBytes: bytes.length },
    };
  }

  if (toolId === 'merge-pdf') {
    if (files.length < 2) throw new Error('Please upload at least 2 PDF files to merge.');
    const { PDFDocument } = await import('pdf-lib');
    const docs = await Promise.all(
      files.map(async (f) => PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true }))
    );
    const merged = await PDFDocument.create();
    for (const src of docs) {
      const copied = await merged.copyPages(src, src.getPageIndices());
      copied.forEach((p) => merged.addPage(p));
    }
    const bytes = await merged.save();
    return {
      filename: 'merged-document.pdf',
      mimeType: 'application/pdf',
      base64: uint8ToBase64(bytes),
      meta: { fileCount: files.length, pageCount: merged.getPageCount(), sizeBytes: bytes.length },
    };
  }

  if (toolId === 'split-pdf') {
    if (!files[0]) throw new Error('Please upload a PDF file.');
    const { PDFDocument } = await import('pdf-lib');
    const src = await PDFDocument.load(await files[0].arrayBuffer(), { ignoreEncryption: true });
    const totalPages = src.getPageCount();
    const indices = parsePageRanges(String(body.ranges || 'all'), totalPages);
    const base = sanitizeBaseName(files[0].name, 'document');
    if (String(body.mode) === 'burst') {
      const JSZip = (await import('jszip')).default;
      const zip = new JSZip();
      const pageBuffers = await Promise.all(
        indices.map(async (pageIdx) => {
          const single = await PDFDocument.create();
          const [copied] = await single.copyPages(src, [pageIdx]);
          single.addPage(copied);
          return {
            name: `${base}-page-${String(pageIdx + 1).padStart(2, '0')}.pdf`,
            bytes: await single.save(),
          };
        })
      );
      for (const item of pageBuffers) zip.file(item.name, item.bytes);
      const zipBytes = await zip.generateAsync({
        type: 'uint8array',
        compression: 'DEFLATE',
        compressionOptions: { level: 3 },
      });
      return {
        filename: `${base}-pages.zip`,
        mimeType: 'application/zip',
        base64: uint8ToBase64(zipBytes),
        meta: { extractedPages: indices.length, totalPages, sizeBytes: zipBytes.length },
      };
    }
    const outDoc = await PDFDocument.create();
    const copied = await outDoc.copyPages(src, indices);
    copied.forEach((p) => outDoc.addPage(p));
    const bytes = await outDoc.save();
    return {
      filename: `${base}-extracted.pdf`,
      mimeType: 'application/pdf',
      base64: uint8ToBase64(bytes),
      meta: { extractedPages: indices.length, totalPages, sizeBytes: bytes.length },
    };
  }

  if (toolId === 'pdf-watermark') {
    if (!files[0]) throw new Error('Please upload a PDF file.');
    const { PDFDocument, StandardFonts, degrees, rgb } = await import('pdf-lib');
    const doc = await PDFDocument.load(await files[0].arrayBuffer(), { ignoreEncryption: true });
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const stamp = toWinAnsiSafeText(String(body.text || 'CONFIDENTIAL')).trim() || 'CONFIDENTIAL';
    const opacity = Math.min(0.9, Math.max(0.08, Number(body.opacity ?? 0.25)));
    const fontSize = Math.min(96, Math.max(16, Number(body.fontSize ?? 48)));
    const rotateDeg = Number(body.rotateDeg ?? 0);
    const { r, g, b } = parseHexRgb(String(body.colorHex || '#D01C35'));
    for (const page of doc.getPages()) {
      if (rotateDeg !== 0) {
        page.setRotation(degrees((page.getRotation().angle + rotateDeg) % 360));
      }
      const { width, height } = page.getSize();
      const tw = font.widthOfTextAtSize(stamp, fontSize);
      page.drawText(stamp, {
        x: Math.max(20, (width - tw * 0.7) / 2),
        y: height * 0.42,
        size: fontSize,
        font,
        color: rgb(r / 255, g / 255, b / 255),
        opacity,
        rotate: degrees(35),
      });
    }
    const bytes = await doc.save();
    return {
      filename: `${sanitizeBaseName(files[0].name, 'document')}-watermarked.pdf`,
      mimeType: 'application/pdf',
      base64: uint8ToBase64(bytes),
      meta: { pageCount: doc.getPageCount(), sizeBytes: bytes.length },
    };
  }

  if (toolId === 'pdf-page-numbers') {
    if (!files[0]) throw new Error('Please upload a PDF file.');
    const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
    const doc = await PDFDocument.load(await files[0].arrayBuffer(), { ignoreEncryption: true });
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const pages = doc.getPages();
    const startAt = Math.max(1, Math.round(Number(body.startAt ?? 1)));
    const total = pages.length + (startAt - 1);
    const position = String(body.position || 'bottom-center');
    const fmt = String(body.format || 'page-of-total');
    pages.forEach((page, idx) => {
      const num = idx + startAt;
      const label =
        fmt === 'numeric'
          ? `${num}`
          : fmt === 'padded'
            ? String(num).padStart(2, '0')
            : `Page ${num} of ${total}`;
      const { width, height } = page.getSize();
      const tw = font.widthOfTextAtSize(label, 11);
      let x = (width - tw) / 2;
      let y = 26;
      if (position === 'bottom-right') x = width - tw - 36;
      else if (position === 'top-right') {
        x = width - tw - 36;
        y = height - 32;
      }
      page.drawText(label, { x: Math.max(18, x), y, size: 11, font, color: rgb(0.22, 0.2, 0.2) });
    });
    const bytes = await doc.save();
    return {
      filename: `${sanitizeBaseName(files[0].name, 'document')}-numbered.pdf`,
      mimeType: 'application/pdf',
      base64: uint8ToBase64(bytes),
      meta: { pageCount: pages.length, position, sizeBytes: bytes.length },
    };
  }

  if (toolId === 'pdf-metadata') {
    if (!files[0]) throw new Error('Please upload a PDF file.');
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.load(await files[0].arrayBuffer(), { ignoreEncryption: true });
    const mode = String(body.mode || 'scrub');
    const base = sanitizeBaseName(files[0].name, 'document');
    if (mode === 'inspect') {
      const meta = {
        title: doc.getTitle() || '(none)',
        author: doc.getAuthor() || '(none)',
        subject: doc.getSubject() || '(none)',
        creator: doc.getCreator() || '(none)',
        pageCount: doc.getPageCount(),
      };
      return {
        filename: `${base}-metadata.txt`,
        mimeType: 'text/plain',
        text: Object.entries(meta)
          .map(([k, v]) => `${k}: ${v}`)
          .join('\n'),
        meta,
      };
    }
    if (mode === 'scrub') {
      doc.setTitle('');
      doc.setAuthor('');
      doc.setSubject('');
      doc.setKeywords([]);
      doc.setProducer('Pico Tools Clean');
      doc.setCreator('');
    } else {
      doc.setTitle(String(body.title || ''));
      doc.setAuthor(String(body.author || ''));
      doc.setSubject(String(body.subject || ''));
    }
    const bytes = await doc.save();
    return {
      filename: `${base}-${mode === 'scrub' ? 'scrubbed' : 'tagged'}.pdf`,
      mimeType: 'application/pdf',
      base64: uint8ToBase64(bytes),
      meta: { mode, pageCount: doc.getPageCount(), sizeBytes: bytes.length },
    };
  }

  if (toolId === 'zip-studio') {
    if (files.length === 0) throw new Error('Please upload at least one file.');
    const JSZip = (await import('jszip')).default;
    const mode = String(body.mode || 'pack');
    if (mode === 'inspect') {
      const zip = await JSZip.loadAsync(await files[0].arrayBuffer());
      const extractName = String(body.extractName || '');
      if (extractName) {
        const entry = zip.file(extractName);
        if (!entry) throw new Error('Requested archive entry was not found.');
        const bytes = await entry.async('uint8array');
        return {
          filename: sanitizeBaseName(extractName, 'extracted') + (extractName.match(/\.[^.]+$/)?.[0] || ''),
          mimeType: 'application/octet-stream',
          base64: uint8ToBase64(bytes),
          meta: { extracted: extractName, sizeBytes: bytes.length },
        };
      }
      const entries: Array<{ name: string; dir: boolean }> = [];
      zip.forEach((rel, entry) => {
        if (!rel.includes('..')) entries.push({ name: rel, dir: entry.dir });
      });
      return { meta: { entryCount: entries.length }, entries };
    }
    const zip = new JSZip();
    const entries: string[] = [];
    for (const f of files) {
      zip.file(f.name, await f.arrayBuffer());
      entries.push(f.name);
    }
    const zipBytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    return {
      filename: 'picotools-bundle.zip',
      mimeType: 'application/zip',
      base64: uint8ToBase64(zipBytes),
      entries: entries.map((name) => ({ name, dir: false })),
      meta: { entryCount: entries.length, sizeBytes: zipBytes.length },
    };
  }

  if (toolId === 'image-to-pdf') {
    if (files.length === 0) throw new Error('Please upload at least one image.');
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.create();
    const pageSize = String(body.pageSize || 'A4');
    const margin = Math.min(72, Math.max(0, Number(body.margin ?? 24)));
    for (const f of files) {
      const raw = new Uint8Array(await f.arrayBuffer());
      const isPng = raw.length >= 4 && raw[0] === 0x89 && raw[1] === 0x50 && raw[2] === 0x4e && raw[3] === 0x47;
      const isJpg = raw.length >= 3 && raw[0] === 0xff && raw[1] === 0xd8 && raw[2] === 0xff;
      let embedded;
      if (isPng) {
        embedded = await doc.embedPng(raw);
      } else if (isJpg) {
        embedded = await doc.embedJpg(raw);
      } else {
        const img = await loadImage(f);
        const c = document.createElement('canvas');
        c.width = img.naturalWidth || img.width;
        c.height = img.naturalHeight || img.height;
        c.getContext('2d')!.drawImage(img, 0, 0);
        const { bytes } = await canvasEncode(c, 'image/png');
        embedded = await doc.embedPng(bytes);
      }
      let pw = embedded.width + margin * 2;
      let ph = embedded.height + margin * 2;
      if (pageSize === 'A4') [pw, ph] = [595.28, 841.89];
      else if (pageSize === 'Letter') [pw, ph] = [612, 792];
      const page = doc.addPage([pw, ph]);
      const scale = Math.min(Math.max(10, pw - margin * 2) / embedded.width, Math.max(10, ph - margin * 2) / embedded.height);
      const dw = embedded.width * scale;
      const dh = embedded.height * scale;
      page.drawImage(embedded, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
    }
    const out = await doc.save();
    return {
      filename: 'images-bundle.pdf',
      mimeType: 'application/pdf',
      base64: uint8ToBase64(out),
      meta: { pageCount: doc.getPageCount(), sizeBytes: out.length, pageSize },
    };
  }

  if (toolId === 'data-converter') {
    const rawText = files[0] ? await files[0].text() : String(body.input || '');
    const raw = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
    if (!raw.trim()) throw new Error('Paste CSV/JSON data or upload a file to convert.');
    const mode = String(body.mode || 'csv-to-json');
    const delimiter = String(body.delimiter || ',');
    if (mode === 'csv-to-json') {
      const rows: string[][] = [];
      let currentRow: string[] = [];
      let currentField = '';
      let inQuotes = false;
      const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      for (let i = 0; i < normalized.length; i++) {
        const ch = normalized[i];
        if (inQuotes) {
          if (ch === '"') {
            if (normalized[i + 1] === '"') {
              currentField += '"';
              i++;
            } else {
              inQuotes = false;
            }
          } else currentField += ch;
        } else if (ch === '"') {
          inQuotes = true;
        } else if (ch === delimiter) {
          currentRow.push(currentField);
          currentField = '';
        } else if (ch === '\n') {
          currentRow.push(currentField);
          if (currentRow.some((cell) => cell.length > 0) || currentRow.length > 1) rows.push(currentRow);
          currentRow = [];
          currentField = '';
        } else {
          currentField += ch;
        }
      }
      currentRow.push(currentField);
      if (currentRow.some((cell) => cell.length > 0) || currentRow.length > 1) rows.push(currentRow);
      if (rows.length < 2) throw new Error('CSV must include a header row and at least one data row.');
      const headers = rows[0].map((h, i) => h.trim() || `column_${i + 1}`);
      const records = rows.slice(1).map((row) => {
        const rec: Record<string, string> = {};
        headers.forEach((h, i) => {
          rec[h] = row[i] ?? '';
        });
        return rec;
      });
      return {
        filename: 'converted.json',
        mimeType: 'application/json',
        text: JSON.stringify(records, null, 2),
        meta: { rowCount: records.length, mode },
      };
    }
    const parsed = JSON.parse(raw);
    const arr: Record<string, unknown>[] = Array.isArray(parsed) ? parsed : [parsed];
    if (arr.length === 0) throw new Error('JSON array is empty.');
    const headers = Array.from(new Set(arr.flatMap((o) => (o && typeof o === 'object' ? Object.keys(o) : []))));
    if (headers.length === 0) throw new Error('JSON must contain objects with key-value pairs.');
    if (mode === 'json-to-md') {
      const esc = (v: unknown) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
      const head = `| ${headers.map(esc).join(' | ')} |`;
      const sep = `| ${headers.map(() => '---').join(' | ')} |`;
      const rows = arr.map((r) => `| ${headers.map((h) => esc(r[h])).join(' | ')} |`);
      return { filename: 'table.md', mimeType: 'text/markdown', text: [head, sep, ...rows].join('\n'), meta: { mode } };
    }
    const escCsv = (v: unknown) => {
      const s = v === null || v === undefined ? '' : String(v);
      return s.includes('"') || s.includes('\n') || s.includes(delimiter) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csvLines = [
      headers.map(escCsv).join(delimiter),
      ...arr.map((r) => headers.map((h) => escCsv(r[h])).join(delimiter)),
    ];
    return { filename: 'converted.csv', mimeType: 'text/csv', text: csvLines.join('\n'), meta: { lines: csvLines.length - 1, mode } };
  }

  // Canvas engine fallback for all non-AI server raster image tools
  const rasterTools = new Set([
    'image-compress',
    'remove-bg',
    'image-editor',
    'image-convert',
    'image-crop',
    'color-palette',
    'image-resize',
    'image-grayscale',
    'image-blur',
    'image-pixelate',
    'image-sharpen',
    'image-invert',
    'image-metadata',
    'png-to-jpg',
    'png-to-jpeg',
    'jpg-to-png',
    'jpeg-to-png',
    'gif-converter',
    'image-rotate',
  ]);
  if (!rasterTools.has(toolId)) return null;
  if (!files[0]) throw new Error('Please upload an image or click "Load sample".');
  return await runFastBrowserImageTool(toolId, files[0], body);
}
