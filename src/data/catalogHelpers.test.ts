import test from 'node:test';
import assert from 'node:assert/strict';
import { HERO_TOOLS, TOOLS } from './tools';
import {
  DEFAULT_DOCUMENT_TITLE,
  filterTools,
  findToolBySlug,
  getDocumentTitleForTool,
  getToolCatalogGroup,
  validateContactInput,
} from './catalogHelpers';

test('TOOLS exposes 50 tools and HERO_TOOLS preserves 14 spiral slots', () => {
  assert.equal(TOOLS.length, 50);
  assert.equal(HERO_TOOLS.length, 14);
});

test('every tool has a unique clean permalink route matching /tools/:toolSlug', () => {
  const routes = new Set<string>();
  for (const tool of TOOLS) {
    assert.equal(tool.route, `/tools/${tool.id}`);
    assert.equal(routes.has(tool.route), false);
    routes.add(tool.route);
  }
  assert.equal(routes.size, 50);
});

test('findToolBySlug resolves tool slugs cleanly and ignores unknown slugs', () => {
  assert.equal(findToolBySlug(TOOLS, 'word-counter')?.id, 'word-counter');
  assert.equal(findToolBySlug(TOOLS, 'MERGE-PDF')?.id, 'merge-pdf');
  assert.equal(findToolBySlug(TOOLS, '  json-formatter  ')?.id, 'json-formatter');
  assert.equal(findToolBySlug(TOOLS, 'non-existent-tool'), undefined);
  assert.equal(findToolBySlug(TOOLS, undefined), undefined);
});

test('getDocumentTitleForTool returns tool-specific tab titles and homepage default', () => {
  assert.equal(getDocumentTitleForTool(null), DEFAULT_DOCUMENT_TITLE);
  assert.equal(getDocumentTitleForTool(undefined), DEFAULT_DOCUMENT_TITLE);

  const wordCounter = findToolBySlug(TOOLS, 'word-counter');
  assert.ok(wordCounter);
  assert.equal(
    getDocumentTitleForTool(wordCounter),
    'Word Counter — Readability & Keyword Density | Pico Tools'
  );
});

test('getToolCatalogGroup assigns every tool to a valid catalog group', () => {
  for (const tool of TOOLS) {
    const group = getToolCatalogGroup(tool);
    assert.ok(['pdf', 'image', 'ai', 'data', 'utils'].includes(group));
  }
});

test('filterTools filters accurately by category group, search query, and favorites', () => {
  assert.equal(filterTools(TOOLS, 'all', '').length, 50);
  assert.equal(filterTools(TOOLS, 'pdf', '').length, 8);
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
