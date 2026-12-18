import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server';
import { ApiHtmlFallbackError, ApiRequestError, parseSafeJsonResponse } from '../src/lib/safeFetch';

async function startTestServer() {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

function fileFromB64(b64: string, name: string, type: string): File {
  const buf = Buffer.from(b64, 'base64');
  return new File([new Uint8Array(buf)], name, { type });
}

test('All server samples and 30 non-AI tool endpoints + API 404 catch-all return valid JSON', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    // Unmatched /api/* returns JSON 404 (never <!doctype html>)
    const notFoundRes = await fetch(`${baseUrl}/api/non-existent-tool`);
    assert.equal(notFoundRes.status, 404);
    assert.match(notFoundRes.headers.get('content-type') || '', /application\/json/);
    const notFoundJson = (await notFoundRes.json()) as { error: string };
    assert.ok(notFoundJson.error);

    // Load all 7 sample types
    const sampleKinds = ['pdf', 'pdf-b', 'image', 'jpg', 'svg', 'csv', 'txt'] as const;
    const samples: Record<string, { filename: string; mimeType: string; base64?: string; text?: string }> = {};
    for (const kind of sampleKinds) {
      const res = await fetch(`${baseUrl}/api/samples/${kind}`);
      assert.equal(res.status, 200, `sample ${kind} failed`);
      samples[kind] = await parseSafeJsonResponse(res);
    }

    const pdfA = fileFromB64(samples.pdf.base64!, samples.pdf.filename, samples.pdf.mimeType);
    const pdfB = fileFromB64(samples['pdf-b'].base64!, samples['pdf-b'].filename, samples['pdf-b'].mimeType);
    const pngImg = fileFromB64(samples.image.base64!, samples.image.filename, samples.image.mimeType);
    const jpgImg = fileFromB64(samples.jpg.base64!, samples.jpg.filename, samples.jpg.mimeType);

    // 1. merge-pdf
    {
      const fd = new FormData();
      fd.append('files', pdfA);
      fd.append('files', pdfB);
      const out = await parseSafeJsonResponse<{ base64: string }>(
        await fetch(`${baseUrl}/api/tools/merge-pdf`, { method: 'POST', body: fd })
      );
      assert.ok(out.base64);
    }

    // 2. split-pdf (range & burst)
    for (const mode of ['range', 'burst'] as const) {
      const fd = new FormData();
      fd.append('file', pdfA);
      fd.append('mode', mode);
      fd.append('ranges', 'all');
      const out = await parseSafeJsonResponse<{ base64: string }>(
        await fetch(`${baseUrl}/api/tools/split-pdf`, { method: 'POST', body: fd })
      );
      assert.ok(out.base64);
    }

    // 3. image-compress
    {
      const fd = new FormData();
      fd.append('file', pngImg);
      fd.append('quality', '72');
      fd.append('maxWidth', '1200');
      fd.append('format', 'jpeg');
      const out = await parseSafeJsonResponse<{ base64: string }>(
        await fetch(`${baseUrl}/api/tools/image-compress`, { method: 'POST', body: fd })
      );
      assert.ok(out.base64);
    }

    // 4. image-to-pdf
    {
      const fd = new FormData();
      fd.append('files', pngImg);
      fd.append('pageSize', 'A4');
      fd.append('margin', '24');
      const out = await parseSafeJsonResponse<{ base64: string }>(
        await fetch(`${baseUrl}/api/tools/image-to-pdf`, { method: 'POST', body: fd })
      );
      assert.ok(out.base64);
    }

    // 5. remove-bg (both auto and 3-digit hex #fff)
    for (const targetHex of ['auto', '#fff']) {
      const fd = new FormData();
      fd.append('file', pngImg);
      fd.append('targetHex', targetHex);
      fd.append('tolerance', '42');
      fd.append('feather', '16');
      const out = await parseSafeJsonResponse<{ base64: string }>(
        await fetch(`${baseUrl}/api/tools/remove-bg`, { method: 'POST', body: fd })
      );
      assert.ok(out.base64);
    }

    // 6. pdf-watermark (with Unicode characters -> must not throw WinAnsi error)
    {
      const fd = new FormData();
      fd.append('file', pdfA);
      fd.append('text', 'APPROVED → PICO ✓');
      fd.append('opacity', '0.3');
      fd.append('fontSize', '44');
      fd.append('rotateDeg', '90');
      fd.append('colorHex', '#d01c35');
      const out = await parseSafeJsonResponse<{ base64: string }>(
        await fetch(`${baseUrl}/api/tools/pdf-watermark`, { method: 'POST', body: fd })
      );
      assert.ok(out.base64);
    }

    // 7. qr-generator (png & svg)
    for (const format of ['png', 'svg'] as const) {
      const out = await parseSafeJsonResponse<{ base64: string }>(
        await fetch(`${baseUrl}/api/tools/qr-generator`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            payload: 'https://picotools.io',
            fgColor: '#151112',
            bgColor: '#FFFFFF',
            errorCorrection: 'M',
            format,
            size: 512,
          }),
        })
      );
      assert.ok(out.base64);
    }

    // 8. data-converter (all 3 modes)
    {
      const out1 = await parseSafeJsonResponse<{ text: string }>(
        await fetch(`${baseUrl}/api/tools/data-converter`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ input: samples.csv.text, mode: 'csv-to-json', delimiter: ',' }),
        })
      );
      assert.ok(out1.text);
      for (const mode of ['json-to-csv', 'json-to-md'] as const) {
        const out2 = await parseSafeJsonResponse<{ text: string }>(
          await fetch(`${baseUrl}/api/tools/data-converter`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ input: out1.text, mode, delimiter: ',' }),
          })
        );
        assert.ok(out2.text);
      }
    }

    // 9. image-editor
    {
      const fd = new FormData();
      fd.append('file', pngImg);
      fd.append('filter', 'sepia');
      fd.append('brightness', '0.1');
      fd.append('contrast', '0.1');
      fd.append('rotate', '90');
      fd.append('flipH', 'true');
      const out = await parseSafeJsonResponse<{ base64: string }>(
        await fetch(`${baseUrl}/api/tools/image-editor`, { method: 'POST', body: fd })
      );
      assert.ok(out.base64);
    }

    // 10. zip-studio (pack -> inspect -> extract round-trip)
    {
      const fdPack = new FormData();
      fdPack.append('files', pdfA);
      fdPack.append('files', pngImg);
      fdPack.append('mode', 'pack');
      const packed = await parseSafeJsonResponse<{ base64: string; entries: Array<{ name: string }> }>(
        await fetch(`${baseUrl}/api/tools/zip-studio`, { method: 'POST', body: fdPack })
      );
      assert.ok(packed.base64);
      assert.ok(packed.entries.length >= 2);

      const zipFile = fileFromB64(packed.base64, 'bundle.zip', 'application/zip');
      const fdInspect = new FormData();
      fdInspect.append('files', zipFile);
      fdInspect.append('mode', 'inspect');
      const inspected = await parseSafeJsonResponse<{ entries: Array<{ name: string }> }>(
        await fetch(`${baseUrl}/api/tools/zip-studio`, { method: 'POST', body: fdInspect })
      );
      assert.ok(inspected.entries.length >= 2);

      const fdExtract = new FormData();
      fdExtract.append('files', zipFile);
      fdExtract.append('mode', 'inspect');
      fdExtract.append('extractName', inspected.entries[0].name);
      const extracted = await parseSafeJsonResponse<{ base64: string; filename: string }>(
        await fetch(`${baseUrl}/api/tools/zip-studio`, { method: 'POST', body: fdExtract })
      );
      assert.ok(extracted.base64);
    }

    // 11. markdown-pdf (pdf & html with Unicode symbols -> must not throw WinAnsi error)
    for (const exportFormat of ['pdf', 'html'] as const) {
      const out = await parseSafeJsonResponse<{ base64: string }>(
        await fetch(`${baseUrl}/api/tools/markdown-pdf`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: 'Spec → Notes ✓',
            markdown: '# Spec → Overview\n\n- Bullet • Verified ✓\n- Speed 🚀',
            exportFormat,
          }),
        })
      );
      assert.ok(out.base64);
    }

    // 12. pdf-page-numbers
    {
      const fd = new FormData();
      fd.append('file', pdfA);
      fd.append('position', 'bottom-center');
      fd.append('format', 'page-of-total');
      fd.append('startAt', '1');
      const out = await parseSafeJsonResponse<{ base64: string }>(
        await fetch(`${baseUrl}/api/tools/pdf-page-numbers`, { method: 'POST', body: fd })
      );
      assert.ok(out.base64);
    }

    // 13. pdf-metadata (inspect, scrub, update)
    for (const mode of ['inspect', 'scrub', 'update'] as const) {
      const fd = new FormData();
      fd.append('file', pdfA);
      fd.append('mode', mode);
      if (mode === 'update') {
        fd.append('title', 'Telemetry Deck');
        fd.append('author', 'Pico Team');
        fd.append('subject', 'QA');
      }
      const out = await parseSafeJsonResponse<{ filename?: string; text?: string; base64?: string }>(
        await fetch(`${baseUrl}/api/tools/pdf-metadata`, { method: 'POST', body: fd })
      );
      assert.ok(out.filename);
      assert.ok(mode === 'inspect' ? out.text : out.base64);
    }

    // 14. text-to-pdf (with Unicode arrows/bullets)
    {
      const fd = new FormData();
      fd.append('title', 'Field Brief → Rev 2');
      fd.append('text', 'Check ✓ item one • arrow → two');
      fd.append('pageSize', 'A4');
      const out = await parseSafeJsonResponse<{ base64: string }>(
        await fetch(`${baseUrl}/api/tools/text-to-pdf`, { method: 'POST', body: fd })
      );
      assert.ok(out.base64);
    }

    // 15..29: all raster image endpoints
    const rasterRuns: Array<{ path: string; file: File; fields?: Record<string, string> }> = [
      { path: 'image-convert', file: pngImg, fields: { target: 'jpeg' } },
      { path: 'image-crop', file: pngImg, fields: { ratio: '16:9' } },
      { path: 'color-palette', file: pngImg },
      { path: 'image-resize', file: pngImg, fields: { width: '320', height: '240', lockAspect: 'true' } },
      { path: 'image-grayscale', file: pngImg, fields: { contrast: '0.15' } },
      { path: 'image-blur', file: pngImg, fields: { radius: '6' } },
      { path: 'image-pixelate', file: pngImg, fields: { blockSize: '12' } },
      { path: 'image-sharpen', file: pngImg, fields: { scale: '1.5' } },
      { path: 'image-invert', file: pngImg },
      { path: 'image-metadata', file: pngImg, fields: { strip: 'true' } },
      { path: 'png-to-jpg', file: pngImg, fields: { quality: '90', bgHex: '#fff' } },
      { path: 'png-to-jpeg', file: pngImg, fields: { quality: '90', bgHex: '#ffffff' } },
      { path: 'jpg-to-png', file: jpgImg },
      { path: 'jpeg-to-png', file: jpgImg },
      { path: 'gif-converter', file: pngImg, fields: { target: 'gif' } },
      { path: 'image-rotate', file: pngImg, fields: { angle: '90', flipH: 'true', flipV: 'false', format: 'png' } },
    ];
    for (const run of rasterRuns) {
      const fd = new FormData();
      fd.append('file', run.file);
      for (const [k, v] of Object.entries(run.fields || {})) fd.append(k, v);
      const out = await parseSafeJsonResponse<{ filename?: string }>(
        await fetch(`${baseUrl}/api/tools/${run.path}`, { method: 'POST', body: fd })
      );
      assert.ok(out.filename, `expected filename for ${run.path}`);
    }

    // Contact intake endpoint
    const contactOut = await parseSafeJsonResponse<{ ok: boolean; id: string }>(
      await fetch(`${baseUrl}/api/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Alex Mercer',
          email: 'alex@picotools.io',
          topic: 'New tool or format request',
          message: 'Please keep supporting AVIF and WebP seamlessly across all tools.',
        }),
      })
    );
    assert.equal(contactOut.ok, true);

    // Sitemap XML & robots.txt (must return XML / text directly, never HTML)
    const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`, {
      headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
    });
    assert.equal(sitemapRes.status, 200);
    assert.match(sitemapRes.headers.get('content-type') || '', /application\/xml/);
    const sitemapXml = await sitemapRes.text();
    assert.match(sitemapXml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
    assert.ok(!/<!doctype html|<html/i.test(sitemapXml), 'sitemap.xml must not return HTML');
    assert.match(sitemapXml, /<loc>https:\/\/www\.picotools\.tech\/<\/loc>/);
    assert.match(sitemapXml, /<loc>https:\/\/www\.picotools\.tech\/tools\/word-counter<\/loc>/);

    const robotsRes = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    assert.match(robotsRes.headers.get('content-type') || '', /text\/plain/);
    const robotsTxt = await robotsRes.text();
    assert.match(robotsTxt, /Sitemap:\s*https:\/\/www\.picotools\.tech\/sitemap\.xml/);

    const healthOut = await parseSafeJsonResponse<{ ok: boolean; tools: number }>(
      await fetch(`${baseUrl}/api/health`)
    );
    assert.equal(healthOut.ok, true);
    assert.equal(healthOut.tools, 51);

    const vercelRewriteHealth = await parseSafeJsonResponse<{ ok: boolean; tools: number }>(
      await fetch(`${baseUrl}/api/index?__vercel_path=health`)
    );
    assert.equal(vercelRewriteHealth.ok, true);
    assert.equal(vercelRewriteHealth.tools, 51);

    const vercelRewriteSample = await parseSafeJsonResponse<{ filename: string }>(
      await fetch(`${baseUrl}/api/index?__vercel_path=samples/pdf`)
    );
    assert.ok(vercelRewriteSample.filename.endsWith('.pdf'));

    const llmsRes = await fetch(`${baseUrl}/llms.txt`);
    assert.equal(llmsRes.status, 200);
    assert.match(llmsRes.headers.get('content-type') || '', /text\/plain/);
    assert.equal(llmsRes.headers.get('access-control-allow-origin'), '*');
    const llmsTxt = await llmsRes.text();
    assert.match(llmsTxt, /^# Pico Tools/m);

    const ardRes = await fetch(`${baseUrl}/.well-known/ard.json`);
    assert.equal(ardRes.status, 200);
    assert.match(ardRes.headers.get('content-type') || '', /application\/json/);
    assert.equal(ardRes.headers.get('access-control-allow-origin'), '*');
    const ardJson = (await ardRes.json()) as { entries: Array<{ identifier: string }> };
    assert.ok(Array.isArray(ardJson.entries) && ardJson.entries.length >= 3);
  } finally {
    await close();
  }
});

test('parseSafeJsonResponse treats Vercel plain-text/HTML 404 or 502 responses as fallback-eligible and preserves JSON errors', async () => {
  await assert.rejects(
    parseSafeJsonResponse(
      new Response('The page could not be found\n\nNOT_FOUND', {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })
    ),
    (err: unknown) => err instanceof ApiHtmlFallbackError && err.status === 404
  );

  await assert.rejects(
    parseSafeJsonResponse(
      new Response('', {
        status: 502,
      })
    ),
    (err: unknown) => err instanceof ApiHtmlFallbackError && err.status === 502
  );

  await assert.rejects(
    parseSafeJsonResponse(
      new Response(JSON.stringify({ error: 'Prompt is required.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })
    ),
    (err: unknown) => err instanceof ApiRequestError && err.message === 'Prompt is required.'
  );
});
