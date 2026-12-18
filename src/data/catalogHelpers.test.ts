import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { HERO_TOOLS, TOOLS } from './tools';
import {
  DEFAULT_DOCUMENT_TITLE,
  DEFAULT_META_DESCRIPTION,
  filterTools,
  findToolBySlug,
  getDocumentTitleForTool,
  getMetaDescriptionForTool,
  getToolCatalogGroup,
  validateContactInput,
} from './catalogHelpers';

test('TOOLS exposes 51 tools and HERO_TOOLS preserves 14 spiral slots', () => {
  assert.equal(TOOLS.length, 51);
  assert.equal(HERO_TOOLS.length, 14);
});

test('every tool has a unique clean permalink route matching /tools/:toolSlug', () => {
  const routes = new Set<string>();
  for (const tool of TOOLS) {
    assert.equal(tool.route, `/tools/${tool.id}`);
    assert.equal(routes.has(tool.route), false);
    routes.add(tool.route);
  }
  assert.equal(routes.size, 51);
});

test('public/sitemap.xml, robots.txt, llms.txt, and .well-known/ard.json match vercel.json & all 51 tools + legal pages', () => {
  const sitemap = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
  assert.match(sitemap, /<loc>https:\/\/www\.picotools\.tech\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/www\.picotools\.tech\/about<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/www\.picotools\.tech\/privacy-policy<\/loc>/);
  const locs = Array.from(sitemap.matchAll(/<loc>(.*?)<\/loc>/g)).map((m) => m[1]);
  assert.equal(locs.length, TOOLS.length + 3);
  for (const tool of TOOLS) {
    assert.ok(
      locs.includes(`https://www.picotools.tech${tool.route}`),
      `Missing sitemap entry for ${tool.route}`
    );
  }

  const robots = fs.readFileSync(path.resolve(process.cwd(), 'public/robots.txt'), 'utf8');
  assert.match(robots, /User-agent:\s*\*/);
  assert.match(robots, /Allow:\s*\//);
  assert.match(robots, /Sitemap:\s*https:\/\/www\.picotools\.tech\/sitemap\.xml/);

  const llmsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms.txt'), 'utf8');
  assert.match(llmsTxt, /^# Pico Tools/m);
  assert.match(llmsTxt, /https:\/\/www\.picotools\.tech\/\.well-known\/ard\.json/);
  assert.match(llmsTxt, /https:\/\/www\.picotools\.tech\/sitemap\.xml/);
  for (const tool of TOOLS) {
    assert.ok(
      llmsTxt.includes(`https://www.picotools.tech${tool.route}`),
      `Missing llms.txt entry for ${tool.route}`
    );
  }

  const ardManifest = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'public/.well-known/ard.json'), 'utf8')
  ) as {
    entries?: Array<{
      identifier?: string;
      displayName?: string;
      type?: string;
      url?: string;
      representativeQueries?: string[];
    }>;
  };
  assert.ok(Array.isArray(ardManifest.entries) && ardManifest.entries.length >= 3);
  for (const entry of ardManifest.entries) {
    assert.ok(entry.identifier?.startsWith('urn:'));
    assert.ok(entry.displayName && entry.displayName.length > 0);
    assert.ok(entry.type && entry.type.includes('/'));
    assert.ok(entry.url?.startsWith('https://www.picotools.tech/'));
    assert.ok(Array.isArray(entry.representativeQueries) && entry.representativeQueries.length > 0);
  }

  const apiEntry = fs.readFileSync(path.resolve(process.cwd(), 'api/index.ts'), 'utf8');
  assert.match(apiEntry, /createApp/);
  assert.match(apiEntry, /export default app/);

  const vercelConfig = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8')
  ) as {
    headers?: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    rewrites?: Array<{ source: string; destination: string }>;
  };

  const sitemapHeader = vercelConfig.headers?.find((entry) => entry.source === '/sitemap.xml');
  assert.ok(sitemapHeader, 'vercel.json should configure /sitemap.xml headers');
  assert.ok(
    sitemapHeader.headers.some(
      (h) => h.key.toLowerCase() === 'content-type' && h.value.includes('application/xml')
    ),
    'vercel.json should set application/xml Content-Type for /sitemap.xml'
  );

  const llmsHeader = vercelConfig.headers?.find((entry) => entry.source === '/llms.txt');
  assert.ok(llmsHeader, 'vercel.json should configure /llms.txt headers');
  assert.ok(
    llmsHeader.headers.some(
      (h) => h.key.toLowerCase() === 'access-control-allow-origin' && h.value === '*'
    )
  );

  const ardHeader = vercelConfig.headers?.find((entry) => entry.source === '/.well-known/ard.json');
  assert.ok(ardHeader, 'vercel.json should configure /.well-known/ard.json headers');
  assert.ok(
    ardHeader.headers.some(
      (h) => h.key.toLowerCase() === 'content-type' && h.value.includes('application/json')
    )
  );

  const apiRewrite = vercelConfig.rewrites?.find((entry) => entry.source === '/api/(.*)');
  assert.equal(apiRewrite?.destination, '/api/index?__vercel_path=$1');

  const spaRewrite = vercelConfig.rewrites?.find((entry) => entry.destination === '/index.html');
  assert.ok(spaRewrite, 'vercel.json should configure SPA fallback rewrite to /index.html');
  const rewriteRegex = new RegExp(`^${spaRewrite.source}$`);
  assert.equal(rewriteRegex.test('/sitemap.xml'), false);
  assert.equal(rewriteRegex.test('/robots.txt'), false);
  assert.equal(rewriteRegex.test('/llms.txt'), false);
  assert.equal(rewriteRegex.test('/favicon.ico'), false);
  assert.equal(rewriteRegex.test('/favicon.svg'), false);
  assert.equal(rewriteRegex.test('/.well-known/ard.json'), false);
  assert.equal(rewriteRegex.test('/api/health'), false);
  assert.equal(rewriteRegex.test('/tools/word-counter'), true);
  assert.equal(rewriteRegex.test('/tools/pdf-to-image'), true);
  assert.equal(rewriteRegex.test('/about'), true);
  assert.equal(rewriteRegex.test('/privacy-policy'), true);
  assert.equal(rewriteRegex.test('/word-counter'), true);
});

test('findToolBySlug resolves tool slugs cleanly and ignores unknown slugs', () => {
  assert.equal(findToolBySlug(TOOLS, 'word-counter')?.id, 'word-counter');
  assert.equal(findToolBySlug(TOOLS, 'MERGE-PDF')?.id, 'merge-pdf');
  assert.equal(findToolBySlug(TOOLS, '  json-formatter  ')?.id, 'json-formatter');
  assert.equal(findToolBySlug(TOOLS, 'non-existent-tool'), undefined);
  assert.equal(findToolBySlug(TOOLS, undefined), undefined);
});

test('getDocumentTitleForTool & getMetaDescriptionForTool return SEO titles and descriptions', () => {
  assert.equal(getDocumentTitleForTool(null), DEFAULT_DOCUMENT_TITLE);
  assert.equal(getDocumentTitleForTool(undefined), DEFAULT_DOCUMENT_TITLE);
  assert.equal(getMetaDescriptionForTool(null), DEFAULT_META_DESCRIPTION);

  const wordCounter = findToolBySlug(TOOLS, 'word-counter');
  assert.ok(wordCounter);
  assert.equal(
    getDocumentTitleForTool(wordCounter),
    'Word Counter — Readability & Keyword Density | Pico Tools'
  );
  assert.match(getMetaDescriptionForTool(wordCounter), /Word Counter:/);

  const pdfToImage = findToolBySlug(TOOLS, 'pdf-to-image');
  assert.ok(pdfToImage);
  assert.equal(pdfToImage.route, '/tools/pdf-to-image');
});

test('getToolCatalogGroup assigns every tool to a valid catalog group', () => {
  for (const tool of TOOLS) {
    const group = getToolCatalogGroup(tool);
    assert.ok(['pdf', 'image', 'ai', 'data', 'utils'].includes(group));
  }
});

test('filterTools filters accurately by category group, search query, and favorites', () => {
  assert.equal(filterTools(TOOLS, 'all', '').length, 51);
  assert.equal(filterTools(TOOLS, 'pdf', '').length, 9);
  assert.equal(filterTools(TOOLS, 'image', '').length, 26);
  assert.equal(filterTools(TOOLS, 'ai', '').length, 7);
  assert.equal(filterTools(TOOLS, 'data', '').length, 5);
  assert.equal(filterTools(TOOLS, 'utils', '').length, 4);

  const qrMatches = filterTools(TOOLS, 'all', 'vector svg');
  assert.equal(qrMatches.length, 1);
  assert.equal(qrMatches[0].id, 'qr-generator');

  const emptyMatches = filterTools(TOOLS, 'pdf', 'spreadsheet csv');
  assert.equal(emptyMatches.length, 0);

  const favMatches = filterTools(TOOLS, 'all', '', ['json-formatter', 'hash-generator']);
  assert.equal(favMatches.length, 2);
});

test('validateContactInput enforces name, email, and message rules', () => {
  assert.equal(
    validateContactInput({ name: 'A', email: 'a@b.com', message: 'Hello world test' }).valid,
    false
  );
  assert.equal(
    validateContactInput({ name: 'Marco', email: 'not-an-email', message: 'Hello world test' }).valid,
    false
  );
  assert.equal(
    validateContactInput({ name: 'Marco', email: 'marco@picotools.io', message: 'Short' }).valid,
    false
  );
  assert.equal(
    validateContactInput({
      name: 'Marco',
      email: 'marco@picotools.io',
      message: 'Please add batch WebP conversion support.',
    }).valid,
    true
  );
});
