export interface TextReadabilityStats {
  words: number;
  characters: number;
  charactersNoSpaces: number;
  sentences: number;
  paragraphs: number;
  readingMinutes: number;
  speakingMinutes: number;
  topKeywords: Array<{ word: string; count: number }>;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her',
  'was', 'one', 'our', 'out', 'has', 'his', 'how', 'its', 'may', 'new', 'now',
  'old', 'see', 'two', 'way', 'who', 'did', 'get', 'let', 'put', 'say', 'she',
  'too', 'use', 'that', 'this', 'with', 'from', 'they', 'have', 'been', 'will',
  'your', 'what', 'when', 'make', 'like', 'time', 'just', 'know', 'take', 'into',
  'year', 'some', 'them', 'than', 'then', 'look', 'only', 'come', 'over', 'also',
  'back', 'work', 'well', 'even', 'want', 'give', 'most', 'very', 'into', 'more',
]);

export function analyzeTextReadability(input: string): TextReadabilityStats {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      words: 0,
      characters: 0,
      charactersNoSpaces: 0,
      sentences: 0,
      paragraphs: 0,
      readingMinutes: 0,
      speakingMinutes: 0,
      topKeywords: [],
    };
  }

  const wordMatches = trimmed.match(/[\p{L}\p{N}'’-]+/gu) || [];
  const words = wordMatches.length;
  const characters = input.length;
  const charactersNoSpaces = input.replace(/\s/g, '').length;
  const sentences = trimmed.split(/[.!?]+(?:\s|$)/).filter((s) => s.trim().length > 0).length;
  const paragraphs = trimmed.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length;

  const freq = new Map<string, number>();
  for (const w of wordMatches) {
    const clean = w.toLowerCase().replace(/^['’-]+|['’-]+$/g, '');
    if (clean.length < 3 || STOP_WORDS.has(clean)) continue;
    freq.set(clean, (freq.get(clean) || 0) + 1);
  }
  const topKeywords = [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([word, count]) => ({ word, count }));

  return {
    words,
    characters,
    charactersNoSpaces,
    sentences: Math.max(1, sentences),
    paragraphs: Math.max(1, paragraphs),
    readingMinutes: Math.max(1, Math.ceil(words / 225)),
    speakingMinutes: Math.max(1, Math.ceil(words / 135)),
    topKeywords,
  };
}

export type TextCaseMode =
  | 'upper'
  | 'lower'
  | 'title'
  | 'sentence'
  | 'camel'
  | 'snake'
  | 'kebab'
  | 'constant';

function splitWords(str: string): string[] {
  return str
    .replace(/([\p{Ll}0-9])(\p{Lu})/gu, '$1 $2')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

export function convertTextCase(input: string, mode: TextCaseMode): string {
  switch (mode) {
    case 'upper':
      return input.toUpperCase();
    case 'lower':
      return input.toLowerCase();
    case 'title':
      return input.replace(
        /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu,
        (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
      );
    case 'sentence':
      return input
        .toLowerCase()
        .replace(/(^\s*\p{L}|[.!?]\s+\p{L})/gu, (m) => m.toUpperCase());
    case 'camel':
      return input
        .split(/\r?\n/)
        .map((line) => {
          const parts = splitWords(line);
          return parts
            .map((p, idx) =>
              idx === 0
                ? p.toLowerCase()
                : p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()
            )
            .join('');
        })
        .join('\n');
    case 'snake':
      return input
        .split(/\r?\n/)
        .map((line) => splitWords(line).map((p) => p.toLowerCase()).join('_'))
        .join('\n');
    case 'kebab':
      return input
        .split(/\r?\n/)
        .map((line) => splitWords(line).map((p) => p.toLowerCase()).join('-'))
        .join('\n');
    case 'constant':
      return input
        .split(/\r?\n/)
        .map((line) => splitWords(line).map((p) => p.toUpperCase()).join('_'))
        .join('\n');
  }
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value as Record<string, unknown>).sort()) {
      out[k] = sortKeysDeep((value as Record<string, unknown>)[k]);
    }
    return out;
  }
  return value;
}

export function formatJsonPayload(
  raw: string,
  options: { indent: number; sortKeys: boolean }
): { ok: true; output: string; keys: number } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw);
    const normalized = options.sortKeys ? sortKeysDeep(parsed) : parsed;
    const output =
      options.indent === 0
        ? JSON.stringify(normalized)
        : JSON.stringify(normalized, null, options.indent);
    const keys =
      normalized && typeof normalized === 'object' ? Object.keys(normalized).length : 0;
    return { ok: true, output, keys };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid JSON syntax.',
    };
  }
}

export function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const chunks: string[] = [];
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, Math.min(i + step, bytes.length))));
  }
  return btoa(chunks.join(''));
}

export function decodeUtf8Base64(base64: string): string {
  let clean = base64
    .replace(/^data:[^;]+;base64,/, '')
    .replace(/\s+/g, '')
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const rem = clean.length % 4;
  if (rem === 2) clean += '==';
  else if (rem === 3) clean += '=';
  else if (rem === 1) {
    throw new Error('Invalid Base64 length.');
  }
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

export interface RegexMatchItem {
  index: number;
  match: string;
  groups: string[];
}

export function runRegexTest(
  pattern: string,
  flags: string,
  text: string
): { ok: true; matches: RegexMatchItem[] } | { ok: false; error: string } {
  if (!pattern) {
    return { ok: true, matches: [] };
  }
  try {
    const cleanFlags = flags.trim();
    const normalizedFlags = cleanFlags.includes('g') ? cleanFlags : `${cleanFlags}g`;
    const re = new RegExp(pattern, normalizedFlags);
    const matches: RegexMatchItem[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      matches.push({
        index: m.index,
        match: m[0],
        groups: m.slice(1).map((g) => g ?? ''),
      });
      if (m[0] === '') re.lastIndex += 1;
      if (matches.length >= 250) break;
    }
    return { ok: true, matches };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid regular expression.',
    };
  }
}

export interface DiffLine {
  type: 'equal' | 'add' | 'remove';
  line: string;
  leftNum?: number;
  rightNum?: number;
}

export function computeLineDiff(leftText: string, rightText: string): {
  lines: DiffLine[];
  added: number;
  removed: number;
  unchanged: number;
} {
  const a = leftText.split(/\r?\n/);
  const b = rightText.split(/\r?\n/);
  const n = a.length;
  const m = b.length;

  // Trim identical prefix & suffix lines in O(N) before running LCS matrix
  let prefix = 0;
  const minLen = Math.min(n, m);
  while (prefix < minLen && a[prefix] === b[prefix]) {
    prefix++;
  }

  let suffix = 0;
  while (
    suffix < minLen - prefix &&
    a[n - 1 - suffix] === b[m - 1 - suffix]
  ) {
    suffix++;
  }

  const lines: DiffLine[] = [];
  let added = 0;
  let removed = 0;
  let unchanged = 0;

  for (let i = 0; i < prefix; i++) {
    lines.push({ type: 'equal', line: a[i], leftNum: i + 1, rightNum: i + 1 });
    unchanged++;
  }

  const midN = n - prefix - suffix;
  const midM = m - prefix - suffix;

  if (midN === 0 && midM === 0) {
    // identical inputs
  } else if (midN * midM > 400000) {
    const maxMid = Math.max(midN, midM);
    for (let i = 0; i < maxMid; i++) {
      const li = prefix + i;
      const ri = prefix + i;
      if (i < midN && i < midM && a[li] === b[ri]) {
        lines.push({ type: 'equal', line: a[li], leftNum: li + 1, rightNum: ri + 1 });
        unchanged++;
      } else {
        if (i < midN) {
          lines.push({ type: 'remove', line: a[li], leftNum: li + 1 });
          removed++;
        }
        if (i < midM) {
          lines.push({ type: 'add', line: b[ri], rightNum: ri + 1 });
          added++;
        }
      }
    }
  } else {
    const stride = midM + 1;
    const dp = new Int32Array((midN + 1) * stride);
    for (let i = midN - 1; i >= 0; i--) {
      const ai = a[prefix + i];
      const rowOff = i * stride;
      const nextRowOff = (i + 1) * stride;
      for (let j = midM - 1; j >= 0; j--) {
        dp[rowOff + j] =
          ai === b[prefix + j]
            ? 1 + dp[nextRowOff + j + 1]
            : Math.max(dp[nextRowOff + j], dp[rowOff + j + 1]);
      }
    }

    let i = 0;
    let j = 0;
    while (i < midN && j < midM) {
      const li = prefix + i;
      const rj = prefix + j;
      if (a[li] === b[rj]) {
        lines.push({ type: 'equal', line: a[li], leftNum: li + 1, rightNum: rj + 1 });
        unchanged++;
        i++;
        j++;
      } else if (dp[(i + 1) * stride + j] >= dp[i * stride + j + 1]) {
        lines.push({ type: 'remove', line: a[li], leftNum: li + 1 });
        removed++;
        i++;
      } else {
        lines.push({ type: 'add', line: b[rj], rightNum: rj + 1 });
        added++;
        j++;
      }
    }
    while (i < midN) {
      const li = prefix + i;
      lines.push({ type: 'remove', line: a[li], leftNum: li + 1 });
      removed++;
      i++;
    }
    while (j < midM) {
      const rj = prefix + j;
      lines.push({ type: 'add', line: b[rj], rightNum: rj + 1 });
      added++;
      j++;
    }
  }

  for (let s = 0; s < suffix; s++) {
    const li = n - suffix + s;
    const ri = m - suffix + s;
    lines.push({ type: 'equal', line: a[li], leftNum: li + 1, rightNum: ri + 1 });
    unchanged++;
  }

  return { lines, added, removed, unchanged };
}

export async function computeDigestHex(
  algorithm: 'SHA-256' | 'SHA-384' | 'SHA-512' | 'SHA-1',
  data: Uint8Array
): Promise<string> {
  const input =
    data.byteOffset === 0 && data.byteLength === data.buffer.byteLength
      ? (data as Uint8Array<ArrayBuffer>)
      : data.slice();
  const hashBuffer = await crypto.subtle.digest(algorithm, input);
  const bytes = new Uint8Array(hashBuffer);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

const PASSPHRASE_WORDS = [
  'amber', 'apex', 'atlas', 'birch', 'blaze', 'cobalt', 'crest', 'delta',
  'ember', 'falcon', 'flint', 'frost', 'grove', 'harbor', 'ivory', 'jade',
  'kestrel', 'lumen', 'marble', 'nova', 'onyx', 'orbit', 'prism', 'quartz',
  'ridge', 'sable', 'slate', 'solar', 'spark', 'tempo', 'timber', 'vector',
  'velvet', 'vertex', 'vigor', 'zenith', 'cedar', 'cinder', 'cipher', 'drift',
];

export function generateSecureSecret(options: {
  mode: 'password' | 'passphrase' | 'uuid' | 'token';
  length: number;
  uppercase: boolean;
  numbers: boolean;
  symbols: boolean;
}): { value: string; entropyBits: number } {
  if (options.mode === 'uuid') {
    return { value: crypto.randomUUID(), entropyBits: 122 };
  }

  const safeLength = Number.isFinite(options.length) ? options.length : 16;

  if (options.mode === 'token') {
    const byteLen = Math.max(16, Math.min(64, Math.round(safeLength)));
    const bytes = new Uint8Array(byteLen);
    crypto.getRandomValues(bytes);
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return { value: `tw_live_${hex}`, entropyBits: byteLen * 8 };
  }

  if (options.mode === 'passphrase') {
    const wordCount = Math.max(3, Math.min(8, Math.round(safeLength)));
    const idxBytes = new Uint32Array(wordCount);
    crypto.getRandomValues(idxBytes);
    const picked = Array.from(idxBytes).map(
      (n) => PASSPHRASE_WORDS[n % PASSPHRASE_WORDS.length]
    );
    return {
      value: picked.join('-'),
      entropyBits: Math.round(wordCount * Math.log2(PASSPHRASE_WORDS.length)),
    };
  }

  let charset = 'abcdefghijklmnopqrstuvwxyz';
  if (options.uppercase) charset += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (options.numbers) charset += '0123456789';
  if (options.symbols) charset += '!@#$%^&*()-_=+[]{}';

  const len = Math.max(8, Math.min(64, Math.round(safeLength)));
  const rand = new Uint32Array(len);
  crypto.getRandomValues(rand);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += charset[rand[i] % charset.length];
  }
  return {
    value: out,
    entropyBits: Math.round(len * Math.log2(charset.length)),
  };
}
