import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeTextReadability,
  computeDigestHex,
  computeLineDiff,
  convertTextCase,
  decodeUtf8Base64,
  encodeUtf8Base64,
  formatJsonPayload,
  generateSecureSecret,
  runRegexTest,
} from './clientToolEngines';
import {
  buildIcoFromPngBytes,
  computeResizeDimensions,
  sanitizeSvgMarkup,
} from './clientImageTools';

test('analyzeTextReadability counts words, sentences, and top keywords', () => {
  const stats = analyzeTextReadability('Pico Tools processes PDF files fast. Fast apps save hours!');
  assert.equal(stats.words, 10);
  assert.equal(stats.sentences, 2);
  assert.equal(stats.paragraphs, 1);
  assert.equal(stats.topKeywords[0].word, 'fast');
  assert.equal(stats.topKeywords[0].count, 2);
});

test('convertTextCase converts between camelCase, snake_case, CONSTANT_CASE, and preserves apostrophes in Title Case', () => {
  assert.equal(convertTextCase('pico tools studio app', 'camel'), 'picoToolsStudioApp');
  assert.equal(convertTextCase('picoToolsStudioApp', 'snake'), 'pico_tools_studio_app');
  assert.equal(convertTextCase('picoToolsStudioApp', 'constant'), 'PICO_TOOLS_STUDIO_APP');
  assert.equal(convertTextCase("don't stop hello pico tools", 'title'), "Don't Stop Hello Pico Tools");
});

test('formatJsonPayload sorts keys deeply and flags invalid syntax', () => {
  const ok = formatJsonPayload('{"b":1,"a":{"d":4,"c":3}}', { indent: 2, sortKeys: true });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.ok(ok.output.indexOf('"a"') < ok.output.indexOf('"b"'));
    assert.ok(ok.output.indexOf('"c"') < ok.output.indexOf('"d"'));
  }

  const bad = formatJsonPayload('{"bad": }', { indent: 2, sortKeys: false });
  assert.equal(bad.ok, false);
  if (!bad.ok) {
    assert.ok(bad.error);
  }
});

test('encodeUtf8Base64 and decodeUtf8Base64 round-trip unicode and URL-safe unpadded base64 cleanly', () => {
  const sample = 'Pico Tools UTF-8 café & >?';
  const encoded = encodeUtf8Base64(sample);
  assert.equal(decodeUtf8Base64(encoded), sample);
  const urlSafe = encoded.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  assert.equal(decodeUtf8Base64(urlSafe), sample);
});

test('runRegexTest returns matches, indices, and capture groups', () => {
  const res = runRegexTest('(\\w+)=(\\d+)', 'g', 'a=10 b=25');
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.matches.length, 2);
    assert.deepEqual(res.matches[0].groups, ['a', '10']);
    assert.deepEqual(res.matches[1].groups, ['b', '25']);
  }
});

test('computeLineDiff identifies kept, removed, and added lines accurately with prefix/suffix trimming', () => {
  const diff = computeLineDiff('alpha\nbeta\ngamma\ndelta', 'alpha\nomega\ngamma\ndelta');
  assert.equal(diff.unchanged, 3);
  assert.equal(diff.removed, 1);
  assert.equal(diff.added, 1);
});

test('computeDigestHex hashes SHA-256 deterministically', async () => {
  const digest = await computeDigestHex('SHA-256', new TextEncoder().encode('hello'));
  assert.equal(digest, '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');
});

test('generateSecureSecret respects UUIDv4, password lengths, and NaN guard', () => {
  const uuid = generateSecureSecret({
    mode: 'uuid',
    length: 36,
    uppercase: false,
    numbers: false,
    symbols: false,
  });
  assert.match(uuid.value, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

  const pw = generateSecureSecret({
    mode: 'password',
    length: 24,
    uppercase: true,
    numbers: true,
    symbols: true,
  });
  assert.equal(pw.value.length, 24);
  assert.ok(pw.entropyBits > 120);

  const safeFallback = generateSecureSecret({
    mode: 'password',
    length: Number.NaN,
    uppercase: false,
    numbers: false,
    symbols: false,
  });
  assert.equal(safeFallback.value.length, 16);
});

test('sanitizeSvgMarkup injects missing xmlns and strips scripts, and buildIcoFromPngBytes builds valid ICO header', () => {
  const cleaned = sanitizeSvgMarkup('<svg width="40" height="40"><script>alert(1)</script><circle r="10"/></svg>');
  assert.match(cleaned, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.doesNotMatch(cleaned, /<script/);

  const ico = buildIcoFromPngBytes(new Uint8Array([137, 80, 78, 71]), 64);
  assert.equal(ico.length, 26);
  assert.equal(ico[2], 1);
  assert.equal(ico[6], 64);

  const resized = computeResizeDimensions({
    srcWidth: 800,
    srcHeight: 400,
    targetWidth: 400,
    lockAspect: true,
  });
  assert.deepEqual(resized, { width: 400, height: 200 });
});
