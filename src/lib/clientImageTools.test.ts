import test from 'node:test';
import assert from 'node:assert/strict';
import { computeResizeDimensions, computeRoundedRadiusPx } from './clientImageTools';

test('computeResizeDimensions locks aspect ratio when width is provided', () => {
  const dims = computeResizeDimensions({
    srcWidth: 1200,
    srcHeight: 800,
    targetWidth: 600,
    lockAspect: true,
  });
  assert.deepEqual(dims, { width: 600, height: 400 });
});

test('computeResizeDimensions supports percentage scaling and caps at 4096px', () => {
  assert.deepEqual(
    computeResizeDimensions({
      srcWidth: 1000,
      srcHeight: 500,
      lockAspect: true,
      scalePercent: 50,
    }),
    { width: 500, height: 250 }
  );

  assert.deepEqual(
    computeResizeDimensions({
      srcWidth: 3000,
      srcHeight: 2000,
      lockAspect: true,
      scalePercent: 200,
    }),
    { width: 4096, height: 4000 }
  );
});

test('computeRoundedRadiusPx computes rounded rectangle and circle mask bounds', () => {
  assert.deepEqual(computeRoundedRadiusPx(800, 600, 10, false), {
    width: 800,
    height: 600,
    radiusPx: 60,
  });

  assert.deepEqual(computeRoundedRadiusPx(800, 600, 10, true), {
    width: 600,
    height: 600,
    radiusPx: 300,
  });
});
