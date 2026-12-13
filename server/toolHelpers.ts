export function sanitizeFilename(name: string, fallback = 'output'): string {
  const base = name.split(/[\\/]/).pop() || '';
  const cleaned = base
    .replace(/^\.+/, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return cleaned || fallback;
}

export function stripUtf8Bom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function parsePageRanges(rangeStr: string, totalPages: number): number[] {
  if (totalPages < 1) {
    throw new Error('PDF contains no pages.');
  }
  const trimmed = rangeStr.trim().toLowerCase();
  if (!trimmed || trimmed === 'all') {
    return Array.from({ length: totalPages }, (_, i) => i);
  }

  const indices: number[] = [];
  const parts = trimmed.split(',');
  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (!part) continue;
    const rangeMatch = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (start < 1 || end < 1 || start > totalPages || end > totalPages || start > end) {
        throw new Error(
          `Page range "${part}" is out of bounds (document has ${totalPages} pages).`
        );
      }
      for (let p = start; p <= end; p++) {
        indices.push(p - 1);
      }
      continue;
    }

    if (/^\d+$/.test(part)) {
      const page = Number(part);
      if (page < 1 || page > totalPages) {
        throw new Error(
          `Page ${page} is out of bounds (document has ${totalPages} pages).`
        );
      }
      indices.push(page - 1);
      continue;
    }

    throw new Error(`Invalid page range syntax: "${part}". Use e.g. "1-3, 5".`);
  }

  if (indices.length === 0) {
    throw new Error('No valid pages specified.');
  }
  return indices;
}

export function wrapLines(text: string, maxChars: number): string[] {
  const limit = Math.max(8, Math.floor(maxChars));
  const lines: string[] = [];
  for (const rawLine of stripUtf8Bom(text).split(/\r?\n/)) {
    const trimmed = rawLine.trimEnd();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      if (word.length > limit) {
        if (current) {
          lines.push(current);
          current = '';
        }
        for (let i = 0; i < word.length; i += limit) {
          const slice = word.slice(i, i + limit);
          if (slice.length === limit) {
            lines.push(slice);
          } else {
            current = slice;
          }
        }
        continue;
      }
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= limit) {
        current += ' ' + word;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

export function parseCsvRows(csvText: string, delimiter = ','): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;
  const text = stripUtf8Bom(csvText).replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\n') {
      currentRow.push(currentField);
      if (currentRow.some((cell) => cell.length > 0) || currentRow.length > 1) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  currentRow.push(currentField);
  if (currentRow.some((cell) => cell.length > 0) || currentRow.length > 1) {
    rows.push(currentRow);
  }
  return rows;
}

export function csvToJson(csvText: string, delimiter = ','): Record<string, string>[] {
  const rows = parseCsvRows(csvText, delimiter);
  if (rows.length < 2) {
    throw new Error('CSV must include a header row and at least one data row.');
  }
  const headers = rows[0].map((h, idx) => h.trim() || `column_${idx + 1}`);
  return rows.slice(1).map((row) => {
    const obj: Record<string, string> = {};
    headers.forEach((header, idx) => {
      obj[header] = row[idx] ?? '';
    });
    return obj;
  });
}

function escapeCsvCell(value: unknown, delimiter = ','): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (str.includes('"') || str.includes('\n') || str.includes(delimiter)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function jsonToCsv(jsonInput: string | unknown[], delimiter = ','): string {
  const parsed = typeof jsonInput === 'string' ? JSON.parse(stripUtf8Bom(jsonInput)) : jsonInput;
  const arr = Array.isArray(parsed) ? parsed : [parsed];
  if (arr.length === 0) {
    throw new Error('JSON array is empty.');
  }
  const headers: string[] = [];
  const headerSet = new Set<string>();
  for (const item of arr) {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      for (const key of Object.keys(item)) {
        if (!headerSet.has(key)) {
          headerSet.add(key);
          headers.push(key);
        }
      }
    }
  }
  if (headers.length === 0) {
    throw new Error('JSON must contain objects with key-value pairs.');
  }
  const lines = [headers.map((h) => escapeCsvCell(h, delimiter)).join(delimiter)];
  for (const item of arr) {
    const record = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    lines.push(headers.map((h) => escapeCsvCell(record[h], delimiter)).join(delimiter));
  }
  return lines.join('\n');
}

export function jsonToMarkdownTable(jsonInput: string | unknown[]): string {
  const parsed = typeof jsonInput === 'string' ? JSON.parse(stripUtf8Bom(jsonInput)) : jsonInput;
  const arr = Array.isArray(parsed) ? parsed : [parsed];
  if (arr.length === 0) {
    throw new Error('JSON array is empty.');
  }
  const headers: string[] = [];
  const headerSet = new Set<string>();
  for (const item of arr) {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      for (const key of Object.keys(item)) {
        if (!headerSet.has(key)) {
          headerSet.add(key);
          headers.push(key);
        }
      }
    }
  }
  if (headers.length === 0) {
    throw new Error('JSON must contain objects with key-value pairs.');
  }
  const escapePipe = (v: unknown) =>
    (v === null || v === undefined ? '' : String(v)).replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const head = `| ${headers.map(escapePipe).join(' | ')} |`;
  const sep = `| ${headers.map(() => '---').join(' | ')} |`;
  const body = arr.map((item) => {
    const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return `| ${headers.map((h) => escapePipe(rec[h])).join(' | ')} |`;
  });
  return [head, sep, ...body].join('\n');
}

export function toWinAnsiSafeText(input: string): string {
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

export function parseHexRgb(hex: string): { r: number; g: number; b: number } {
  let clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    clean = clean
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    throw new Error(`Invalid hex color: "${hex}"`);
  }
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export type RgbaBuffer = Uint8Array | Uint8ClampedArray;

export function compositeOverRgbRgba(
  data: RgbaBuffer,
  bg: { r: number; g: number; b: number }
): void {
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a === 255) continue;
    if (a === 0) {
      data[i] = bg.r;
      data[i + 1] = bg.g;
      data[i + 2] = bg.b;
      data[i + 3] = 255;
      continue;
    }
    const alpha = a / 255;
    const inv = 1 - alpha;
    data[i] = Math.round(data[i] * alpha + bg.r * inv);
    data[i + 1] = Math.round(data[i + 1] * alpha + bg.g * inv);
    data[i + 2] = Math.round(data[i + 2] * alpha + bg.b * inv);
    data[i + 3] = 255;
  }
}

export function removeBackgroundFromBitmap(
  data: RgbaBuffer,
  width: number,
  height: number,
  options: { targetHex?: string; tolerance: number; feather: number }
): { removedPixels: number; detectedHex: string } {
  let target: { r: number; g: number; b: number };

  if (options.targetHex && options.targetHex !== 'auto') {
    target = parseHexRgb(options.targetHex);
  } else {
    const sampleCoords = [
      [0, 0],
      [Math.max(0, width - 1), 0],
      [0, Math.max(0, height - 1)],
      [Math.max(0, width - 1), Math.max(0, height - 1)],
    ];
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let count = 0;
    for (const [sx, sy] of sampleCoords) {
      const idx = (sy * width + sx) * 4;
      if (data[idx + 3] < 128) continue;
      sr += data[idx];
      sg += data[idx + 1];
      sb += data[idx + 2];
      count++;
    }
    target =
      count > 0
        ? {
            r: Math.round(sr / count),
            g: Math.round(sg / count),
            b: Math.round(sb / count),
          }
        : { r: 255, g: 255, b: 255 };
  }

  const tol = Math.max(1, options.tolerance);
  const feather = Math.max(0, options.feather);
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
      const dist = Math.sqrt(distSq);
      const alphaScale = (dist - tol) / feather;
      data[i + 3] = Math.round(data[i + 3] * alphaScale);
    }
  }

  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  const detectedHex = `#${toHex(target.r)}${toHex(target.g)}${toHex(target.b)}`;
  return { removedPixels, detectedHex };
}

export function invertBitmapRgba(data: RgbaBuffer): void {
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255 - data[i];
    data[i + 1] = 255 - data[i + 1];
    data[i + 2] = 255 - data[i + 2];
  }
}

export function grayscaleBitmapRgba(data: RgbaBuffer, contrast = 0): void {
  const c = Math.max(-0.9, Math.min(0.9, contrast));
  const factor = c === 0 ? 1 : (1 + c) / (1 - c + 1e-6);
  const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);
  for (let i = 0; i < data.length; i += 4) {
    let l = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    if (c !== 0) {
      l = (l - 128) * factor + 128;
    }
    const v = clamp(Math.round(l));
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
  }
}

export function gradeBitmapRgba(
  data: RgbaBuffer,
  opts: {
    filter: 'none' | 'greyscale' | 'sepia' | 'invert';
    brightness: number;
    contrast: number;
  }
): void {
  const brightOffset = opts.brightness * 255;
  const c = Math.max(-0.9, Math.min(0.9, opts.contrast));
  const cFactor = c === 0 ? 1 : (1 + c) / (1 - c + 1e-6);
  const doBright = opts.brightness !== 0;
  const doContrast = opts.contrast !== 0;
  const filter = opts.filter;
  const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    if (doBright) {
      r += brightOffset;
      g += brightOffset;
      b += brightOffset;
    }
    if (doContrast) {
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
}

export function pixelateBitmapRgba(
  data: RgbaBuffer,
  width: number,
  height: number,
  blockSize: number
): void {
  const step = Math.max(2, Math.round(blockSize));
  const rowStride = width * 4;

  for (let by = 0; by < height; by += step) {
    const maxY = Math.min(height, by + step);
    for (let bx = 0; bx < width; bx += step) {
      const maxX = Math.min(width, bx + step);
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sa = 0;
      const count = (maxY - by) * (maxX - bx);

      for (let y = by; y < maxY; y++) {
        let idx = y * rowStride + bx * 4;
        for (let x = bx; x < maxX; x++) {
          sr += data[idx];
          sg += data[idx + 1];
          sb += data[idx + 2];
          sa += data[idx + 3];
          idx += 4;
        }
      }

      const r = (sr / count) | 0;
      const g = (sg / count) | 0;
      const b = (sb / count) | 0;
      const a = (sa / count) | 0;

      for (let y = by; y < maxY; y++) {
        let idx = y * rowStride + bx * 4;
        for (let x = bx; x < maxX; x++) {
          data[idx] = r;
          data[idx + 1] = g;
          data[idx + 2] = b;
          data[idx + 3] = a;
          idx += 4;
        }
      }
    }
  }
}

export function sharpenBitmapRgba(data: RgbaBuffer, width: number, height: number): void {
  if (width < 3 || height < 3) return;
  const src = new Uint8Array(data);
  const rowStride = width * 4;
  const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

  for (let y = 1; y < height - 1; y++) {
    const rowOff = y * rowStride;
    for (let x = 1; x < width - 1; x++) {
      const i = rowOff + x * 4;
      const up = i - rowStride;
      const dn = i + rowStride;
      const lf = i - 4;
      const rt = i + 4;
      data[i] = clamp(5 * src[i] - src[up] - src[dn] - src[lf] - src[rt]);
      data[i + 1] = clamp(5 * src[i + 1] - src[up + 1] - src[dn + 1] - src[lf + 1] - src[rt + 1]);
      data[i + 2] = clamp(5 * src[i + 2] - src[up + 2] - src[dn + 2] - src[lf + 2] - src[rt + 2]);
    }
  }
}

export function boxBlurBitmapRgba(
  data: RgbaBuffer,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.max(1, Math.min(30, Math.round(radius)));
  if (width <= 1 || height <= 1) return;

  // 3-pass separable sliding-window box blur approximates true Gaussian blur in O(W*H) time
  const passes = 3;
  const temp = new Uint8Array(data.length);
  const rEach = Math.max(1, Math.round(r * 0.72));
  const winW = rEach * 2 + 1;

  for (let pass = 0; pass < passes; pass++) {
    // Horizontal pass: data -> temp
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

        const subX = Math.max(0, x - rEach);
        const addX = Math.min(width - 1, x + rEach + 1);
        const subIdx = rowStart + subX * 4;
        const addIdx = rowStart + addX * 4;
        sr += data[addIdx] - data[subIdx];
        sg += data[addIdx + 1] - data[subIdx + 1];
        sb += data[addIdx + 2] - data[subIdx + 2];
        sa += data[addIdx + 3] - data[subIdx + 3];
      }
    }

    // Vertical pass: temp -> data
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

        const subY = Math.max(0, y - rEach);
        const addY = Math.min(height - 1, y + rEach + 1);
        const subIdx = subY * rowStride + colOffset;
        const addIdx = addY * rowStride + colOffset;
        sr += temp[addIdx] - temp[subIdx];
        sg += temp[addIdx + 1] - temp[subIdx + 1];
        sb += temp[addIdx + 2] - temp[subIdx + 2];
        sa += temp[addIdx + 3] - temp[subIdx + 3];
      }
    }
  }
}
