const test = require('node:test');
const assert = require('node:assert/strict');
const { computeFlyoutBounds } = require('../src/main/flyout-bounds');

const WORK_AREA = { x: 0, y: 0, width: 1920, height: 1040 };
const FLYOUT = { width: 212, height: 188 };

test('computeFlyoutBounds places flyout to the right when space allows', () => {
  const main = { x: 300, y: 500, width: 144, height: 108 };
  const pos = computeFlyoutBounds(main, FLYOUT, WORK_AREA, 6);
  assert.deepEqual(pos, { x: 450, y: 420 });
});

test('computeFlyoutBounds flips to the left near the right screen edge', () => {
  const main = { x: 1744, y: 900, width: 144, height: 108 };
  const pos = computeFlyoutBounds(main, FLYOUT, WORK_AREA, 6);
  assert.deepEqual(pos, { x: 1526, y: 820 });
});

test('computeFlyoutBounds falls back above and clamps inside narrow workArea', () => {
  const narrow = { x: 100, y: 40, width: 320, height: 400 };
  const main = { x: 180, y: 300, width: 144, height: 108 };
  const pos = computeFlyoutBounds(main, FLYOUT, narrow, 6);
  assert.deepEqual(pos, { x: 112, y: 106 });
});
