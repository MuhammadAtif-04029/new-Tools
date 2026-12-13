import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Jimp } from 'jimp';
import { createApp } from '../server';
import {
  LoginAttemptGuard,
  SlidingWindowRateLimiter,
  assertPlainString,
  assertSafeArchiveEntryPath,
  detectImageSignature,
  sanitizeExportHtml,
  verifyUploadedFileSignature,
} from './security';
import { hashPassword, validatePasswordStrength, verifyPassword } from './authStore';
import { buildIcoFromPngBytes, sanitizeSvgMarkup } from '../src/lib/clientImageTools';

async function startTestServer() {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test('hashPassword encrypts passwords with unique scrypt salts and verifies safely', () => {
  const hashA = hashPassword('PicoPass2026');
  const hashB = hashPassword('PicoPass2026');
  assert.ok(hashA.startsWith('scrypt$16384$8$1$'));
  assert.notEqual(hashA, hashB);
  assert.notEqual(hashA, 'PicoPass2026');
  assert.equal(verifyPassword('PicoPass2026', hashA), true);
  assert.equal(verifyPassword('WrongPass2026', hashA), false);

  assert.throws(() => validatePasswordStrength('short1'), /at least 8 characters/);
  assert.throws(() => validatePasswordStrength('onlyletters'), /letters and numbers/);
  assert.equal(validatePasswordStrength('SecurePass9'), 'SecurePass9');
});

test('LoginAttemptGuard locks out repeated failures and clears after success', () => {
  const guard = new LoginAttemptGuard(5, 60_000, 60_000);
  const ip = '203.0.113.10';
  const email = 'user@picotools.io';

  for (let i = 1; i <= 4; i++) {
    const res = guard.recordFailure(ip, email, 1000 + i);
    assert.equal(res.lockedNow, false);
    assert.equal(guard.isLocked(ip, email, 1005).locked, false);
  }
  const fifth = guard.recordFailure(ip, email, 2000);
  assert.equal(fifth.lockedNow, true);
  assert.equal(guard.isLocked(ip, email, 2005).locked, true);

  guard.clearSuccess(ip, email);
  assert.equal(guard.isLocked(ip, email, 2006).locked, false);
});

test('SlidingWindowRateLimiter enforces per-window quota and calculates Retry-After', () => {
  const limiter = new SlidingWindowRateLimiter({
    windowMs: 10_000,
    maxRequests: 3,
    message: 'Too many requests',
  });
  assert.equal(limiter.check('1.2.3.4', 100).allowed, true);
  assert.equal(limiter.check('1.2.3.4', 200).allowed, true);
  assert.equal(limiter.check('1.2.3.4', 300).allowed, true);
  const fourth = limiter.check('1.2.3.4', 400);
  assert.equal(fourth.allowed, false);
  assert.ok(fourth.retryAfterSec >= 1);
});

test('verifyUploadedFileSignature blocks spoofed scripts/executables renamed as images or PDFs', () => {
  const fakePng = Buffer.from('<script>alert(1)</script>', 'utf8');
  assert.equal(detectImageSignature(fakePng), null);
  assert.throws(() => verifyUploadedFileSignature(fakePng, 'image'), /not a supported raster image/);
  assert.throws(() => verifyUploadedFileSignature(fakePng, 'pdf'), /not a valid PDF/);

  const validPdf = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj', 'utf8');
  assert.doesNotThrow(() => verifyUploadedFileSignature(validPdf, 'pdf'));

  const validPngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(detectImageSignature(validPngHeader), 'png');
  assert.doesNotThrow(() => verifyUploadedFileSignature(validPngHeader, 'image'));

  const nulBytes = Buffer.from([0x4d, 0x5a, 0x00, 0x03]);
  assert.throws(() => verifyUploadedFileSignature(nulBytes, 'text'), /Binary files/);
});

test('assertPlainString, assertSafeArchiveEntryPath, sanitizeExportHtml, and sanitizeSvgMarkup block injection/traversal', () => {
  // Block JSON operator objects
  assert.throws(() => assertPlainString({ $ne: '' }, 'Email'), /must be valid text/);

  // Zip-Slip path traversal
  assert.throws(() => assertSafeArchiveEntryPath('../../etc/passwd'), /invalid or unsafe/);
  assert.throws(() => assertSafeArchiveEntryPath('/etc/shadow'), /invalid or unsafe/);
  assert.throws(() => assertSafeArchiveEntryPath('C:\\Windows\\win.ini'), /invalid or unsafe/);
  assert.equal(assertSafeArchiveEntryPath('assets/logo.png'), 'assets/logo.png');

  // HTML export XSS sanitization
  const dirtyHtml =
    '<p>Hello</p><script>alert(1)</script><img src=x onerror="fetch(\'https://evil.test\')"><a href="javascript:alert(2)">click</a>';
  const cleanHtml = sanitizeExportHtml(dirtyHtml);
  assert.equal(cleanHtml.includes('<script'), false);
  assert.equal(/onerror/i.test(cleanHtml), false);
  assert.equal(/javascript:/i.test(cleanHtml), false);
  assert.equal(cleanHtml.includes('<p>Hello</p>'), true);

  // SVG sanitization + ICO binary header builder
  const dirtySvg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><script>alert(1)</script><rect width="16" height="16" onclick="evil()"/></svg>';
  const cleanSvg = sanitizeSvgMarkup(dirtySvg);
  assert.equal(cleanSvg.includes('<script'), false);
  assert.equal(/onclick/i.test(cleanSvg), false);

  const ico = buildIcoFromPngBytes(new Uint8Array([1, 2, 3, 4]), 32);
  assert.equal(ico[0], 0);
  assert.equal(ico[1], 0);
  assert.equal(ico[2], 1);
  assert.equal(ico[3], 0);
  assert.equal(ico[6], 32);
  assert.equal(ico.length, 22 + 4);
});

test('HTTP security integration: headers, dotfiles, auth lockout, generic errors, XSS Markdown PDF, and new image converters', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    // 1. Security headers + dotfiles guard
    const envRes = await fetch(`${baseUrl}/.env`);
    assert.equal(envRes.status, 404);
    assert.equal(envRes.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(envRes.headers.get('content-security-policy')?.includes('object-src'));
    assert.equal(envRes.headers.get('x-powered-by'), null);

    // 2. CORS cross-origin block
    const corsRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://evil-attacker.example' },
    });
    assert.equal(corsRes.status, 403);

    // 3. Server account registration -> logout -> login -> generic errors -> rate lockout
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Audit Tester',
        email: 'audit@picotools.io',
        password: 'AuditPass2026',
      }),
    });
    assert.equal(regRes.status, 201);
    const setCookie = regRes.headers.get('set-cookie') || '';
    assert.ok(setCookie.includes('pico_session='));
    assert.ok(setCookie.includes('HttpOnly'));

    const cookiePair = setCookie.split(';')[0];

    // Update preferences while signed in
    const prefRes = await fetch(`${baseUrl}/api/auth/preferences`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookiePair },
      body: JSON.stringify({ favorites: ['png-to-jpg', 'image-to-webp'] }),
    });
    assert.equal(prefRes.status, 200);

    // Logout revokes cookie session
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookiePair },
    });
    assert.equal(logoutRes.status, 200);

    const afterLogoutPref = await fetch(`${baseUrl}/api/auth/preferences`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookiePair },
      body: JSON.stringify({ favorites: ['merge-pdf'] }),
    });
    assert.equal(afterLogoutPref.status, 401);

    // Wrong password & unknown email return identical generic 401 message; 5th attempt locks with 429
    const unknownRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'missing@picotools.io', password: 'WrongPassword1' }),
    });
    assert.equal(unknownRes.status, 401);
    const unknownBody = (await unknownRes.json()) as { error: string };

    for (let i = 1; i <= 3; i++) {
      const failRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'audit@picotools.io', password: 'WrongPassword1' }),
      });
      assert.equal(failRes.status, 401);
      const failBody = (await failRes.json()) as { error: string };
      assert.equal(failBody.error, unknownBody.error);
      assert.equal(failBody.error, 'Invalid email or password.');
    }

    // Because IP key already had 1 failure from unknownRes + 3 failures above = 4, the 5th triggers 429 lockout
    const lockoutRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'audit@picotools.io', password: 'WrongPassword1' }),
    });
    assert.equal(lockoutRes.status, 429);
    assert.ok(lockoutRes.headers.get('retry-after'));

    // 4. Markdown -> HTML export strips <script> and onerror XSS vectors
    const mdRes = await fetch(`${baseUrl}/api/tools/markdown-pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        markdown: '# Title\n\n<script>alert(99)</script>\n\n<img src="x" onerror="alert(1)">',
        exportFormat: 'html',
        title: 'Clean',
      }),
    });
    assert.equal(mdRes.status, 200);
    const mdData = (await mdRes.json()) as { base64: string; htmlPreview: string };
    const decodedHtml = Buffer.from(mdData.base64, 'base64').toString('utf8');
    assert.equal(decodedHtml.includes('<script>alert(99)</script>'), false);
    assert.equal(/onerror/i.test(decodedHtml), false);
    assert.equal(mdData.htmlPreview.includes('Title'), true);

    // 5. Image conversion round-trip: PNG -> JPG -> PNG + reject spoofed image upload
    const sampleImg = new Jimp({ width: 24, height: 24, color: 0xd01c35ff });
    const pngBuf = await sampleImg.getBuffer('image/png');

    const fdPngToJpg = new FormData();
    fdPngToJpg.append('file', new File([new Uint8Array(pngBuf)], 'badge.png', { type: 'image/png' }));
    fdPngToJpg.append('quality', '85');
    const jpgOutRes = await fetch(`${baseUrl}/api/tools/png-to-jpg`, {
      method: 'POST',
      body: fdPngToJpg,
    });
    assert.equal(jpgOutRes.status, 200);
    const jpgOut = (await jpgOutRes.json()) as { filename: string; mimeType: string; base64: string };
    assert.equal(jpgOut.mimeType, 'image/jpeg');
    assert.ok(jpgOut.filename.endsWith('.jpg'));
    const decodedJpg = Buffer.from(jpgOut.base64, 'base64');
    assert.equal(detectImageSignature(decodedJpg), 'jpeg');

    const fdJpgToPng = new FormData();
    fdJpgToPng.append('file', new File([new Uint8Array(decodedJpg)], 'photo.jpg', { type: 'image/jpeg' }));
    const pngOutRes = await fetch(`${baseUrl}/api/tools/jpg-to-png`, {
      method: 'POST',
      body: fdJpgToPng,
    });
    assert.equal(pngOutRes.status, 200);
    const pngOut = (await pngOutRes.json()) as { filename: string; mimeType: string; base64: string };
    assert.equal(pngOut.mimeType, 'image/png');
    assert.ok(pngOut.filename.endsWith('.png'));
    assert.equal(detectImageSignature(Buffer.from(pngOut.base64, 'base64')), 'png');

    // Reject spoofed HTML uploaded as PNG
    const fdSpoof = new FormData();
    fdSpoof.append(
      'file',
      new File([new Uint8Array(Buffer.from('<html>bad</html>'))], 'fake.png', { type: 'image/png' })
    );
    const spoofRes = await fetch(`${baseUrl}/api/tools/png-to-jpg`, {
      method: 'POST',
      body: fdSpoof,
    });
    assert.equal(spoofRes.status, 400);
  } finally {
    await close();
  }
});
