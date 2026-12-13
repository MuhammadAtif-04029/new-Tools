import test from 'node:test';
import assert from 'node:assert/strict';
import {
  boxBlurBitmapRgba,
  compositeOverRgbRgba,
  csvToJson,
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
} from './toolHelpers';

test('parsePageRanges parses single pages, ranges, and "all"', () => {
  assert.deepEqual(parsePageRanges('all', 4), [0, 1, 2, 3]);
  assert.deepEqual(parsePageRanges('', 3), [0, 1, 2]);
  assert.deepEqual(parsePageRanges('1-3, 5', 6), [0, 1, 2, 4]);
  assert.throws(() => parsePageRanges('2-8', 5), /out of bounds/);
  assert.throws(() => parsePageRanges('foo', 5), /Invalid page range/);
});

test('csvToJson strips UTF-8 BOM and jsonToCsv round-trips quoted values cleanly', () => {
  const csv = '\uFEFFname,role,note\n"Alex, Jr.",Driver,"Won ""Monza"" 2026"\nSam,Engineer,Trackside';
  const parsed = csvToJson(csv);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].name, 'Alex, Jr.');
  assert.equal(parsed[0].note, 'Won "Monza" 2026');

  const backToCsv = jsonToCsv(parsed);
  const reparsed = csvToJson(backToCsv);
  assert.deepEqual(reparsed, parsed);
});

test('wrapLines breaks unspaced long URLs and strips UTF-8 BOM', () => {
  const longUrl = 'https://picotools.io/' + 'a'.repeat(50);
  const wrapped = wrapLines(`\uFEFF${longUrl}`, 20);
  assert.ok(wrapped.length >= 3);
  assert.ok(wrapped.every((ln) => ln.length <= 20));
});

test('jsonToMarkdownTable formats headers and escapes pipes', () => {
  const md = jsonToMarkdownTable([{ tool: 'Merge | Split', status: 'Ready' }]);
  assert.match(md, /Merge \\\| Split/);
  assert.match(md, /\| --- \| --- \|/);
});

test('parseHexRgb supports 3-digit & 6-digit hex and removeBackgroundFromBitmap keys out background', () => {
  assert.deepEqual(parseHexRgb('#ff5a3c'), { r: 255, g: 90, b: 60 });
  assert.deepEqual(parseHexRgb('#fff'), { r: 255, g: 255, b: 255 });
  const pixels = new Uint8Array([
    255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255,
    255, 255, 255, 255, 20,  20,  20,  255, 255, 255, 255, 255,
    255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255,
  ]);
  const res = removeBackgroundFromBitmap(pixels, 3, 3, {
    targetHex: 'auto',
    tolerance: 30,
    feather: 10,
  });
  assert.equal(res.detectedHex, '#ffffff');
  assert.equal(res.removedPixels, 8);
  assert.equal(pixels[3], 0);
  assert.equal(pixels[(4 * 4) + 3], 255);
});

test('removeBackgroundFromBitmap ignores transparent corners and composites alpha cleanly', () => {
  // All corners transparent black, center opaque white -> auto must default to #ffffff and preserve black opaque subject
  const pixels = new Uint8Array([
    0, 0, 0, 0,   255, 255, 255, 255, 0, 0, 0, 0,
    255, 255, 255, 255, 10, 10, 10, 255, 255, 255, 255, 255,
    0, 0, 0, 0,   255, 255, 255, 255, 0, 0, 0, 0,
  ]);
  const res = removeBackgroundFromBitmap(pixels, 3, 3, {
    targetHex: 'auto',
    tolerance: 30,
    feather: 0,
  });
  assert.equal(res.detectedHex, '#ffffff');
  assert.equal(pixels[(4 * 4) + 3], 255);

  const alphaBuf = new Uint8Array([0, 0, 0, 0, 0, 0, 0, 255]);
  compositeOverRgbRgba(alphaBuf, { r: 255, g: 255, b: 255 });
  assert.deepEqual(Array.from(alphaBuf), [255, 255, 255, 255, 0, 0, 0, 255]);
});

test('typed-array bitmap filters (invert, grayscale, pixelate, sharpen, boxBlur) produce valid outputs', () => {
  const buf = new Uint8Array(4 * 4 * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = i % 2 === 0 ? 100 : 200;
    buf[i + 1] = 50;
    buf[i + 2] = 150;
    buf[i + 3] = 255;
  }
  const clone = new Uint8Array(buf);
  invertBitmapRgba(clone);
  assert.equal(clone[0], 155);

  grayscaleBitmapRgba(clone, 0.2);
  assert.equal(clone[0], clone[1]);
  assert.equal(clone[1], clone[2]);

  pixelateBitmapRgba(clone, 4, 4, 10); // blockSize > width should not throw or turn transparent
  assert.equal(clone[3], 255);

  sharpenBitmapRgba(clone, 4, 4);
  assert.equal(clone[3], 255);

  boxBlurBitmapRgba(clone, 4, 4, 5);
  assert.equal(clone[3], 255);
});

test('toWinAnsiSafeText converts unsupported arrows/symbols cleanly without throwing', () => {
  const cleaned = toWinAnsiSafeText('Step 1 → Step 2 ✓ • 🚀 Hello “World”');
  assert.equal(cleaned.includes('->'), true);
  assert.equal(cleaned.includes('[x]'), true);
  assert.equal(cleaned.includes('Hello "World"'), true);
  assert.equal(cleaned.includes('🚀'), false);
});

test('sanitizeFilename strips unsafe characters', () => {
  assert.equal(sanitizeFilename('../../my report (final).pdf'), 'my-report-final-.pdf');
});
