import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TALL_RIG,
  WIDE_RIG,
  computeCardPose,
  computeCardSlot,
  computeScrollProgress,
  formatStatAtProgress,
  parseStatValue,
  selectRig,
} from './spiralMath';

test('selectRig switches at 0.85 aspect ratio', () => {
  assert.equal(selectRig(1440, 900), WIDE_RIG);
  assert.equal(selectRig(768, 1024), TALL_RIG);
  assert.equal(selectRig(390, 844), TALL_RIG);
});

test('computeScrollProgress maps runway accurately to 0..13', () => {
  const pinH = 900;
  const mainH = 900 + 13 * 0.46 * 900;
  assert.equal(computeScrollProgress(0, mainH, pinH), 0);
  assert.ok(Math.abs(computeScrollProgress(-(mainH - pinH), mainH, pinH) - 13) < 1e-6);
  assert.ok(Math.abs(computeScrollProgress(-(0.46 * 900), mainH, pinH) - 1) < 1e-6);
});

test('computeCardSlot wraps passed cards into negative X slots', () => {
  assert.equal(computeCardSlot(0, 0), 0);
  assert.equal(computeCardSlot(0, 1), -1);
  assert.equal(computeCardSlot(13, 0), -1);
  assert.equal(computeCardSlot(11, 0), 11);
});

test('computeCardPose flattens curvature when opened and keeps alpha valid', () => {
  const closedPose = computeCardPose({
    index: 0,
    disp: 0,
    warp: 0,
    spin: 0,
    hover: 0,
    openProgress: 0,
    openAmount: 0,
    rig: WIDE_RIG,
  });
  const openPose = computeCardPose({
    index: 0,
    disp: 0,
    warp: 0,
    spin: 0,
    hover: 0,
    openProgress: 1,
    openAmount: 1,
    rig: WIDE_RIG,
  });
  assert.ok(closedPose.curvature > 0.4);
  assert.equal(openPose.curvature, 0);
  assert.equal(openPose.alpha, 1);
  assert.equal(openPose.fog, 0);
});

test('parseStatValue and formatStatAtProgress keep prefix, suffix, decimals, and verbatim specs', () => {
  const stat = parseStatValue('+42%');
  assert.equal(formatStatAtProgress(stat, 0), '+0%');
  assert.equal(formatStatAtProgress(stat, 1), '+42%');

  const decimalStat = parseStatValue('4.9');
  assert.equal(formatStatAtProgress(decimalStat, 1), '4.9');

  for (const code of ['DEFLATE', 'A4', '1-N', '32-bit']) {
    const parsed = parseStatValue(code);
    assert.equal(formatStatAtProgress(parsed, 0), code);
    assert.equal(formatStatAtProgress(parsed, 1), code);
  }
});
