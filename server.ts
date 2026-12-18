import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { TOOLS } from './src/data/tools.js';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import JSZip from 'jszip';
import QRCode from 'qrcode';
import { Jimp } from 'jimp';
import { marked } from 'marked';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  boxBlurBitmapRgba,
  compositeOverRgbRgba,
  csvToJson,
  gradeBitmapRgba,
  grayscaleBitmapRgba,
  invertBitmapRgba,
  jsonToCsv,
  jsonToMarkdownTable,
  parseHexRgb,
  parsePageRanges,
  pixelateBitmapRgba,
  removeBackgroundFromBitmap,
  sanitizeFilename,
  sharpenBitmapRgba,
  toWinAnsiSafeText,
  wrapLines,
} from './server/toolHelpers.js';
import {
  ClientValidationError,
  LoginAttemptGuard,
  SlidingWindowRateLimiter,
  assertEmail,
  assertEnum,
  assertHexColor,
  assertNumberInRange,
  assertPlainString,
  assertSafeArchiveEntryPath,
  csrfOriginMiddleware,
  detectImageSignature,
  getClientIp,
  recordSecurityEvent,
  sanitizeExportHtml,
  securityHeadersMiddleware,
  sendSafeError,
  sensitiveFilesGuardMiddleware,
  verifyUploadedFileSignature,
} from './server/security.js';
import {
  ServerAuthStore,
  clearSessionCookie,
  setSessionCookie,
} from './server/authStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024,
    files: 30,
    fields: 30,
    fieldSize: 256 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    const cleanName = path.basename(file.originalname || '');
    if (!cleanName || cleanName.length > 180) {
      cb(new ClientValidationError('Invalid filename.'));
      return;
    }
    if (/\.(exe|dll|bat|cmd|sh|ps1|msi|vbs|js|php|py)$/i.test(cleanName)) {
      cb(new ClientValidationError('Executable and script files are not allowed.'));
      return;
    }
    cb(null, true);
  },
});

let cachedAiClient: { apiKey: string; client: GoogleGenAI } | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new ClientValidationError(
      'AI generation is currently unavailable. Please try a non-AI tool or contact the administrator.',
      503
    );
  }
  if (!cachedAiClient || cachedAiClient.apiKey !== apiKey) {
    cachedAiClient = {
      apiKey,
      client: new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      }),
    };
  }
  return cachedAiClient.client;
}

async function runGeminiText(
  ai: GoogleGenAI,
  contents:
    | string
    | { parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> },
  systemInstruction?: string
): Promise<string> {
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          ...(systemInstruction ? { systemInstruction } : {}),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const text = (response.text || '').trim();
      if (text) return text;
      lastErr = new Error('Empty AI generation');
    } catch (err) {
      lastErr = err;
    }
    if (attempt === 0) {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('AI generation failed');
}

const TOTAL_TOOLS_COUNT = 51;

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Reconstruct /api/* paths when Vercel rewrites /api/(.*) -> /api/index?__vercel_path=$1
  app.use((req, _res, next) => {
    const rawPath = req.query?.__vercel_path;
    const forwarded = Array.isArray(rawPath) ? rawPath[0] : rawPath;
    if (typeof forwarded === 'string' && forwarded.length > 0) {
      const clean = forwarded.replace(/^\/+/, '');
      const urlObj = new URL(req.url || '/', 'http://localhost');
      urlObj.searchParams.delete('__vercel_path');
      const qs = urlObj.searchParams.toString();
      req.url = `/api/${clean}${qs ? `?${qs}` : ''}`;
    }
    next();
  });

  const authStore = new ServerAuthStore();
  const loginGuard = new LoginAttemptGuard(5, 15 * 60 * 1000, 15 * 60 * 1000);

  const apiLimiter = new SlidingWindowRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 120,
    message: 'Too many requests. Please slow down and try again shortly.',
  });
  const authLimiter = new SlidingWindowRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 25,
    message: 'Too many authentication attempts. Please wait a few minutes and try again.',
  });
  const aiLimiter = new SlidingWindowRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 15,
    message: 'AI rate limit reached. Please wait a minute before trying again.',
  });
  const contactLimiter = new SlidingWindowRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 8,
    message: 'Too many messages sent recently. Please try again later.',
  });

  app.use(securityHeadersMiddleware());
  app.use(sensitiveFilesGuardMiddleware());
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(csrfOriginMiddleware());
  app.use('/api/', apiLimiter.middleware());

  app.get(['/sitemap.xml', '/sitemap.xml/'], (_req, res) => {
    const xmlCandidates = [
      path.resolve(__dirname, 'public/sitemap.xml'),
      path.resolve(__dirname, 'dist/sitemap.xml'),
    ];
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    for (const candidate of xmlCandidates) {
      if (fs.existsSync(candidate)) {
        res.send(fs.readFileSync(candidate, 'utf8'));
        return;
      }
    }
    const lastmod = new Date().toISOString().slice(0, 10);
    const entries = [
      `  <url>\n    <loc>https://www.picotools.tech/</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n  </url>`,
      `  <url>\n    <loc>https://www.picotools.tech/about</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>`,
      `  <url>\n    <loc>https://www.picotools.tech/privacy-policy</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.6</priority>\n  </url>`,
      ...TOOLS.map(
        (tool) =>
          `  <url>\n    <loc>https://www.picotools.tech${tool.route}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.8</priority>\n  </url>`
      ),
    ].join('\n');
    res.send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`
    );
  });

  app.get(['/robots.txt', '/robots.txt/'], (_req, res) => {
    const txtCandidates = [
      path.resolve(__dirname, 'public/robots.txt'),
      path.resolve(__dirname, 'dist/robots.txt'),
    ];
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    for (const candidate of txtCandidates) {
      if (fs.existsSync(candidate)) {
        res.send(fs.readFileSync(candidate, 'utf8'));
        return;
      }
    }
    res.send('User-agent: *\nAllow: /\n\nSitemap: https://www.picotools.tech/sitemap.xml\n');
  });

  app.get(['/llms.txt', '/llms.txt/'], (_req, res) => {
    const llmsCandidates = [
      path.resolve(__dirname, 'public/llms.txt'),
      path.resolve(__dirname, 'dist/llms.txt'),
    ];
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Access-Control-Allow-Origin', '*');
    for (const candidate of llmsCandidates) {
      if (fs.existsSync(candidate)) {
        res.send(fs.readFileSync(candidate, 'utf8'));
        return;
      }
    }
    res.send(
      '# Pico Tools\n\n> Free PDF, image, AI writing, developer, and security tools at https://www.picotools.tech/.\n'
    );
  });

  app.get('/.well-known/ard.json', (_req, res) => {
    const ardCandidates = [
      path.resolve(__dirname, 'public/.well-known/ard.json'),
      path.resolve(__dirname, 'dist/.well-known/ard.json'),
    ];
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Access-Control-Allow-Origin', '*');
    for (const candidate of ardCandidates) {
      if (fs.existsSync(candidate)) {
        res.send(fs.readFileSync(candidate, 'utf8'));
        return;
      }
    }
    res.json({
      entries: [
        {
          identifier: 'urn:air:picotools.tech:docs:llms-txt',
          displayName: 'Pico Tools LLMs Guide',
          type: 'text/markdown',
          url: 'https://www.picotools.tech/llms.txt',
          representativeQueries: [
            'What tools are available on Pico Tools?',
            'List free PDF, image, AI, and developer tools on picotools.tech',
          ],
        },
      ],
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'picotools-api', tools: TOTAL_TOOLS_COUNT });
  });

  // ====================================================================
  // Server-Side Auth Routes (scrypt password hashing + login rate limits + generic errors)
  // ====================================================================
  app.get('/api/auth/session', (req, res) => {
    const found = authStore.getSessionUser(req);
    if (!found) {
      res.json({ authenticated: false, user: null });
      return;
    }
    res.json({ authenticated: true, user: found.user });
  });

  app.post('/api/auth/register', authLimiter.middleware(), (req, res) => {
    try {
      const { user, token } = authStore.register({
        name: req.body?.name,
        email: req.body?.email,
        password: req.body?.password,
      });
      setSessionCookie(req, res, token);
      res.status(201).json({ ok: true, user });
    } catch (err) {
      recordSecurityEvent({
        type: 'auth_failure',
        ip: getClientIp(req),
        path: req.path,
        detail: 'Registration validation failure',
      });
      sendSafeError(
        res,
        err,
        'Unable to create account. Please verify your details and try again.',
        400,
        req
      );
    }
  });

  app.post('/api/auth/login', authLimiter.middleware(), (req, res) => {
    const ip = getClientIp(req);
    try {
      const email = assertEmail(req.body?.email);
      const lockState = loginGuard.isLocked(ip, email);
      if (lockState.locked) {
        res.setHeader('Retry-After', String(lockState.retryAfterSec));
        recordSecurityEvent({
          type: 'login_lockout',
          ip,
          path: req.path,
          detail: 'Blocked login attempt during active lockout window',
        });
        res.status(429).json({
          error: 'Too many failed sign-in attempts. Please wait before trying again.',
        });
        return;
      }

      const result = authStore.authenticate({
        email,
        password: req.body?.password,
      });

      if (!result) {
        const fail = loginGuard.recordFailure(ip, email);
        recordSecurityEvent({
          type: fail.lockedNow ? 'login_lockout' : 'auth_failure',
          ip,
          path: req.path,
          detail: fail.lockedNow ? 'Account/IP locked out after repeated failures' : 'Invalid login credentials',
        });
        if (fail.lockedNow) {
          res.setHeader('Retry-After', String(fail.retryAfterSec));
          res.status(429).json({
            error: 'Too many failed sign-in attempts. Please wait before trying again.',
          });
          return;
        }
        // Strictly generic error: never reveal whether email exists
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      loginGuard.clearSuccess(ip, email);
      setSessionCookie(req, res, result.token);
      res.json({ ok: true, user: result.user });
    } catch (err) {
      if (err instanceof ClientValidationError) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      sendSafeError(res, err, 'Authentication failed. Please try again.', 401, req);
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    authStore.revokeRequestSession(req);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.put('/api/auth/preferences', (req, res) => {
    try {
      const found = authStore.getSessionUser(req);
      if (!found) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const updated = authStore.updatePreferences(found.user.uid, {
        favorites: req.body?.favorites,
        recentRuns: req.body?.recentRuns,
      });
      if (!updated) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      res.json({ ok: true, user: updated });
    } catch (err) {
      sendSafeError(res, err, 'Could not save preferences.', 400, req);
    }
  });

  // ====================================================================
  // Generate & cache real sample files for instant testing in any tool
  // ====================================================================
  const sampleCache = new Map<string, Record<string, string>>();

  app.get('/api/samples/:kind', async (req, res) => {
    try {
      const kind = assertEnum(
        req.params.kind,
        ['pdf', 'pdf-b', 'image', 'jpg', 'svg', 'csv', 'txt'] as const,
        'image',
        'Sample type'
      );

      const cached = sampleCache.get(kind);
      if (cached) {
        res.json(cached);
        return;
      }

      if (kind === 'pdf' || kind === 'pdf-b') {
        const doc = await PDFDocument.create();
        const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
        const fontReg = await doc.embedFont(StandardFonts.Helvetica);
        const pages =
          kind === 'pdf'
            ? ['01 — Telemetry Overview', '02 — Aero Spec Sheet', '03 — Pit Strategy Notes']
            : ['04 — Lap Sector Splits', '05 — Fuel Load Curve'];
        pages.forEach((heading, idx) => {
          const page = doc.addPage([595, 842]);
          page.drawRectangle({ x: 48, y: 740, width: 499, height: 48, color: rgb(0.81, 0.11, 0.21) });
          page.drawText(heading, { x: 64, y: 757, size: 18, font: fontBold, color: rgb(1, 0.96, 0.95) });
          page.drawText(`Pico Tools Sample Document · Page ${idx + 1}`, {
            x: 48,
            y: 700,
            size: 12,
            font: fontReg,
            color: rgb(0.15, 0.12, 0.12),
          });
          page.drawText(
            'This sample PDF was generated on the server with pdf-lib so you can test Merge, Split, Watermark, and AI Summarizer immediately.',
            { x: 48, y: 668, size: 11, font: fontReg, maxWidth: 490, lineHeight: 16, color: rgb(0.3, 0.27, 0.27) }
          );
        });
        const bytes = await doc.save();
        const payload = {
          filename: kind === 'pdf' ? 'sample-telemetry.pdf' : 'sample-splits.pdf',
          mimeType: 'application/pdf',
          base64: Buffer.from(bytes).toString('base64'),
        };
        sampleCache.set(kind, payload);
        res.json(payload);
        return;
      }

      if (kind === 'image' || kind === 'jpg') {
        const width = 480;
        const height = 320;
        const img = new Jimp({ width, height, color: 0xf5f3f2ff });
        const data = img.bitmap.data;
        for (let y = 70; y < 250; y++) {
          const dy = (y - 160) / 90;
          const dy2 = dy * dy;
          const rowOff = y * width * 4;
          for (let x = 110; x < 370; x++) {
            const dx = (x - 240) / 130;
            if (dx * dx + dy2 <= 1) {
              const i = rowOff + x * 4;
              data[i] = 0xd0;
              data[i + 1] = 0x1c;
              data[i + 2] = 0x35;
              data[i + 3] = 0xff;
            }
          }
        }
        for (let y = 135; y < 185; y++) {
          const rowOff = y * width * 4;
          for (let x = 165; x < 315; x++) {
            const i = rowOff + x * 4;
            data[i] = 0x15;
            data[i + 1] = 0x11;
            data[i + 2] = 0x12;
            data[i + 3] = 0xff;
          }
        }
        const isJpg = kind === 'jpg';
        const buf = isJpg
          ? await img.getBuffer('image/jpeg', { quality: 90 })
          : await img.getBuffer('image/png');
        const payload = {
          filename: isJpg ? 'sample-photo.jpg' : 'sample-studio-badge.png',
          mimeType: isJpg ? 'image/jpeg' : 'image/png',
          base64: buf.toString('base64'),
        };
        sampleCache.set(kind, payload);
        res.json(payload);
        return;
      }

      if (kind === 'svg') {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320" viewBox="0 0 480 320">
  <rect width="480" height="320" rx="28" fill="#151112"/>
  <circle cx="240" cy="160" r="96" fill="#D01C35"/>
  <rect x="190" y="138" width="100" height="44" rx="10" fill="#F5F3F2"/>
</svg>`;
        const payload = {
          filename: 'sample-mark.svg',
          mimeType: 'image/svg+xml',
          base64: Buffer.from(svg, 'utf8').toString('base64'),
          text: svg,
        };
        sampleCache.set(kind, payload);
        res.json(payload);
        return;
      }

      if (kind === 'csv') {
        const csv = [
          'tool,category,format,latency_ms',
          'Merge PDF,PDF Tools,PDF,18',
          'Split PDF,PDF Tools,PDF/ZIP,22',
          'PNG to JPG,Image Tools,JPG/PNG,24',
          'QR Studio,Utilities,PNG/SVG,12',
        ].join('\n');
        const payload = { filename: 'sample-tools.csv', mimeType: 'text/csv', text: csv };
        sampleCache.set(kind, payload);
        res.json(payload);
        return;
      }

      const text = [
        'Pico Tools Field Release Notes — Revision 4.0',
        '',
        'Summary: Fifty utility endpoints verified across PDF assembly, full image format conversion, cryptographic verification, and Gemini language workflows.',
        '',
        'Key Guarantees:',
        '1. Zero file persistence on disk — buffers remain ephemeral.',
        '2. Zero watermarks or page caps across exports.',
        '3. Magic-byte upload validation, rate limiting, and strict server checks.',
      ].join('\n');
      const payload = { filename: 'sample-notes.txt', mimeType: 'text/plain', text };
      sampleCache.set(kind, payload);
      res.json(payload);
    } catch (err) {
      sendSafeError(res, err, 'Could not load sample file.', 400, req);
    }
  });

  // ====================================================================
  // Helper for direct server image conversions (PNG <-> JPG / JPEG / GIF / BMP / TIFF)
  // ====================================================================
  async function convertImageBuffer(
    file: Express.Multer.File,
    target: 'png' | 'jpg' | 'jpeg' | 'bmp' | 'tiff' | 'gif',
    options: { quality?: number; bgHex?: string } = {}
  ) {
    verifyUploadedFileSignature(file.buffer, 'image');
    const img = await Jimp.read(file.buffer);
    const quality = Math.min(100, Math.max(10, Math.round(options.quality ?? 90)));
    const bgHex = assertHexColor(options.bgHex, '#FFFFFF');
    const parsedBg = parseHexRgb(bgHex);
    const base = sanitizeFilename(path.parse(file.originalname).name, 'image');

    let mimeType = 'image/png';
    let ext: string = target;
    let outBuf: Buffer;
    let previewPngBase64: string | undefined;

    if (target === 'jpg' || target === 'jpeg') {
      mimeType = 'image/jpeg';
      ext = target;
      compositeOverRgbRgba(img.bitmap.data, parsedBg);
      outBuf = await img.getBuffer('image/jpeg', { quality });
    } else if (target === 'bmp') {
      mimeType = 'image/bmp';
      outBuf = await img.getBuffer('image/bmp');
    } else if (target === 'tiff') {
      mimeType = 'image/tiff';
      const [tiffBuf, previewBuf] = await Promise.all([
        img.getBuffer('image/tiff'),
        img.getBuffer('image/png'),
      ]);
      outBuf = tiffBuf;
      previewPngBase64 = previewBuf.toString('base64');
    } else if (target === 'gif') {
      mimeType = 'image/gif';
      outBuf = await img.getBuffer('image/gif');
    } else {
      mimeType = 'image/png';
      ext = 'png';
      outBuf = await img.getBuffer('image/png');
    }

    return {
      filename: `${base}.${ext}`,
      mimeType,
      base64: outBuf.toString('base64'),
      ...(previewPngBase64 ? { previewPngBase64 } : {}),
      meta: {
        format: ext.toUpperCase(),
        width: img.width,
        height: img.height,
        originalBytes: file.buffer.length,
        sizeBytes: outBuf.length,
      },
    };
  }

  // 1. Merge PDF
  app.post('/api/tools/merge-pdf', upload.array('files', 20), async (req, res) => {
    try {
      const files = (req.files as Express.Multer.File[]) || [];
      if (files.length < 2) {
        throw new ClientValidationError('Please upload at least 2 PDF files to merge.');
      }
      const loadedDocs = await Promise.all(
        files.map((file) => {
          verifyUploadedFileSignature(file.buffer, 'pdf');
          return PDFDocument.load(file.buffer, { ignoreEncryption: true });
        })
      );
      const merged = await PDFDocument.create();
      for (const src of loadedDocs) {
        const copied = await merged.copyPages(src, src.getPageIndices());
        copied.forEach((p) => merged.addPage(p));
      }
      const bytes = await merged.save();
      const buf = Buffer.from(bytes);
      res.json({
        filename: 'merged-document.pdf',
        mimeType: 'application/pdf',
        base64: buf.toString('base64'),
        meta: {
          fileCount: files.length,
          pageCount: merged.getPageCount(),
          sizeBytes: buf.length,
        },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to merge those PDF files. Please ensure all files are valid PDFs.', 400, req);
    }
  });

  // 2. Split PDF
  app.post('/api/tools/split-pdf', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload a PDF file.');
      verifyUploadedFileSignature(file.buffer, 'pdf');

      const mode = assertEnum(req.body.mode, ['range', 'burst'] as const, 'range', 'Split mode');
      const ranges = assertPlainString(req.body.ranges || 'all', 'Page range', {
        min: 1,
        max: 120,
      });

      const src = await PDFDocument.load(file.buffer, { ignoreEncryption: true });
      const totalPages = src.getPageCount();
      const indices = parsePageRanges(ranges, totalPages);

      if (mode === 'burst') {
        const zip = new JSZip();
        const base = sanitizeFilename(path.parse(file.originalname).name, 'document');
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
        for (const item of pageBuffers) {
          zip.file(item.name, item.bytes);
        }
        const zipBuf = await zip.generateAsync({
          type: 'nodebuffer',
          compression: 'DEFLATE',
          compressionOptions: { level: 3 },
        });
        res.json({
          filename: `${base}-pages.zip`,
          mimeType: 'application/zip',
          base64: zipBuf.toString('base64'),
          meta: { extractedPages: indices.length, totalPages, sizeBytes: zipBuf.length },
        });
        return;
      }

      const outDoc = await PDFDocument.create();
      const copied = await outDoc.copyPages(src, indices);
      copied.forEach((p) => outDoc.addPage(p));
      const bytes = await outDoc.save();
      const buf = Buffer.from(bytes);
      const base = sanitizeFilename(path.parse(file.originalname).name, 'document');
      res.json({
        filename: `${base}-extracted.pdf`,
        mimeType: 'application/pdf',
        base64: buf.toString('base64'),
        meta: { extractedPages: indices.length, totalPages, sizeBytes: buf.length },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to split this PDF. Check the file and page range syntax.', 400, req);
    }
  });

  // 3. AI Essay & Copy Writer
  app.post('/api/tools/ai-writer', aiLimiter.middleware(), async (req, res) => {
    try {
      const topic = assertPlainString(req.body?.topic, 'Topic', { min: 2, max: 4000 });
      const format = assertEnum(
        req.body?.format,
        ['Article', 'Blog Post', 'Email', 'Launch Email', 'Ad Copy', 'Essay'] as const,
        'Article',
        'Format'
      );
      const tone = assertEnum(
        req.body?.tone,
        ['Editorial', 'Concise', 'Technical', 'Conversational', 'Executive', 'Persuasive', 'Bold'] as const,
        'Editorial',
        'Tone'
      );
      const length = assertPlainString(req.body?.length || 'Medium (~300 words)', 'Length', {
        min: 1,
        max: 60,
      });

      const ai = getGeminiClient();
      const text = await runGeminiText(
        ai,
        `Write a ${length} ${format} in a ${tone} tone about:\n\n${topic}\n\nReturn clean Markdown with a crisp headline and well-structured paragraphs.`,
        'You are a sharp editorial writer. Produce clear, human-sounding prose with zero filler or meta commentary.'
      );
      const wordCount = text.split(/\s+/).filter(Boolean).length;
      res.json({
        filename: `${sanitizeFilename(topic.slice(0, 32), 'draft')}.md`,
        mimeType: 'text/markdown',
        text,
        meta: { wordCount, format, tone },
      });
    } catch (err) {
      sendSafeError(res, err, 'AI generation could not be completed right now. Please try again.', 503, req);
    }
  });

  // 4. Compress & Resize Image
  app.post('/api/tools/image-compress', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload a PNG, JPG, BMP, or GIF image.');
      verifyUploadedFileSignature(file.buffer, 'image');

      const quality = Math.round(assertNumberInRange(req.body.quality, 'Quality', 10, 100, 75));
      const maxWidth = Math.round(assertNumberInRange(req.body.maxWidth, 'Max width', 0, 4096, 0));
      const format = assertEnum(req.body.format, ['jpeg', 'png'] as const, 'jpeg', 'Format');

      const img = await Jimp.read(file.buffer);
      if (maxWidth > 0 && img.width > maxWidth) {
        img.resize({ w: maxWidth });
      }
      const mimeType = format === 'png' ? 'image/png' : 'image/jpeg';
      if (format === 'jpeg') {
        compositeOverRgbRgba(img.bitmap.data, { r: 255, g: 255, b: 255 });
      }
      const outBuf =
        format === 'png'
          ? await img.getBuffer('image/png')
          : await img.getBuffer('image/jpeg', { quality });

      const base = sanitizeFilename(path.parse(file.originalname).name, 'image');
      const savings = Math.round(((file.buffer.length - outBuf.length) / file.buffer.length) * 100);
      res.json({
        filename: `${base}-compressed.${format === 'png' ? 'png' : 'jpg'}`,
        mimeType,
        base64: outBuf.toString('base64'),
        meta: {
          width: img.width,
          height: img.height,
          originalBytes: file.buffer.length,
          outputBytes: outBuf.length,
          savingsPercent: savings,
        },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to compress this image.', 400, req);
    }
  });

  // 5. Image to PDF
  app.post('/api/tools/image-to-pdf', upload.array('files', 20), async (req, res) => {
    try {
      const files = (req.files as Express.Multer.File[]) || [];
      if (files.length === 0) throw new ClientValidationError('Please upload at least one image.');

      const pageSize = assertEnum(req.body.pageSize, ['A4', 'Letter', 'Fit'] as const, 'A4', 'Page size');
      const margin = assertNumberInRange(req.body.margin, 'Margin', 0, 72, 24);
      const doc = await PDFDocument.create();

      const prepared = await Promise.all(
        files.map(async (file) => {
          verifyUploadedFileSignature(file.buffer, 'image');
          const sig = detectImageSignature(file.buffer);
          if (sig === 'jpeg' || sig === 'png') {
            return { sig, buffer: file.buffer };
          }
          const converted = await (await Jimp.read(file.buffer)).getBuffer('image/png');
          return { sig: 'png' as const, buffer: converted };
        })
      );

      for (const item of prepared) {
        const embedded =
          item.sig === 'jpeg' ? await doc.embedJpg(item.buffer) : await doc.embedPng(item.buffer);

        const imgW = embedded.width;
        const imgH = embedded.height;
        let pageW = imgW + margin * 2;
        let pageH = imgH + margin * 2;
        if (pageSize === 'A4') {
          pageW = 595.28;
          pageH = 841.89;
        } else if (pageSize === 'Letter') {
          pageW = 612;
          pageH = 792;
        }

        const page = doc.addPage([pageW, pageH]);
        const availW = Math.max(10, pageW - margin * 2);
        const availH = Math.max(10, pageH - margin * 2);
        const scale = Math.min(availW / imgW, availH / imgH);
        const drawW = imgW * scale;
        const drawH = imgH * scale;
        page.drawImage(embedded, {
          x: (pageW - drawW) / 2,
          y: (pageH - drawH) / 2,
          width: drawW,
          height: drawH,
        });
      }

      const bytes = await doc.save();
      const buf = Buffer.from(bytes);
      res.json({
        filename: 'images-bundle.pdf',
        mimeType: 'application/pdf',
        base64: buf.toString('base64'),
        meta: { pageCount: doc.getPageCount(), sizeBytes: buf.length, pageSize },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to build PDF from the uploaded images.', 400, req);
    }
  });

  // 6. Background Remover
  app.post('/api/tools/remove-bg', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload an image.');
      verifyUploadedFileSignature(file.buffer, 'image');

      const rawTarget = assertPlainString(req.body.targetHex || 'auto', 'Target color', {
        min: 4,
        max: 16,
      });
      const targetHex = rawTarget === 'auto' ? 'auto' : assertHexColor(rawTarget);
      const tolerance = assertNumberInRange(req.body.tolerance, 'Tolerance', 5, 180, 42);
      const feather = assertNumberInRange(req.body.feather, 'Feather', 0, 60, 16);

      const img = await Jimp.read(file.buffer);
      const { removedPixels, detectedHex } = removeBackgroundFromBitmap(
        img.bitmap.data,
        img.width,
        img.height,
        { targetHex, tolerance, feather }
      );
      const outBuf = await img.getBuffer('image/png');
      const base = sanitizeFilename(path.parse(file.originalname).name, 'cutout');
      const total = img.width * img.height;
      res.json({
        filename: `${base}-nobg.png`,
        mimeType: 'image/png',
        base64: outBuf.toString('base64'),
        meta: {
          width: img.width,
          height: img.height,
          detectedHex,
          removedPercent: Math.round((removedPixels / total) * 100),
          sizeBytes: outBuf.length,
        },
      });
    } catch (err) {
      sendSafeError(res, err, 'Background removal could not process this image.', 400, req);
    }
  });

  // 7. AI Summarizer (Text or PDF)
  app.post('/api/tools/ai-summarizer', aiLimiter.middleware(), upload.single('file'), async (req, res) => {
    try {
      const style = assertEnum(
        req.body?.style,
        ['executive', 'bullets', 'action-items'] as const,
        'executive',
        'Summary style'
      );
      const pasted = assertPlainString(req.body?.text || '', 'Source text', {
        allowEmpty: true,
        max: 45000,
      });
      const file = req.file;

      if (!file && !pasted) {
        throw new ClientValidationError('Paste text or upload a PDF/TXT/MD file to summarize.');
      }

      const stylePrompt =
        style === 'bullets'
          ? 'Summarize into 5-8 crisp bullet points highlighting facts, numbers, and decisions.'
          : style === 'action-items'
            ? 'Extract key takeaways followed by a concrete Action Items checklist.'
            : 'Write a concise executive summary (2 short paragraphs) plus 3 key takeaways.';

      const ai = getGeminiClient();
      let contents:
        | string
        | { parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> };

      if (file && (/pdf/i.test(file.mimetype) || /\.pdf$/i.test(file.originalname))) {
        verifyUploadedFileSignature(file.buffer, 'pdf');
        contents = {
          parts: [
            { inlineData: { mimeType: 'application/pdf', data: file.buffer.toString('base64') } },
            { text: `${stylePrompt}\n\nAnalyze the attached PDF carefully.` },
          ],
        };
      } else {
        if (file) verifyUploadedFileSignature(file.buffer, 'text');
        const sourceText = file ? file.buffer.toString('utf8') : pasted;
        contents = `${stylePrompt}\n\nSource material:\n${sourceText.slice(0, 40000)}`;
      }

      const text = await runGeminiText(ai, contents);

      res.json({
        filename: 'summary.md',
        mimeType: 'text/markdown',
        text,
        meta: { style, wordCount: text.split(/\s+/).filter(Boolean).length },
      });
    } catch (err) {
      sendSafeError(res, err, 'Summary could not be generated right now. Please try again.', 503, req);
    }
  });

  // 8. PDF Watermark & Rotate
  app.post('/api/tools/pdf-watermark', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload a PDF file.');
      verifyUploadedFileSignature(file.buffer, 'pdf');

      const rawWatermarkText =
        assertPlainString(req.body.text || 'CONFIDENTIAL', 'Watermark text', {
          min: 1,
          max: 80,
        }) || 'CONFIDENTIAL';
      const watermarkText = toWinAnsiSafeText(rawWatermarkText).trim() || 'CONFIDENTIAL';
      const opacity = assertNumberInRange(req.body.opacity, 'Opacity', 0.08, 0.9, 0.25);
      const fontSize = assertNumberInRange(req.body.fontSize, 'Font size', 16, 96, 48);
      const rotateDeg = assertNumberInRange(req.body.rotateDeg, 'Rotation angle', -360, 360, 0);
      const colorHex = assertHexColor(req.body.colorHex, '#D01C35');
      const { r, g, b } = parseHexRgb(colorHex);

      const doc = await PDFDocument.load(file.buffer, { ignoreEncryption: true });
      const font = await doc.embedFont(StandardFonts.HelveticaBold);

      for (const page of doc.getPages()) {
        if (rotateDeg !== 0) {
          const current = page.getRotation().angle;
          page.setRotation(degrees((current + rotateDeg) % 360));
        }
        const { width, height } = page.getSize();
        const textWidth = font.widthOfTextAtSize(watermarkText, fontSize);
        page.drawText(watermarkText, {
          x: Math.max(20, (width - textWidth * 0.7) / 2),
          y: height * 0.42,
          size: fontSize,
          font,
          color: rgb(r / 255, g / 255, b / 255),
          opacity,
          rotate: degrees(35),
        });
      }

      const bytes = await doc.save();
      const buf = Buffer.from(bytes);
      const base = sanitizeFilename(path.parse(file.originalname).name, 'document');
      res.json({
        filename: `${base}-watermarked.pdf`,
        mimeType: 'application/pdf',
        base64: buf.toString('base64'),
        meta: { pageCount: doc.getPageCount(), sizeBytes: buf.length },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to apply watermark to this PDF.', 400, req);
    }
  });

  // 9. QR Code Studio
  app.post('/api/tools/qr-generator', async (req, res) => {
    try {
      const payload = assertPlainString(req.body?.payload, 'QR payload', { min: 1, max: 2048 });
      const fgColor = assertHexColor(req.body?.fgColor, '#151112');
      const bgColor = assertHexColor(req.body?.bgColor, '#FFFFFF');
      const errorCorrectionLevel = assertEnum(
        req.body?.errorCorrection,
        ['L', 'M', 'Q', 'H'] as const,
        'M',
        'Error correction'
      );
      const width = Math.round(assertNumberInRange(req.body?.size, 'Size', 160, 1024, 512));
      const format = assertEnum(req.body?.format, ['png', 'svg'] as const, 'png', 'Format');

      const opts = {
        errorCorrectionLevel,
        width,
        margin: 2,
        color: { dark: fgColor, light: bgColor },
      };

      const dataUrl = await QRCode.toDataURL(payload, opts);
      const svgText = await QRCode.toString(payload, { ...opts, type: 'svg' });
      const pngBase64 = dataUrl.replace(/^data:image\/png;base64,/, '');

      res.json({
        filename: format === 'svg' ? 'picotools-qr.svg' : 'picotools-qr.png',
        mimeType: format === 'svg' ? 'image/svg+xml' : 'image/png',
        base64: format === 'svg' ? Buffer.from(svgText, 'utf8').toString('base64') : pngBase64,
        pngBase64,
        svgText,
        meta: { width, errorCorrectionLevel, format },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to generate QR code with the supplied settings.', 400, req);
    }
  });

  // 10. JSON / CSV / Markdown Data Converter
  app.post('/api/tools/data-converter', upload.single('file'), async (req, res) => {
    try {
      const mode = assertEnum(
        req.body?.mode,
        ['csv-to-json', 'json-to-md', 'json-to-csv'] as const,
        'csv-to-json',
        'Conversion mode'
      );
      const delimiter = assertEnum(req.body?.delimiter, [',', ';', '\t'] as const, ',', 'Delimiter');
      if (req.file) verifyUploadedFileSignature(req.file.buffer, 'text');
      const raw = req.file
        ? req.file.buffer.toString('utf8')
        : assertPlainString(req.body?.input, 'Input data', { min: 1, max: 1_500_000, trim: false });

      if (!raw.trim()) {
        throw new ClientValidationError('Paste CSV/JSON data or upload a file to convert.');
      }

      if (mode === 'csv-to-json') {
        const records = csvToJson(raw, delimiter);
        const outputText = JSON.stringify(records, null, 2);
        res.json({
          filename: 'converted.json',
          mimeType: 'application/json',
          text: outputText,
          meta: { rowCount: records.length, mode },
        });
        return;
      }

      if (mode === 'json-to-md') {
        const outputText = jsonToMarkdownTable(raw);
        res.json({
          filename: 'table.md',
          mimeType: 'text/markdown',
          text: outputText,
          meta: { mode },
        });
        return;
      }

      const outputText = jsonToCsv(raw, delimiter);
      res.json({
        filename: 'converted.csv',
        mimeType: 'text/csv',
        text: outputText,
        meta: { lines: outputText.split('\n').length - 1, mode },
      });
    } catch (err) {
      sendSafeError(res, err, 'Data format could not be parsed. Please check CSV/JSON syntax.', 400, req);
    }
  });

  // 11. AI Image Analyzer & OCR
  app.post('/api/tools/ai-ocr', aiLimiter.middleware(), upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload an image to analyze.');
      verifyUploadedFileSignature(file.buffer, 'image', { allowWebp: true });
      const sig = detectImageSignature(file.buffer);
      let safeMime = sig === 'jpeg' ? 'image/jpeg' : sig === 'webp' ? 'image/webp' : 'image/png';
      let imageBuffer = file.buffer;
      if (sig === 'bmp' || sig === 'tiff' || sig === 'gif') {
        const img = await Jimp.read(file.buffer);
        imageBuffer = await img.getBuffer('image/png');
        safeMime = 'image/png';
      }

      const task = assertEnum(req.body?.task, ['ocr', 'alt-text', 'table'] as const, 'ocr', 'Task');
      const prompt =
        task === 'alt-text'
          ? 'Write concise, high-accuracy accessibility alt-text and a short editorial caption describing this image.'
          : task === 'table'
            ? 'Extract any structured data, labels, or tables visible in this image as clean Markdown.'
            : 'Extract all visible text from this image verbatim, preserving layout and line breaks. If no text is visible, describe what is shown.';

      const ai = getGeminiClient();
      const text = await runGeminiText(ai, {
        parts: [
          {
            inlineData: {
              mimeType: safeMime,
              data: imageBuffer.toString('base64'),
            },
          },
          { text: prompt },
        ],
      });
      res.json({
        filename: 'ocr-output.txt',
        mimeType: 'text/plain',
        text,
        meta: { task, chars: text.length },
      });
    } catch (err) {
      sendSafeError(res, err, 'Image text extraction is currently unavailable. Please try again.', 503, req);
    }
  });

  // 12. Image Filters & Transform
  app.post('/api/tools/image-editor', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload an image.');
      verifyUploadedFileSignature(file.buffer, 'image');

      const filter = assertEnum(
        req.body.filter,
        ['none', 'greyscale', 'sepia', 'invert'] as const,
        'none',
        'Filter'
      );
      const brightness = assertNumberInRange(req.body.brightness, 'Brightness', -0.8, 0.8, 0);
      const contrast = assertNumberInRange(req.body.contrast, 'Contrast', -0.8, 0.8, 0);
      const rotate = assertNumberInRange(req.body.rotate, 'Rotate angle', -360, 360, 0);
      const flipH = String(req.body.flipH) === 'true';
      const flipV = String(req.body.flipV) === 'true';

      const img = await Jimp.read(file.buffer);
      if (filter !== 'none' || brightness !== 0 || contrast !== 0) {
        gradeBitmapRgba(img.bitmap.data, { filter, brightness, contrast });
      }
      if (rotate !== 0) img.rotate(rotate);
      if (flipH || flipV) img.flip({ horizontal: flipH, vertical: flipV });

      const outBuf = await img.getBuffer('image/png');
      const base = sanitizeFilename(path.parse(file.originalname).name, 'edited');
      res.json({
        filename: `${base}-graded.png`,
        mimeType: 'image/png',
        base64: outBuf.toString('base64'),
        meta: { width: img.width, height: img.height, sizeBytes: outBuf.length },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to apply grading edits to this image.', 400, req);
    }
  });

  // 13. ZIP Archive Studio (with Zip-Slip path safety + decompression size limit)
  app.post('/api/tools/zip-studio', upload.array('files', 30), async (req, res) => {
    try {
      const files = (req.files as Express.Multer.File[]) || [];
      const mode = assertEnum(req.body.mode, ['pack', 'inspect'] as const, 'pack', 'Archive mode');
      const extractName = assertPlainString(req.body.extractName || '', 'Entry name', {
        allowEmpty: true,
        max: 240,
        trim: false,
      });

      if (files.length === 0) throw new ClientValidationError('Please upload at least one file.');

      if (mode === 'inspect') {
        verifyUploadedFileSignature(files[0].buffer, 'zip');
        const zip = await JSZip.loadAsync(files[0].buffer);
        if (extractName) {
          const safeEntry = assertSafeArchiveEntryPath(extractName);
          const target = zip.file(safeEntry);
          if (!target) {
            throw new ClientValidationError('Requested archive entry was not found.', 404);
          }
          const buf = await target.async('nodebuffer');
          if (buf.length > 50 * 1024 * 1024) {
            throw new ClientValidationError('Extracted file exceeds the 50 MB safety limit.', 413);
          }
          res.json({
            filename: sanitizeFilename(path.basename(safeEntry), 'extracted-file'),
            mimeType: 'application/octet-stream',
            base64: buf.toString('base64'),
            meta: { extracted: safeEntry, sizeBytes: buf.length },
          });
          return;
        }
        const entries: Array<{ name: string; dir: boolean }> = [];
        zip.forEach((relativePath, entry) => {
          const normalized = relativePath.replace(/\\/g, '/');
          if (!normalized.split('/').some((seg) => seg === '..')) {
            entries.push({ name: normalized, dir: entry.dir });
          }
        });
        res.json({
          meta: { entryCount: entries.length },
          entries,
        });
        return;
      }

      const zip = new JSZip();
      const entries: string[] = [];
      for (const file of files) {
        const safe = sanitizeFilename(file.originalname, 'file');
        zip.file(safe, file.buffer);
        entries.push(safe);
      }
      const zipBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      res.json({
        filename: 'picotools-bundle.zip',
        mimeType: 'application/zip',
        base64: zipBuf.toString('base64'),
        entries: entries.map((name) => ({ name, dir: false })),
        meta: { entryCount: entries.length, sizeBytes: zipBuf.length },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to process ZIP archive.', 400, req);
    }
  });

  // 14. Markdown & HTML Studio -> PDF / Sanitized HTML
  app.post('/api/tools/markdown-pdf', async (req, res) => {
    try {
      const markdown = assertPlainString(req.body?.markdown, 'Markdown content', {
        min: 1,
        max: 400_000,
        trim: false,
      });
      if (!markdown.trim()) {
        throw new ClientValidationError('Enter Markdown content to export.');
      }
      const title =
        assertPlainString(req.body?.title || 'Pico Tools Document', 'Document title', {
          allowEmpty: true,
          max: 120,
        }) || 'Pico Tools Document';
      const exportFormat = assertEnum(req.body?.exportFormat, ['pdf', 'html'] as const, 'pdf', 'Format');

      const rawHtmlBody = await marked.parse(markdown);
      const safeHtmlBody = sanitizeExportHtml(rawHtmlBody);
      if (safeHtmlBody !== rawHtmlBody) {
        recordSecurityEvent({
          type: 'xss_sanitized',
          ip: getClientIp(req),
          path: req.path,
          detail: 'Stripped potentially unsafe HTML/script tags from Markdown HTML output',
        });
      }

      if (exportFormat === 'html') {
        const safeTitle = title.replace(/[<>&"']/g, '');
        const fullHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${safeTitle}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; max-width: 740px; margin: 48px auto; padding: 0 24px; line-height: 1.65; color: #151112; }
  h1, h2, h3 { line-height: 1.15; letter-spacing: -0.02em; }
  pre, code { background: #f3f0ef; border-radius: 6px; padding: 2px 6px; font-size: 0.9em; }
  pre { padding: 14px; overflow-x: auto; }
  blockquote { border-left: 3px solid #d01c35; margin: 16px 0; padding-left: 16px; color: #555; }
</style>
</head>
<body>
${safeHtmlBody}
</body>
</html>`;
        res.json({
          filename: `${sanitizeFilename(title, 'document')}.html`,
          mimeType: 'text/html',
          base64: Buffer.from(fullHtml, 'utf8').toString('base64'),
          htmlPreview: safeHtmlBody,
          meta: { exportFormat: 'html', sizeBytes: Buffer.byteLength(fullHtml) },
        });
        return;
      }

      const doc = await PDFDocument.create();
      const fontReg = await doc.embedFont(StandardFonts.Helvetica);
      const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

      let page = doc.addPage([595.28, 841.89]);
      let y = 784;
      const marginX = 52;
      const bottomY = 56;

      page.drawText(toWinAnsiSafeText(title), {
        x: marginX,
        y,
        size: 22,
        font: fontBold,
        color: rgb(0.08, 0.06, 0.07),
      });
      y -= 32;

      for (const rawLine of markdown.split(/\r?\n/)) {
        const isH1 = rawLine.startsWith('# ');
        const isH2 = rawLine.startsWith('## ') || rawLine.startsWith('### ');
        const clean = toWinAnsiSafeText(rawLine.replace(/^#{1,6}\s+/, '').replace(/[*_`]/g, ''));
        const size = isH1 ? 17 : isH2 ? 14 : 11;
        const font = isH1 || isH2 ? fontBold : fontReg;
        const wrapped = wrapLines(clean, isH1 ? 56 : isH2 ? 66 : 82);

        if (wrapped.length === 0) {
          y -= 10;
          continue;
        }
        for (const wLine of wrapped) {
          if (y < bottomY) {
            page = doc.addPage([595.28, 841.89]);
            y = 784;
          }
          if (wLine) {
            page.drawText(wLine, {
              x: marginX,
              y,
              size,
              font,
              color: rgb(0.12, 0.1, 0.11),
            });
          }
          y -= size + 6;
        }
        if (isH1 || isH2) y -= 4;
      }

      const bytes = await doc.save();
      const buf = Buffer.from(bytes);
      res.json({
        filename: `${sanitizeFilename(title, 'document')}.pdf`,
        mimeType: 'application/pdf',
        base64: buf.toString('base64'),
        htmlPreview: safeHtmlBody,
        meta: { exportFormat: 'pdf', pageCount: doc.getPageCount(), sizeBytes: buf.length },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to export Markdown document.', 400, req);
    }
  });

  // 15. PDF Page Numberer
  app.post('/api/tools/pdf-page-numbers', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload a PDF file.');
      verifyUploadedFileSignature(file.buffer, 'pdf');

      const position = assertEnum(
        req.body.position,
        ['bottom-center', 'bottom-right', 'top-right'] as const,
        'bottom-center',
        'Position'
      );
      const format = assertEnum(
        req.body.format,
        ['page-of-total', 'numeric', 'padded'] as const,
        'page-of-total',
        'Number format'
      );
      const startAt = Math.round(assertNumberInRange(req.body.startAt, 'Start page', 1, 10000, 1));
      const fontSize = assertNumberInRange(req.body.fontSize, 'Font size', 8, 20, 11);

      const doc = await PDFDocument.load(file.buffer, { ignoreEncryption: true });
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const pages = doc.getPages();
      const total = pages.length + (startAt - 1);

      pages.forEach((page, idx) => {
        const num = idx + startAt;
        const label =
          format === 'numeric'
            ? `${num}`
            : format === 'padded'
              ? String(num).padStart(2, '0')
              : `Page ${num} of ${total}`;
        const { width, height } = page.getSize();
        const textWidth = font.widthOfTextAtSize(label, fontSize);
        let x = (width - textWidth) / 2;
        let y = 26;
        if (position === 'bottom-right') {
          x = width - textWidth - 36;
        } else if (position === 'top-right') {
          x = width - textWidth - 36;
          y = height - 32;
        }
        page.drawText(label, {
          x: Math.max(18, x),
          y,
          size: fontSize,
          font,
          color: rgb(0.22, 0.2, 0.2),
        });
      });

      const bytes = await doc.save();
      const buf = Buffer.from(bytes);
      const base = sanitizeFilename(path.parse(file.originalname).name, 'document');
      res.json({
        filename: `${base}-numbered.pdf`,
        mimeType: 'application/pdf',
        base64: buf.toString('base64'),
        meta: { pageCount: pages.length, position, sizeBytes: buf.length },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to add page numbers to this PDF.', 400, req);
    }
  });

  // 16. PDF Metadata Editor / Scrubber
  app.post('/api/tools/pdf-metadata', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload a PDF file.');
      verifyUploadedFileSignature(file.buffer, 'pdf');

      const mode = assertEnum(req.body.mode, ['scrub', 'inspect', 'update'] as const, 'scrub', 'Mode');
      const doc = await PDFDocument.load(file.buffer, { ignoreEncryption: true });

      if (mode === 'inspect') {
        const base = sanitizeFilename(path.parse(file.originalname).name, 'document');
        const inspectMeta = {
          title: doc.getTitle() || '(none)',
          author: doc.getAuthor() || '(none)',
          subject: doc.getSubject() || '(none)',
          creator: doc.getCreator() || '(none)',
          pageCount: doc.getPageCount(),
        };
        const reportText = Object.entries(inspectMeta)
          .map(([k, v]) => `${k}: ${v}`)
          .join('\n');
        res.json({
          filename: `${base}-metadata.txt`,
          mimeType: 'text/plain',
          text: reportText,
          meta: inspectMeta,
        });
        return;
      }

      if (mode === 'scrub') {
        doc.setTitle('');
        doc.setAuthor('');
        doc.setSubject('');
        doc.setKeywords([]);
        doc.setProducer('Pico Tools Clean');
        doc.setCreator('');
      } else {
        doc.setTitle(assertPlainString(req.body.title || '', 'Title', { allowEmpty: true, max: 160 }));
        doc.setAuthor(assertPlainString(req.body.author || '', 'Author', { allowEmpty: true, max: 120 }));
        doc.setSubject(assertPlainString(req.body.subject || '', 'Subject', { allowEmpty: true, max: 200 }));
        const kwRaw = assertPlainString(req.body.keywords || '', 'Keywords', { allowEmpty: true, max: 300 });
        const kw = kwRaw
          .split(',')
          .map((k) => k.trim())
          .filter(Boolean);
        doc.setKeywords(kw);
      }

      const bytes = await doc.save();
      const buf = Buffer.from(bytes);
      const base = sanitizeFilename(path.parse(file.originalname).name, 'document');
      res.json({
        filename: `${base}-${mode === 'scrub' ? 'scrubbed' : 'tagged'}.pdf`,
        mimeType: 'application/pdf',
        base64: buf.toString('base64'),
        meta: {
          mode,
          pageCount: doc.getPageCount(),
          sizeBytes: buf.length,
        },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to update PDF metadata.', 400, req);
    }
  });

  // 17. Plain Text to PDF
  app.post('/api/tools/text-to-pdf', upload.single('file'), async (req, res) => {
    try {
      if (req.file) verifyUploadedFileSignature(req.file.buffer, 'text');
      const rawText = req.file
        ? req.file.buffer.toString('utf8')
        : assertPlainString(req.body.text, 'Text content', { min: 1, max: 400_000, trim: false });
      const title = assertPlainString(req.body.title || 'Notes Document', 'Title', {
        allowEmpty: true,
        max: 120,
      });
      const pageSize = assertEnum(req.body.pageSize, ['A4', 'Letter'] as const, 'A4', 'Page size');

      if (!rawText.trim()) {
        throw new ClientValidationError('Enter text or upload a .txt file to convert.');
      }

      const doc = await PDFDocument.create();
      const fontReg = await doc.embedFont(StandardFonts.Helvetica);
      const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
      const dims: [number, number] = pageSize === 'Letter' ? [612, 792] : [595.28, 841.89];

      let page = doc.addPage(dims);
      let y = dims[1] - 58;
      if (title) {
        page.drawText(toWinAnsiSafeText(title), {
          x: 52,
          y,
          size: 18,
          font: fontBold,
          color: rgb(0.1, 0.08, 0.09),
        });
        y -= 28;
      }

      const lines = wrapLines(toWinAnsiSafeText(rawText), 82);
      for (const line of lines) {
        if (y < 54) {
          page = doc.addPage(dims);
          y = dims[1] - 58;
        }
        if (line) {
          page.drawText(line, { x: 52, y, size: 11, font: fontReg, color: rgb(0.14, 0.12, 0.13) });
        }
        y -= 16;
      }

      const bytes = await doc.save();
      const buf = Buffer.from(bytes);
      res.json({
        filename: `${sanitizeFilename(title || 'notes', 'notes')}.pdf`,
        mimeType: 'application/pdf',
        base64: buf.toString('base64'),
        meta: { pageCount: doc.getPageCount(), pageSize, sizeBytes: buf.length },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to convert text to PDF.', 400, req);
    }
  });

  // 18. Image Format Converter (Multi-Format Hub)
  app.post('/api/tools/image-convert', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload an image to convert.');
      const target = assertEnum(
        String(req.body.target || 'png').toLowerCase(),
        ['png', 'jpeg', 'jpg', 'bmp', 'tiff', 'gif'] as const,
        'png',
        'Target format'
      );
      const quality = assertNumberInRange(req.body.quality, 'Quality', 10, 100, 90);
      const out = await convertImageBuffer(file, target, { quality, bgHex: req.body.bgHex });
      res.json(out);
    } catch (err) {
      sendSafeError(res, err, 'Unable to convert this image format.', 400, req);
    }
  });

  // Dedicated Direct Image Format Converters
  app.post('/api/tools/png-to-jpg', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload a PNG image.');
      const quality = assertNumberInRange(req.body.quality, 'Quality', 10, 100, 90);
      const out = await convertImageBuffer(file, 'jpg', { quality, bgHex: req.body.bgHex });
      res.json(out);
    } catch (err) {
      sendSafeError(res, err, 'Unable to convert PNG to JPG.', 400, req);
    }
  });

  app.post('/api/tools/png-to-jpeg', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload a PNG image.');
      const quality = assertNumberInRange(req.body.quality, 'Quality', 10, 100, 90);
      const out = await convertImageBuffer(file, 'jpeg', { quality, bgHex: req.body.bgHex });
      res.json(out);
    } catch (err) {
      sendSafeError(res, err, 'Unable to convert PNG to JPEG.', 400, req);
    }
  });

  app.post('/api/tools/jpg-to-png', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload a JPG image.');
      const out = await convertImageBuffer(file, 'png');
      res.json(out);
    } catch (err) {
      sendSafeError(res, err, 'Unable to convert JPG to PNG.', 400, req);
    }
  });

  app.post('/api/tools/jpeg-to-png', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload a JPEG image.');
      const out = await convertImageBuffer(file, 'png');
      res.json(out);
    } catch (err) {
      sendSafeError(res, err, 'Unable to convert JPEG to PNG.', 400, req);
    }
  });

  app.post('/api/tools/gif-converter', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload a GIF, BMP, TIFF, PNG, or JPG image.');
      const target = assertEnum(
        String(req.body.target || 'png').toLowerCase(),
        ['png', 'jpg', 'gif', 'bmp', 'tiff'] as const,
        'png',
        'Target format'
      );
      const out = await convertImageBuffer(file, target, { quality: 90 });
      res.json(out);
    } catch (err) {
      sendSafeError(res, err, 'Unable to convert this raster image.', 400, req);
    }
  });

  app.post('/api/tools/image-rotate', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload an image to rotate or flip.');
      verifyUploadedFileSignature(file.buffer, 'image');

      const angle = assertEnum(String(req.body.angle || '90'), ['0', '90', '180', '270'] as const, '90', 'Rotation');
      const flipH = String(req.body.flipH) === 'true';
      const flipV = String(req.body.flipV) === 'true';
      const format = assertEnum(req.body.format, ['png', 'jpg'] as const, 'png', 'Output format');

      const img = await Jimp.read(file.buffer);
      const deg = Number(angle);
      if (deg !== 0) img.rotate(deg);
      if (flipH || flipV) img.flip({ horizontal: flipH, vertical: flipV });

      const outBuf =
        format === 'jpg'
          ? await img.getBuffer('image/jpeg', { quality: 92 })
          : await img.getBuffer('image/png');
      const base = sanitizeFilename(path.parse(file.originalname).name, 'image');
      res.json({
        filename: `${base}-oriented.${format}`,
        mimeType: format === 'jpg' ? 'image/jpeg' : 'image/png',
        base64: outBuf.toString('base64'),
        meta: { width: img.width, height: img.height, angle: deg, sizeBytes: outBuf.length },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to rotate or flip this image.', 400, req);
    }
  });

  // 19. Aspect Ratio Center Crop
  app.post('/api/tools/image-crop', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload an image to crop.');
      verifyUploadedFileSignature(file.buffer, 'image');

      const ratio = assertEnum(req.body.ratio, ['1:1', '16:9', '4:3', '4:5'] as const, '1:1', 'Aspect ratio');
      const [rw, rh] =
        ratio === '16:9'
          ? [16, 9]
          : ratio === '4:3'
            ? [4, 3]
            : ratio === '4:5'
              ? [4, 5]
              : [1, 1];

      const img = await Jimp.read(file.buffer);
      const srcRatio = img.width / img.height;
      const targetRatio = rw / rh;

      let cropW = img.width;
      let cropH = img.height;
      if (srcRatio > targetRatio) {
        cropW = Math.max(1, Math.round(img.height * targetRatio));
      } else {
        cropH = Math.max(1, Math.round(img.width / targetRatio));
      }
      const x = Math.max(0, Math.floor((img.width - cropW) / 2));
      const y = Math.max(0, Math.floor((img.height - cropH) / 2));

      img.crop({ x, y, w: cropW, h: cropH });
      const outBuf = await img.getBuffer('image/png');
      const base = sanitizeFilename(path.parse(file.originalname).name, 'cropped');
      res.json({
        filename: `${base}-${ratio.replace(':', 'x')}.png`,
        mimeType: 'image/png',
        base64: outBuf.toString('base64'),
        meta: { ratio, width: img.width, height: img.height, sizeBytes: outBuf.length },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to crop this image.', 400, req);
    }
  });

  // 20. Dominant Color Palette Extractor
  app.post('/api/tools/color-palette', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload an image to sample colors.');
      verifyUploadedFileSignature(file.buffer, 'image');

      const img = await Jimp.read(file.buffer);
      img.resize({ w: Math.min(96, img.width) });
      const data = img.bitmap.data;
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
        .map((c) => {
          const hex =
            '#' +
            [c.r, c.g, c.b]
              .map((v) => v.toString(16).padStart(2, '0').toUpperCase())
              .join('');
          const pct = sampled > 0 ? Math.round((c.count / sampled) * 100) : 0;
          return `${hex} (${pct}%)`;
        });

      const cssVars = sorted
        .map((entry, idx) => `--palette-${idx + 1}: ${entry.split(' ')[0]};`)
        .join('\n');

      res.json({
        filename: 'palette-tokens.css',
        mimeType: 'text/css',
        text: `${cssVars}\n\n/* Breakdown:\n${sorted.join('\n')}\n*/`,
        meta: { swatchCount: sorted.length, width: img.width, height: img.height },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to sample colors from this image.', 400, req);
    }
  });

  // 21. AI Translator
  app.post('/api/tools/ai-translator', aiLimiter.middleware(), async (req, res) => {
    try {
      const text = assertPlainString(req.body?.text, 'Text to translate', { min: 1, max: 30000 });
      const targetLanguage = assertPlainString(req.body?.targetLanguage || 'Spanish', 'Target language', {
        min: 2,
        max: 48,
      });

      const ai = getGeminiClient();
      const out = await runGeminiText(
        ai,
        `Translate the following text accurately into ${targetLanguage}, preserving formatting, headings, and natural tone. Return ONLY the translated text.\n\n${text}`
      );
      res.json({
        filename: `translated-${sanitizeFilename(targetLanguage, 'out')}.txt`,
        mimeType: 'text/plain',
        text: out,
        meta: { targetLanguage, chars: out.length },
      });
    } catch (err) {
      sendSafeError(res, err, 'Translation service is temporarily unavailable. Please try again.', 503, req);
    }
  });

  // 22. AI Rewriter & Grammar Polish
  app.post('/api/tools/ai-rewriter', aiLimiter.middleware(), async (req, res) => {
    try {
      const text = assertPlainString(req.body?.text, 'Draft text', { min: 1, max: 30000 });
      const tone = assertPlainString(req.body?.tone || 'Executive & Crisp', 'Target tone', {
        min: 2,
        max: 60,
      });
      const ai = getGeminiClient();
      const out = await runGeminiText(
        ai,
        `Rewrite and polish the following text in a ${tone} tone. Fix grammar, tighten pacing, keep exact factual meaning, and return only the improved text:\n\n${text}`
      );
      res.json({
        filename: 'rewritten-draft.txt',
        mimeType: 'text/plain',
        text: out,
        meta: { tone, words: out.split(/\s+/).filter(Boolean).length },
      });
    } catch (err) {
      sendSafeError(res, err, 'Rewriter service is temporarily unavailable. Please try again.', 503, req);
    }
  });

  // 23. Resize Image
  app.post('/api/tools/image-resize', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload an image to resize.');
      verifyUploadedFileSignature(file.buffer, 'image');

      const img = await Jimp.read(file.buffer);
      const scalePct = assertNumberInRange(req.body.scalePercent, 'Scale %', 0, 400, 0);
      const lockAspect = String(req.body.lockAspect ?? 'true') !== 'false';
      const reqW = assertNumberInRange(req.body.width, 'Width', 0, 4096, 0);
      const reqH = assertNumberInRange(req.body.height, 'Height', 0, 4096, 0);

      let outW = img.width;
      let outH = img.height;

      if (scalePct > 0) {
        const factor = Math.min(4, Math.max(0.05, scalePct / 100));
        outW = Math.min(4096, Math.max(1, Math.round(img.width * factor)));
        outH = Math.min(4096, Math.max(1, Math.round(img.height * factor)));
      } else if (reqW > 0 || reqH > 0) {
        if (lockAspect) {
          if (reqW > 0) {
            outW = Math.min(4096, Math.max(1, Math.round(reqW)));
            outH = Math.min(4096, Math.max(1, Math.round((outW * img.height) / img.width)));
          } else {
            outH = Math.min(4096, Math.max(1, Math.round(reqH)));
            outW = Math.min(4096, Math.max(1, Math.round((outH * img.width) / img.height)));
          }
        } else {
          outW = Math.min(4096, Math.max(1, Math.round(reqW || img.width)));
          outH = Math.min(4096, Math.max(1, Math.round(reqH || img.height)));
        }
      }

      img.resize({ w: outW, h: outH });
      const outBuf = await img.getBuffer('image/png');
      const base = sanitizeFilename(path.parse(file.originalname).name, 'image');
      res.json({
        filename: `${base}-${outW}x${outH}.png`,
        mimeType: 'image/png',
        base64: outBuf.toString('base64'),
        meta: { width: outW, height: outH, sizeBytes: outBuf.length },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to resize this image.', 400, req);
    }
  });

  // 24. Black & White
  app.post('/api/tools/image-grayscale', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload an image to convert to Black & White.');
      verifyUploadedFileSignature(file.buffer, 'image');

      const contrast = assertNumberInRange(req.body.contrast, 'Contrast', -0.4, 0.6, 0);
      const img = await Jimp.read(file.buffer);
      grayscaleBitmapRgba(img.bitmap.data, contrast);
      const outBuf = await img.getBuffer('image/png');
      const base = sanitizeFilename(path.parse(file.originalname).name, 'image');
      res.json({
        filename: `${base}-mono.png`,
        mimeType: 'image/png',
        base64: outBuf.toString('base64'),
        meta: { width: img.width, height: img.height, contrast, sizeBytes: outBuf.length },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to convert image to monochrome.', 400, req);
    }
  });

  // 25. Gaussian Blur Image
  app.post('/api/tools/image-blur', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload an image to blur.');
      verifyUploadedFileSignature(file.buffer, 'image');

      const radius = Math.round(assertNumberInRange(req.body.radius, 'Blur radius', 1, 20, 6));
      const img = await Jimp.read(file.buffer);
      boxBlurBitmapRgba(img.bitmap.data, img.width, img.height, radius);
      const outBuf = await img.getBuffer('image/png');
      const base = sanitizeFilename(path.parse(file.originalname).name, 'image');
      res.json({
        filename: `${base}-blurred.png`,
        mimeType: 'image/png',
        base64: outBuf.toString('base64'),
        meta: { width: img.width, height: img.height, radius, sizeBytes: outBuf.length },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to blur this image.', 400, req);
    }
  });

  // 26. Pixelate Image
  app.post('/api/tools/image-pixelate', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload an image to pixelate.');
      verifyUploadedFileSignature(file.buffer, 'image');

      const blockSize = Math.round(assertNumberInRange(req.body.blockSize, 'Block size', 4, 40, 12));
      const img = await Jimp.read(file.buffer);
      pixelateBitmapRgba(img.bitmap.data, img.width, img.height, blockSize);
      const outBuf = await img.getBuffer('image/png');
      const base = sanitizeFilename(path.parse(file.originalname).name, 'image');
      res.json({
        filename: `${base}-pixelated.png`,
        mimeType: 'image/png',
        base64: outBuf.toString('base64'),
        meta: { width: img.width, height: img.height, blockSize, sizeBytes: outBuf.length },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to pixelate this image.', 400, req);
    }
  });

  // 27. Upscale & Sharpen Image
  app.post('/api/tools/image-sharpen', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload an image to upscale & sharpen.');
      verifyUploadedFileSignature(file.buffer, 'image');

      const scale = assertNumberInRange(req.body.scale, 'Scale multiplier', 1, 2, 1.5);
      const img = await Jimp.read(file.buffer);
      if (scale > 1) {
        const w = Math.min(4096, Math.round(img.width * scale));
        const h = Math.min(4096, Math.round(img.height * scale));
        img.resize({ w, h });
      }
      sharpenBitmapRgba(img.bitmap.data, img.width, img.height);
      const outBuf = await img.getBuffer('image/png');
      const base = sanitizeFilename(path.parse(file.originalname).name, 'image');
      res.json({
        filename: `${base}-sharpened.png`,
        mimeType: 'image/png',
        base64: outBuf.toString('base64'),
        meta: { width: img.width, height: img.height, scale, sizeBytes: outBuf.length },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to upscale and sharpen this image.', 400, req);
    }
  });

  // 28. Invert Image Colors
  app.post('/api/tools/image-invert', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload an image to invert.');
      verifyUploadedFileSignature(file.buffer, 'image');

      const img = await Jimp.read(file.buffer);
      invertBitmapRgba(img.bitmap.data);
      const outBuf = await img.getBuffer('image/png');
      const base = sanitizeFilename(path.parse(file.originalname).name, 'image');
      res.json({
        filename: `${base}-inverted.png`,
        mimeType: 'image/png',
        base64: outBuf.toString('base64'),
        meta: { width: img.width, height: img.height, sizeBytes: outBuf.length },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to invert image colors.', 400, req);
    }
  });

  // 29. Image EXIF & Info Strip
  app.post('/api/tools/image-metadata', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) throw new ClientValidationError('Please upload an image to inspect.');
      verifyUploadedFileSignature(file.buffer, 'image');

      const strip = String(req.body.strip ?? 'true') !== 'false';
      const img = await Jimp.read(file.buffer);
      const megapixels = Number(((img.width * img.height) / 1_000_000).toFixed(2));
      const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
      const d = gcd(img.width, img.height);
      const aspectRatio = `${Math.round(img.width / d)}:${Math.round(img.height / d)}`;

      const safeOrigName = sanitizeFilename(file.originalname, 'image');
      const sig = detectImageSignature(file.buffer) || 'raster';
      const reportLines = [
        `File: ${safeOrigName}`,
        `Detected Format: ${sig.toUpperCase()}`,
        `Original Size: ${file.buffer.length} bytes`,
        `Dimensions: ${img.width} × ${img.height} px (${megapixels} MP)`,
        `Exact Ratio: ${aspectRatio}`,
        `EXIF / Metadata Strip: ${strip ? 'Clean PNG re-encoded (0 EXIF tags)' : 'Inspect only'}`,
      ];

      if (strip) {
        const outBuf = await img.getBuffer('image/png');
        const base = sanitizeFilename(path.parse(file.originalname).name, 'image');
        res.json({
          filename: `${base}-clean.png`,
          mimeType: 'image/png',
          base64: outBuf.toString('base64'),
          text: reportLines.join('\n'),
          meta: {
            width: img.width,
            height: img.height,
            megapixels,
            aspectRatio,
            sizeBytes: outBuf.length,
          },
        });
        return;
      }

      res.json({
        filename: `${sanitizeFilename(path.parse(file.originalname).name, 'image')}-info.txt`,
        mimeType: 'text/plain',
        text: reportLines.join('\n'),
        meta: { width: img.width, height: img.height, megapixels, aspectRatio },
      });
    } catch (err) {
      sendSafeError(res, err, 'Unable to audit image metadata.', 400, req);
    }
  });

  // Contact / Feature Request intake
  app.post('/api/contact', contactLimiter.middleware(), (req, res) => {
    try {
      const name = assertPlainString(req.body?.name, 'Name', { min: 2, max: 80 });
      const email = assertEmail(req.body?.email);
      const topic = assertEnum(
        req.body?.topic,
        [
          'New tool or format request',
          'Batch size & API integration',
          'Bug report',
          'General inquiry',
        ] as const,
        'General inquiry',
        'Topic'
      );
      const message = assertPlainString(req.body?.message, 'Message', { min: 10, max: 2000 });

      void name;
      void email;
      void message;

      res.json({
        ok: true,
        id: `tw_${Date.now().toString(36)}`,
        receivedAt: new Date().toISOString(),
        topic,
      });
    } catch (err) {
      sendSafeError(res, err, 'Please check your contact form fields and try again.', 400, req);
    }
  });

  // Catch unmatched /api/* endpoints so API routes never fall through to SPA HTML fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Requested API endpoint was not found.' });
  });

  // Fallback Express error handler (catches Multer & malformed JSON body errors cleanly with generic safe errors)
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      recordSecurityEvent({
        type: 'invalid_upload',
        ip: getClientIp(req),
        path: req.path,
        detail: `Multer limit error: ${err.code}`,
      });
      const msg =
        err.code === 'LIMIT_FILE_SIZE'
          ? 'Uploaded file exceeds the 25 MB maximum size.'
          : err.code === 'LIMIT_FILE_COUNT'
            ? 'Too many files uploaded in a single request.'
            : 'Invalid file upload request.';
      res.status(400).json({ error: msg });
      return;
    }
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    if (err instanceof ClientValidationError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    sendSafeError(res, err, 'An unexpected error occurred. Please try again.', 500, req);
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { dotfiles: 'deny', etag: true, maxAge: '1h' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Pico Tools server listening on http://localhost:${port}`);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  startServer();
}
