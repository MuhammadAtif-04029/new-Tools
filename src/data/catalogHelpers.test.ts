import test from 'node:test';
import assert from 'node:assert/strict';
import { HERO_TOOLS, TOOLS } from './tools';
import {
  filterTools,
  getToolCatalogGroup,
  validateContactInput,
} from './catalogHelpers';

test('TOOLS exposes 50 tools and HERO_TOOLS preserves 14 spiral slots', () => {
  assert.equal(TOOLS.length, 50);
  assert.equal(HERO_TOOLS.length, 14);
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
