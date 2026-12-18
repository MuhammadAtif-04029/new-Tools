export interface RenderedPdfPage {
  pageNumber: number;
  filename: string;
  mimeType: string;
  base64: string;
  width: number;
  height: number;
  sizeBytes: number;
}

export interface PdfToPictureOutput {
  filename: string;
  mimeType: string;
  base64: string;
  previewPngBase64: string;
  pages: RenderedPdfPage[];
  text: string;
  meta: Record<string, string | number | boolean>;
}

function uint8ToBase64Local(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  return uint8ToBase64Local(buf);
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
          return;
        }
        canvas.toBlob(
          (fallbackBlob) => {
            if (fallbackBlob) resolve(fallbackBlob);
            else reject(new Error('Could not encode rendered PDF page.'));
          },
          'image/png'
        );
      },
      mimeType,
      quality
    );
  });
}

export function parseClientPageRanges(raw: string, totalPages: number): number[] {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || cleaned === 'all' || cleaned === '*') {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const picked = new Set<number>();
  for (const part of cleaned.split(',')) {
    const token = part.trim();
    if (!token) continue;
    const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Math.max(1, Math.min(totalPages, Number(rangeMatch[1])));
      const end = Math.max(1, Math.min(totalPages, Number(rangeMatch[2])));
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      for (let p = lo; p <= hi; p += 1) picked.add(p);
    } else if (/^\d+$/.test(token)) {
      const page = Number(token);
      if (page >= 1 && page <= totalPages) picked.add(page);
    }
  }
  const sorted = Array.from(picked).sort((a, b) => a - b);
  return sorted.length > 0 ? sorted : [1];
}

function sanitizeBaseName(name: string): string {
  const stem = name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return stem || 'document';
}

export async function renderPdfToPictures(
  file: File,
  opts: {
    format: 'png' | 'jpg' | 'webp';
    scale: 1 | 2 | 3;
    ranges: string;
    quality?: number;
  }
): Promise<PdfToPictureOutput> {
  const pdfjs = await import('pdfjs-dist');
  const workerMod = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;

  const bytes = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data: bytes });
  const pdfDoc = await loadingTask.promise;
  const totalPages = pdfDoc.numPages;

  if (totalPages < 1) {
    throw new Error('This PDF contains zero readable pages.');
  }

  const pageNumbers = parseClientPageRanges(opts.ranges, totalPages).slice(0, 40);
  const targetMime =
    opts.format === 'jpg'
      ? 'image/jpeg'
      : opts.format === 'webp'
        ? 'image/webp'
        : 'image/png';
  const ext = opts.format === 'jpg' ? 'jpg' : opts.format === 'webp' ? 'webp' : 'png';
  const quality = Math.min(1, Math.max(0.4, (opts.quality ?? 92) / 100));
  const baseName = sanitizeBaseName(file.name);

  const renderedPages: RenderedPdfPage[] = [];

  for (const pageNum of pageNumbers) {
    const page = await pdfDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale: opts.scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable for PDF rendering.');
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    const blob = await canvasToBlob(canvas, targetMime, quality);
    const base64 = await blobToBase64(blob);
    renderedPages.push({
      pageNumber: pageNum,
      filename: `${baseName}-page-${String(pageNum).padStart(2, '0')}.${ext}`,
      mimeType: targetMime,
      base64,
      width: canvas.width,
      height: canvas.height,
      sizeBytes: blob.size,
    });
    page.cleanup();
  }

  const releasableDoc = pdfDoc as unknown as {
    destroy?: () => Promise<void>;
    cleanup?: () => Promise<void> | void;
  };
  await (releasableDoc.destroy ? releasableDoc.destroy() : releasableDoc.cleanup?.());

  const first = renderedPages[0];
  if (renderedPages.length === 1) {
    return {
      filename: first.filename,
      mimeType: first.mimeType,
      base64: first.base64,
      previewPngBase64: first.base64,
      pages: renderedPages,
      text: `Rendered page ${first.pageNumber} of ${totalPages} at ${opts.scale}× (${first.width} × ${first.height} px, ${ext.toUpperCase()}).`,
      meta: {
        pageCount: 1,
        totalPdfPages: totalPages,
        sizeBytes: first.sizeBytes,
        clientProcessed: true,
      },
    };
  }

  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  for (const p of renderedPages) {
    const rawBin = atob(p.base64);
    const arr = new Uint8Array(rawBin.length);
    for (let i = 0; i < rawBin.length; i += 1) arr[i] = rawBin.charCodeAt(i);
    zip.file(p.filename, arr);
  }
  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  const zipBase64 = uint8ToBase64Local(zipBytes);
  const zipName = `${baseName}-pictures.zip`;

  return {
    filename: zipName,
    mimeType: 'application/zip',
    base64: zipBase64,
    previewPngBase64: first.base64,
    pages: renderedPages,
    text: `Converted ${renderedPages.length} of ${totalPages} PDF pages into ${ext.toUpperCase()} pictures (${opts.scale}× DPI) packed inside ${zipName}.`,
    meta: {
      pageCount: renderedPages.length,
      totalPdfPages: totalPages,
      sizeBytes: zipBytes.byteLength,
      clientProcessed: true,
    },
  };
}
