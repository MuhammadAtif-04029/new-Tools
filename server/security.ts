import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';

export class ClientValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'ClientValidationError';
    this.status = status;
  }
}

export interface SecurityEvent {
  at: string;
  type:
    | 'rate_limit'
    | 'login_lockout'
    | 'csrf_blocked'
    | 'cors_blocked'
    | 'invalid_upload'
    | 'path_traversal_blocked'
    | 'xss_sanitized'
    | 'auth_failure'
    | 'server_error';
  ip: string;
  path: string;
  detail: string;
}

const securityEvents: SecurityEvent[] = [];
const MAX_SECURITY_EVENTS = 200;

export function recordSecurityEvent(event: Omit<SecurityEvent, 'at'>) {
  const entry: SecurityEvent = {
    at: new Date().toISOString(),
    ...event,
  };
  securityEvents.push(entry);
  if (securityEvents.length > MAX_SECURITY_EVENTS) {
    securityEvents.shift();
  }
}

export function getRecentSecurityEventCount(): number {
  return securityEvents.length;
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim().slice(0, 64);
  }
  return (req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

// Generic safe error responder — never leaks internal stack traces or third-party SDK secrets
export function sendSafeError(
  res: Response,
  err: unknown,
  fallbackMessage = 'Request could not be processed. Please check your input and try again.',
  fallbackStatus = 400,
  req?: Request
) {
  if (err instanceof ClientValidationError) {
    res.status(err.status).json({ error: err.message });
    return;
  }

  const ip = req ? getClientIp(req) : 'internal';
  const reqPath = req?.path || 'unknown';
  const rawMessage = err instanceof Error ? err.message : String(err);
  const redacted = rawMessage.replace(/(AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z]{16,})/g, '[REDACTED]');

  if (fallbackStatus >= 500) {
    console.error(`[picotools:error] ${reqPath}: ${redacted}`);
    recordSecurityEvent({
      type: 'server_error',
      ip,
      path: reqPath,
      detail: 'Unhandled internal route error (masked from client)',
    });
  }

  res.status(fallbackStatus).json({ error: fallbackMessage });
}

// Input validators (strict type checks block JSON object/NoSQL operator injection)
export function assertPlainString(
  value: unknown,
  label: string,
  opts: { min?: number; max?: number; trim?: boolean; allowEmpty?: boolean } = {}
): string {
  if (value === undefined || value === null) {
    if (opts.allowEmpty) return '';
    throw new ClientValidationError(`${label} is required.`);
  }
  if (typeof value !== 'string') {
    throw new ClientValidationError(`${label} must be valid text.`);
  }
  const out = opts.trim === false ? value : value.trim();
  if (!opts.allowEmpty && opts.min && out.length < opts.min) {
    throw new ClientValidationError(`${label} must be at least ${opts.min} characters.`);
  }
  if (opts.max && out.length > opts.max) {
    throw new ClientValidationError(`${label} exceeds the ${opts.max} character limit.`);
  }
  return out;
}

export function assertNumberInRange(
  value: unknown,
  label: string,
  min: number,
  max: number,
  fallback: number
): number {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'number' && typeof value !== 'string') {
    throw new ClientValidationError(`${label} must be a valid number.`);
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw new ClientValidationError(`${label} must be a finite number.`);
  }
  return Math.min(max, Math.max(min, num));
}

export function assertEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
  label = 'Option'
): T {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'string') {
    throw new ClientValidationError(`${label} is invalid.`);
  }
  const trimmed = value.trim() as T;
  if (!allowed.includes(trimmed)) {
    throw new ClientValidationError(`${label} is not supported.`);
  }
  return trimmed;
}

export function assertHexColor(value: unknown, fallback = '#D01C35'): string {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'string') {
    throw new ClientValidationError('Color must be a valid hex string.');
  }
  const clean = value.trim();
  if (/^#[0-9a-fA-F]{3}$/.test(clean)) {
    return (
      '#' +
      clean
        .slice(1)
        .split('')
        .map((c) => c + c)
        .join('')
        .toUpperCase()
    );
  }
  if (!/^#[0-9a-fA-F]{6}$/.test(clean)) {
    throw new ClientValidationError('Color must match #RRGGBB format.');
  }
  return clean.toUpperCase();
}

export function assertEmail(value: unknown): string {
  const email = assertPlainString(value, 'Email address', { min: 5, max: 160 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || /[\r\n]/.test(email)) {
    throw new ClientValidationError('Please enter a valid email address.');
  }
  return email;
}

// Magic-byte verification so uploaded files cannot spoof MIME/extensions
export type ExpectedUploadKind = 'pdf' | 'image' | 'zip' | 'text';

export function detectImageSignature(
  buf: Buffer
): 'png' | 'jpeg' | 'gif' | 'bmp' | 'tiff' | 'webp' | null {
  if (buf.length < 4) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'png';
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpeg';
  }
  if (
    buf.length >= 6 &&
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38
  ) {
    return 'gif';
  }
  if (buf[0] === 0x42 && buf[1] === 0x4d) {
    return 'bmp';
  }
  if (
    (buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
    (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a)
  ) {
    return 'tiff';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

export function verifyUploadedFileSignature(
  buf: Buffer,
  expected: ExpectedUploadKind,
  opts?: { allowWebp?: boolean }
) {
  if (!buf || buf.length === 0) {
    throw new ClientValidationError('Uploaded file is empty.');
  }
  if (expected === 'pdf') {
    const header = buf.subarray(0, Math.min(buf.length, 1024)).toString('latin1');
    if (!header.includes('%PDF-')) {
      throw new ClientValidationError('Uploaded file is not a valid PDF document.');
    }
    return;
  }
  if (expected === 'zip') {
    const isZip =
      buf.length >= 4 &&
      buf[0] === 0x50 &&
      buf[1] === 0x4b &&
      (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07);
    if (!isZip) {
      throw new ClientValidationError('Uploaded file is not a valid ZIP archive.');
    }
    return;
  }
  if (expected === 'image') {
    const sig = detectImageSignature(buf);
    if (!sig) {
      throw new ClientValidationError('Uploaded file is not a supported raster image (PNG, JPG, GIF, BMP, TIFF).');
    }
    if (sig === 'webp' && !opts?.allowWebp) {
      throw new ClientValidationError(
        'Please use the WebP Converter tool for WebP files, or upload PNG/JPG/BMP/TIFF/GIF.'
      );
    }
    return;
  }
  if (expected === 'text') {
    // Reject NUL bytes / binary executables uploaded as text/CSV
    const sample = buf.subarray(0, Math.min(buf.length, 4096));
    for (let i = 0; i < sample.length; i++) {
      if (sample[i] === 0) {
        throw new ClientValidationError('Binary files cannot be uploaded to text endpoints.');
      }
    }
  }
}

// Zip-Slip & path safety check for archive extraction
export function assertSafeArchiveEntryPath(entryName: string): string {
  const normalized = entryName.replace(/\\/g, '/').trim();
  if (
    !normalized ||
    normalized.startsWith('/') ||
    /^[a-zA-Z]:/.test(normalized) ||
    normalized.split('/').some((seg) => seg === '..' || seg === '.')
  ) {
    throw new ClientValidationError('Archive entry path is invalid or unsafe.');
  }
  return normalized;
}

// Sanitize rendered Markdown/HTML export to eliminate XSS vectors
export function sanitizeExportHtml(html: string): string {
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<(iframe|object|embed|form|meta|base|link|svg|math)\b[^>]*>.*?<\/\1>/gis, '')
    .replace(/<(iframe|object|embed|meta|base|link)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\b(href|src|action|formaction)\s*=\s*(["'])\s*(?:javascript|vbscript|data:text\/html)[^"']*\2/gi, '$1="#"')
    .replace(/\b(href|src|action|formaction)\s*=\s*(?:javascript|vbscript):[^\s>]*/gi, '$1="#"');
}

// Sliding-window Rate Limiter
export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  message: string;
}

export class SlidingWindowRateLimiter {
  private hits = new Map<string, number[]>();
  private opts: RateLimiterOptions;

  constructor(opts: RateLimiterOptions) {
    this.opts = opts;
  }

  check(key: string, now = Date.now()): { allowed: boolean; retryAfterSec: number; remaining: number } {
    const cutoff = now - this.opts.windowMs;
    const prev = (this.hits.get(key) || []).filter((ts) => ts > cutoff);
    if (prev.length >= this.opts.maxRequests) {
      const oldest = prev[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.opts.windowMs - now) / 1000));
      this.hits.set(key, prev);
      return { allowed: false, retryAfterSec, remaining: 0 };
    }
    prev.push(now);
    this.hits.set(key, prev);
    if (this.hits.size > 5000) {
      for (const [k, list] of this.hits.entries()) {
        if (list.every((ts) => ts <= cutoff)) this.hits.delete(k);
      }
    }
    return {
      allowed: true,
      retryAfterSec: 0,
      remaining: Math.max(0, this.opts.maxRequests - prev.length),
    };
  }

  middleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      const key = getClientIp(req);
      const result = this.check(key);
      res.setHeader('X-RateLimit-Limit', String(this.opts.maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(result.remaining));
      if (!result.allowed) {
        res.setHeader('Retry-After', String(result.retryAfterSec));
        recordSecurityEvent({
          type: 'rate_limit',
          ip: key,
          path: req.path,
          detail: `Exceeded ${this.opts.maxRequests} req/${Math.round(this.opts.windowMs / 1000)}s`,
        });
        res.status(429).json({ error: this.opts.message });
        return;
      }
      next();
    };
  }
}

// Login brute-force protection (tracks failed login attempts per IP & per email)
export class LoginAttemptGuard {
  private failures = new Map<string, { count: number; firstAt: number; lockedUntil: number }>();
  private maxFailures: number;
  private windowMs: number;
  private lockoutMs: number;

  constructor(maxFailures = 5, windowMs = 15 * 60 * 1000, lockoutMs = 15 * 60 * 1000) {
    this.maxFailures = maxFailures;
    this.windowMs = windowMs;
    this.lockoutMs = lockoutMs;
  }

  private keys(ip: string, email: string): string[] {
    return [`ip:${ip}`, `acct:${email.toLowerCase().trim()}`];
  }

  isLocked(ip: string, email: string, now = Date.now()): { locked: boolean; retryAfterSec: number } {
    let maxRetry = 0;
    for (const key of this.keys(ip, email)) {
      const rec = this.failures.get(key);
      if (!rec) continue;
      if (rec.lockedUntil > now) {
        maxRetry = Math.max(maxRetry, Math.ceil((rec.lockedUntil - now) / 1000));
      } else if (now - rec.firstAt > this.windowMs) {
        this.failures.delete(key);
      }
    }
    return { locked: maxRetry > 0, retryAfterSec: maxRetry };
  }

  recordFailure(ip: string, email: string, now = Date.now()): { lockedNow: boolean; retryAfterSec: number } {
    let lockedNow = false;
    let retryAfterSec = 0;
    for (const key of this.keys(ip, email)) {
      const prev = this.failures.get(key);
      let rec =
        !prev || now - prev.firstAt > this.windowMs
          ? { count: 0, firstAt: now, lockedUntil: 0 }
          : { ...prev };
      rec.count += 1;
      if (rec.count >= this.maxFailures) {
        rec.lockedUntil = now + this.lockoutMs;
        lockedNow = true;
        retryAfterSec = Math.ceil(this.lockoutMs / 1000);
      }
      this.failures.set(key, rec);
    }
    return { lockedNow, retryAfterSec };
  }

  clearSuccess(ip: string, email: string) {
    this.failures.delete(`acct:${email.toLowerCase().trim()}`);
    this.failures.delete(`ip:${ip}`);
  }
}

// Security headers, CORS allowlist, CSRF verification, and sensitive file blocking
export function getAllowedOrigins(req: Request): Set<string> {
  const allowed = new Set<string>();
  const rawHosts = [req.get('x-forwarded-host'), req.get('host')].filter(Boolean) as string[];
  const rawProtos = (req.get('x-forwarded-proto') || (req.secure ? 'https' : 'http'))
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  for (const hostHeader of rawHosts) {
    for (const host of hostHeader.split(',').map((h) => h.trim()).filter(Boolean)) {
      for (const proto of rawProtos) {
        allowed.add(`${proto}://${host}`);
      }
      allowed.add(`https://${host}`);
      allowed.add(`http://${host}`);
    }
  }

  const appUrl = process.env.APP_URL;
  if (appUrl && appUrl !== 'MY_APP_URL') {
    try {
      allowed.add(new URL(appUrl).origin);
    } catch {
      // ignore invalid env URL
    }
  }
  return allowed;
}

export function securityHeadersMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    // Allow Firebase Google sign-in popups while keeping opener isolation
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    // Content-Security-Policy tuned for Vite/React, Three.js WebGL, canvas blob/data downloads, and Firebase Auth
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline' https://apis.google.com https://www.googletagmanager.com",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https://*.googleusercontent.com https://www.gstatic.com",
        "font-src 'self' data:",
        "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com wss://*.firebaseio.com https://www.google-analytics.com",
        "frame-src 'self' https://picotools-1909b.firebaseapp.com https://accounts.google.com",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'self' https://*.ai.studio https://aistudio.google.com https://*.google.com https://*.googleusercontent.com",
      ].join('; ')
    );

    const proto = req.get('x-forwarded-proto') || (req.secure ? 'https' : 'http');
    if (proto === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    // Explicit CORS allowlist on API routes (never wildcard *)
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
      const origin = req.get('origin');
      const allowed = getAllowedOrigins(req);
      if (origin) {
        if (allowed.has(origin)) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Access-Control-Allow-Credentials', 'true');
          res.setHeader('Vary', 'Origin');
        } else {
          recordSecurityEvent({
            type: 'cors_blocked',
            ip: getClientIp(req),
            path: req.path,
            detail: `Rejected disallowed CORS origin`,
          });
          res.status(403).json({ error: 'Cross-origin request denied.' });
          return;
        }
      }
      if (req.method === 'OPTIONS') {
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With');
        res.status(204).end();
        return;
      }
    }

    next();
  };
}

// Block requests to dotfiles (.env, .git) or server source/config files
const BLOCKED_PATH_PREFIXES = [
  '/.env',
  '/.git',
  '/server',
  '/package.json',
  '/package-lock.json',
  '/bun.lock',
  '/tsconfig.json',
  '/firestore.rules',
  '/vite.config',
  '/vercel.json',
];

export function sensitiveFilesGuardMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    const lower = req.path.toLowerCase();
    if (
      lower.includes('..') ||
      BLOCKED_PATH_PREFIXES.some((prefix) => lower === prefix || lower.startsWith(`${prefix}/`) || lower.startsWith(`${prefix}.`))
    ) {
      recordSecurityEvent({
        type: 'path_traversal_blocked',
        ip: getClientIp(req),
        path: req.path,
        detail: 'Blocked request for dotfile/config/server source path',
      });
      res.status(404).json({ error: 'Not found.' });
      return;
    }
    next();
  };
}

// CSRF defense for cookie-authenticated / state-changing API requests
export function csrfOriginMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api/')) {
      next();
      return;
    }
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      next();
      return;
    }
    const origin = req.get('origin');
    const referer = req.get('referer');
    const allowed = getAllowedOrigins(req);

    if (origin && !allowed.has(origin)) {
      recordSecurityEvent({
        type: 'csrf_blocked',
        ip: getClientIp(req),
        path: req.path,
        detail: 'POST origin mismatch',
      });
      res.status(403).json({ error: 'Request origin is not permitted.' });
      return;
    }

    if (!origin && referer) {
      try {
        const refOrigin = new URL(referer).origin;
        if (!allowed.has(refOrigin)) {
          recordSecurityEvent({
            type: 'csrf_blocked',
            ip: getClientIp(req),
            path: req.path,
            detail: 'POST referer mismatch',
          });
          res.status(403).json({ error: 'Request referer is not permitted.' });
          return;
        }
      } catch {
        res.status(403).json({ error: 'Invalid request referer.' });
        return;
      }
    }
    next();
  };
}

export function hashConstantTime(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
