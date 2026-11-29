const test = require('node:test');
const assert = require('node:assert/strict');
const {
  VISUAL_INSETS,
  applyMagneticDrag,
  applyMagneticRelease,
  getAxisEdges
} = require('../src/main/magnetic-snap');

const WORK_AREA = { x: 0, y: 0, width: 1536, height: 864 };
const WIN_SIZE = { width: 144, height: 109 };

test('applyMagneticDrag latches cleanly onto screen borders using visual insets', () => {
  const edgesX = getAxisEdges(0, WORK_AREA.width, WIN_SIZE.width, VISUAL_INSETS.left, VISUAL_INSETS.right);
  const edgesY = getAxisEdges(0, WORK_AREA.height, WIN_SIZE.height, VISUAL_INSETS.top, VISUAL_INSETS.bottom);

  // Drag gently near bottom-right corner
  let res = applyMagneticDrag({
    rawX: edgesX.max - 10,
    rawY: edgesY.max - 12,
    windowSize: WIN_SIZE,
    workArea: WORK_AREA,
    state: {}
  });
  assert.equal(res.x, edgesX.max);
  assert.equal(res.y, edgesY.max);
  assert.equal(res.state.snappedX, 'max');
  assert.equal(res.state.snappedY, 'max');

  // Drag gently near top-left corner
  res = applyMagneticDrag({
    rawX: edgesX.min + 8,
    rawY: edgesY.min + 6,
    windowSize: WIN_SIZE,
    workArea: WORK_AREA,
    state: {}
  });
  assert.equal(res.x, edgesX.min);
  assert.equal(res.y, edgesY.min);
  assert.equal(res.state.snappedX, 'min');
  assert.equal(res.state.snappedY, 'min');
});

test('applyMagneticDrag releases without resistance when forcefully moved past border', () => {
  const edgesX = getAxisEdges(0, WORK_AREA.width, WIN_SIZE.width, VISUAL_INSETS.left, VISUAL_INSETS.right);

  // First latch onto right border
  let res = applyMagneticDrag({
    rawX: edgesX.max - 4,
    rawY: 300,
    windowSize: WIN_SIZE,
    workArea: WORK_AREA,
    state: {}
  });
  assert.equal(res.x, edgesX.max);

  // Now forcefully push fast past the right border (e.g. toward another monitor)
  res = applyMagneticDrag({
    rawX: edgesX.max + 30,
    rawY: 300,
    windowSize: WIN_SIZE,
    workArea: WORK_AREA,
    state: res.state
  });
  assert.equal(res.x, edgesX.max + 30);
  assert.equal(res.state.snappedX, null);
  assert.equal(res.state.bypassedX, 'max');

  // Releasing past the border never pulls it back
  const released = applyMagneticRelease({
    rawX: edgesX.max + 30,
    rawY: 300,
    currentX: res.x,
    currentY: res.y,
    vx: 15,
    vy: 0,
    windowSize: WIN_SIZE,
    workArea: WORK_AREA,
    state: res.state
  });
  assert.equal(released.x, edgesX.max + 30);
});

test('applyMagneticDrag releases smoothly when pulled back inward past breakaway', () => {
  const edgesX = getAxisEdges(0, WORK_AREA.width, WIN_SIZE.width, VISUAL_INSETS.left, VISUAL_INSETS.right);

  let res = applyMagneticDrag({
    rawX: edgesX.min + 5,
    rawY: 300,
    windowSize: WIN_SIZE,
    workArea: WORK_AREA,
    state: {}
  });
  assert.equal(res.x, edgesX.min);

  res = applyMagneticDrag({
    rawX: edgesX.min + 28,
    rawY: 300,
    windowSize: WIN_SIZE,
    workArea: WORK_AREA,
    state: res.state
  });
  assert.equal(res.x, edgesX.min + 28);
  assert.equal(res.state.snappedX, null);
});

test('applyMagneticRelease latches when thrown toward a border within throw range', () => {
  const edgesX = getAxisEdges(0, WORK_AREA.width, WIN_SIZE.width, VISUAL_INSETS.left, VISUAL_INSETS.right);
  const edgesY = getAxisEdges(0, WORK_AREA.height, WIN_SIZE.height, VISUAL_INSETS.top, VISUAL_INSETS.bottom);

  const released = applyMagneticRelease({
    rawX: edgesX.max - 26,
    rawY: edgesY.min + 24,
    currentX: edgesX.max - 26,
    currentY: edgesY.min + 24,
    vx: 12,
    vy: -10,
    windowSize: WIN_SIZE,
    workArea: WORK_AREA,
    state: {}
  });
  assert.equal(released.x, edgesX.max);
  assert.equal(released.y, edgesY.min);
});
