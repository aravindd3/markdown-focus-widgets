const test = require('node:test');
const assert = require('node:assert/strict');
const {
  FOCUSED_HEIGHT,
  LIST_HEIGHT,
  VISUAL_INSETS,
  WINDOW_WIDTH,
  applyMagneticDrag,
  applyMagneticRelease,
  computeModeResizeBounds,
  getTargetWindowSize
} = require('../src/main/window-bounds');

test('getTargetWindowSize returns 420x720 / 420x950 on tall screens and clamps list height on 1080p@125%', () => {
  const tallScreen = { x: 0, y: 0, width: 2560, height: 1400 };
  assert.deepEqual(getTargetWindowSize('focused', tallScreen), { width: 420, height: 720 });
  assert.deepEqual(getTargetWindowSize('list', tallScreen), { width: 420, height: 950 });

  const scaledLaptop = { x: 0, y: 0, width: 1536, height: 816 };
  assert.deepEqual(getTargetWindowSize('focused', scaledLaptop), { width: 420, height: 720 });
  assert.deepEqual(getTargetWindowSize('list', scaledLaptop), { width: 420, height: 800 });
});

test('computeModeResizeBounds anchors bottom edge when expanding and stays inside workArea', () => {
  const workArea = { x: 0, y: 0, width: 1920, height: 1040 };
  const focusedBounds = { x: 40, y: 300, width: WINDOW_WIDTH, height: FOCUSED_HEIGHT };

  const listBounds = computeModeResizeBounds(focusedBounds, 'list', workArea);
  assert.equal(listBounds.width, WINDOW_WIDTH);
  assert.equal(listBounds.height, LIST_HEIGHT);
  assert.equal(listBounds.x, 40);
  // Bottom edge 300 + 720 = 1020 -> 1020 - 950 = 70
  assert.equal(listBounds.y, 70);

  const backToFocused = computeModeResizeBounds(listBounds, 'focused', workArea);
  assert.deepEqual(backToFocused, focusedBounds);
});

test('applyMagneticDrag and applyMagneticRelease snap visible typewriter silhouette to screen borders', () => {
  const workArea = { x: 0, y: 0, width: 1920, height: 1040 };
  const windowSize = { width: WINDOW_WIDTH, height: FOCUSED_HEIGHT };
  const targetLeftEdge = -VISUAL_INSETS.left; // -30 aligns 360px chassis flush to x=0

  const drag = applyMagneticDrag({
    rawX: targetLeftEdge + 10,
    rawY: 200,
    windowSize,
    workArea,
    state: {}
  });
  assert.equal(drag.x, targetLeftEdge);

  const release = applyMagneticRelease({
    rawX: targetLeftEdge + 25,
    rawY: 200,
    currentX: targetLeftEdge + 25,
    currentY: 200,
    vx: -6,
    vy: 0,
    windowSize,
    workArea,
    state: {}
  });
  assert.equal(release.x, targetLeftEdge);
});
