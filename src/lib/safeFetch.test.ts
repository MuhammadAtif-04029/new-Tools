import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ApiHtmlFallbackError,
  ApiRequestError,
  isHtmlPayload,
  parseSafeJsonResponse,
} from './safeFetch';

test('isHtmlPayload detects doctype and html fallbacks without misclassifying JSON', () => {
  assert.equal(isHtmlPayload('<!doctype html><html><body>hi</body></html>', 'text/html'), true);
  assert.equal(isHtmlPayload('<html><body>502</body></html>', 'text/plain'), true);
  assert.equal(isHtmlPayload('{"ok":true}', 'application/json'), false);
  assert.equal(isHtmlPayload('{"ok":true}', 'text/html'), false);
});

test('parseSafeJsonResponse handles HTML responses cleanly instead of throwing SyntaxError', async () => {
  const htmlRes = new Response('<!doctype html><html><body>SPA</body></html>', {
    status: 200,
    headers: { 'Content-Type': 'text/html' },
  });
  await assert.rejects(() => parseSafeJsonResponse(htmlRes), (err: unknown) => {
    assert.ok(err instanceof ApiHtmlFallbackError);
    return true;
  });

  const apiErrRes = new Response(JSON.stringify({ error: 'Format is not supported.' }), {
    status: 400,
    headers: { 'Content-Type': 'application/json' },
  });
  await assert.rejects(() => parseSafeJsonResponse(apiErrRes), (err: unknown) => {
    assert.ok(err instanceof ApiRequestError);
    assert.equal(err.message, 'Format is not supported.');
    return true;
  });

  const okRes = new Response(JSON.stringify({ ok: true, id: '123' }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
  const data = await parseSafeJsonResponse<{ ok: boolean; id: string }>(okRes);
  assert.equal(data.ok, true);
  assert.equal(data.id, '123');
});
