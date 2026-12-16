import crypto from 'crypto';
import type { Request, Response } from 'express';
import {
  ClientValidationError,
  assertEmail,
  assertPlainString,
  hashConstantTime,
} from './security.js';

export interface ServerUserRecord {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string; // format: scrypt$N$r$p$saltHex$hashHex
  role: 'user';
  favorites: string[];
  recentRuns: Array<{ toolId: string; brand: string; at: string }>;
  createdAt: string;
}

export interface PublicUserAccount {
  uid: string;
  email: string;
  displayName: string;
  role: 'user';
  favorites: string[];
  recentRuns: Array<{ toolId: string; brand: string; at: string }>;
}

const SESSION_COOKIE_NAME = 'pico_session';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

const RUNTIME_SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

export function validatePasswordStrength(password: unknown): string {
  const pw = assertPlainString(password, 'Password', { min: 8, max: 128, trim: false });
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) {
    throw new ClientValidationError(
      'Password must be at least 8 characters and include both letters and numbers.'
    );
  }
  return pw;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto
    .scryptSync(password, salt, SCRYPT_KEYLEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P })
    .toString('hex');
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expectedHex = parts[5];
  if (!N || !r || !p || !salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, { N, r, p });
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export interface SessionPayload {
  sid: string;
  uid: string;
  role: 'user';
  exp: number;
}

export function signSessionToken(payload: SessionPayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', RUNTIME_SESSION_SECRET)
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

export function verifySessionToken(
  token: string,
  revokedIds: Set<string>,
  now = Date.now()
): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const body = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!body || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', RUNTIME_SESSION_SECRET)
    .update(body)
    .digest('base64url');

  if (!hashConstantTime(sig, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (
      !parsed ||
      typeof parsed.sid !== 'string' ||
      typeof parsed.uid !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp <= now) return null;
    if (revokedIds.has(parsed.sid)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const proto = req.get('x-forwarded-proto');
  return Boolean(req.secure || (proto && proto.split(',')[0].trim() === 'https'));
}

export function setSessionCookie(req: Request, res: Response, token: string) {
  const secure = isHttpsRequest(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    attrs.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(req: Request, res: Response) {
  const secure = isHttpsRequest(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    attrs.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export class ServerAuthStore {
  private usersByEmail = new Map<string, ServerUserRecord>();
  private usersById = new Map<string, ServerUserRecord>();
  private revokedSessions = new Set<string>();

  register(input: { name: unknown; email: unknown; password: unknown }): {
    user: PublicUserAccount;
    token: string;
  } {
    const displayName = assertPlainString(input.name, 'Full name', { min: 2, max: 80 });
    const email = assertEmail(input.email);
    const password = validatePasswordStrength(input.password);

    if (this.usersByEmail.has(email)) {
      // Return generic registration conflict without leaking account internals
      throw new ClientValidationError('Unable to complete registration with those details.', 409);
    }

    const id = `usr_${crypto.randomUUID()}`;
    const record: ServerUserRecord = {
      id,
      email,
      displayName,
      passwordHash: hashPassword(password),
      role: 'user',
      favorites: [],
      recentRuns: [],
      createdAt: new Date().toISOString(),
    };
    this.usersByEmail.set(email, record);
    this.usersById.set(id, record);

    const token = this.issueToken(record);
    return { user: this.toPublic(record), token };
  }

  authenticate(input: { email: unknown; password: unknown }): {
    user: PublicUserAccount;
    token: string;
  } | null {
    const email = assertEmail(input.email);
    const password = assertPlainString(input.password, 'Password', {
      min: 1,
      max: 128,
      trim: false,
    });

    const record = this.usersByEmail.get(email);
    if (!record) {
      // Equalize timing slightly by running a dummy scrypt verification
      verifyPassword(
        password,
        'scrypt$16384$8$1$00112233445566778899aabbccddeeff$' + '00'.repeat(64)
      );
      return null;
    }

    if (!verifyPassword(password, record.passwordHash)) {
      return null;
    }

    const token = this.issueToken(record);
    return { user: this.toPublic(record), token };
  }

  getSessionUser(req: Request): { user: PublicUserAccount; session: SessionPayload } | null {
    const cookies = parseCookies(req.headers.cookie);
    const rawCookieToken = cookies[SESSION_COOKIE_NAME];
    const authHeader = req.get('authorization');
    const bearer =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const token = rawCookieToken || bearer;
    const payload = verifySessionToken(token, this.revokedSessions);
    if (!payload) return null;

    const record = this.usersById.get(payload.uid);
    if (!record) return null;
    return { user: this.toPublic(record), session: payload };
  }

  revokeRequestSession(req: Request) {
    const found = this.getSessionUser(req);
    if (found) {
      this.revokedSessions.add(found.session.sid);
    }
  }

  updatePreferences(
    uid: string,
    input: {
      favorites?: unknown;
      recentRuns?: unknown;
    }
  ): PublicUserAccount | null {
    const record = this.usersById.get(uid);
    if (!record) return null;

    if (input.favorites !== undefined) {
      if (!Array.isArray(input.favorites)) {
        throw new ClientValidationError('Favorites must be a list of tool IDs.');
      }
      record.favorites = input.favorites
        .filter((x): x is string => typeof x === 'string' && /^[a-z0-9-]{2,48}$/.test(x))
        .slice(0, 60);
    }

    if (input.recentRuns !== undefined) {
      if (!Array.isArray(input.recentRuns)) {
        throw new ClientValidationError('Recent runs must be a list.');
      }
      record.recentRuns = input.recentRuns
        .filter(
          (item): item is { toolId: string; brand: string; at: string } =>
            Boolean(item) &&
            typeof item === 'object' &&
            typeof (item as { toolId?: unknown }).toolId === 'string' &&
            typeof (item as { brand?: unknown }).brand === 'string' &&
            typeof (item as { at?: unknown }).at === 'string'
        )
        .slice(0, 8)
        .map((item) => ({
          toolId: item.toolId.slice(0, 48),
          brand: item.brand.slice(0, 64),
          at: item.at.slice(0, 40),
        }));
    }

    return this.toPublic(record);
  }

  private issueToken(record: ServerUserRecord): string {
    return signSessionToken({
      sid: crypto.randomUUID(),
      uid: record.id,
      role: record.role,
      exp: Date.now() + SESSION_TTL_MS,
    });
  }

  private toPublic(record: ServerUserRecord): PublicUserAccount {
    return {
      uid: record.id,
      email: record.email,
      displayName: record.displayName,
      role: record.role,
      favorites: [...record.favorites],
      recentRuns: [...record.recentRuns],
    };
  }
}
