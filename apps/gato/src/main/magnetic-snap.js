const VISUAL_INSETS = {
  left: 4,
  top: 1,
  right: 1,
  bottom: 8
};

const SNAP_ENGAGE_PX = 16;
const SNAP_BREAKAWAY_PX = 20;
const FORCEFUL_SPEED_PX = 26;
const THROW_SNAP_PX = 34;

/**
 * Computes the aligned min/max window positions on one axis so the visible widget
 * silhouette sits flush against the workArea borders.
 */
function getAxisEdges(workStart, workSpan, windowSpan, insetStart, insetEnd) {
  return {
    min: Math.round(workStart - insetStart),
    max: Math.round(workStart + workSpan - (windowSpan - insetEnd))
  };
}

function updateAxisDrag({ rawPos, prevRawPos, edges, prevSnapped, prevBypassed }) {
  const delta = prevRawPos === null ? 0 : rawPos - prevRawPos;
  const speed = Math.abs(delta);
  const { min, max } = edges;

  if (prevSnapped === 'min') {
    if (rawPos > min + SNAP_BREAKAWAY_PX) {
      return { pos: rawPos, snapped: null, bypassed: null };
    }
    const forcefulPast =
      rawPos < min - SNAP_BREAKAWAY_PX ||
      (delta < 0 && speed >= FORCEFUL_SPEED_PX && rawPos < min - 4);
    if (forcefulPast) {
      return { pos: rawPos, snapped: null, bypassed: 'min' };
    }
    return { pos: min, snapped: 'min', bypassed: null };
  }

  if (prevSnapped === 'max') {
    if (rawPos < max - SNAP_BREAKAWAY_PX) {
      return { pos: rawPos, snapped: null, bypassed: null };
    }
    const forcefulPast =
      rawPos > max + SNAP_BREAKAWAY_PX ||
      (delta > 0 && speed >= FORCEFUL_SPEED_PX && rawPos > max + 4);
    if (forcefulPast) {
      return { pos: rawPos, snapped: null, bypassed: 'max' };
    }
    return { pos: max, snapped: 'max', bypassed: null };
  }

  let bypassed = prevBypassed;
  if (rawPos >= min + SNAP_ENGAGE_PX && rawPos <= max - SNAP_ENGAGE_PX) {
    bypassed = null;
  }

  if (bypassed !== 'min' && Math.abs(rawPos - min) <= SNAP_ENGAGE_PX) {
    if (delta < 0 && speed >= FORCEFUL_SPEED_PX && rawPos < min) {
      return { pos: rawPos, snapped: null, bypassed: 'min' };
    }
    return { pos: min, snapped: 'min', bypassed: null };
  }

  if (bypassed !== 'max' && Math.abs(rawPos - max) <= SNAP_ENGAGE_PX) {
    if (delta > 0 && speed >= FORCEFUL_SPEED_PX && rawPos > max) {
      return { pos: rawPos, snapped: null, bypassed: 'max' };
    }
    return { pos: max, snapped: 'max', bypassed: null };
  }

  return { pos: rawPos, snapped: null, bypassed };
}

function resolveAxisRelease({ rawPos, currentPos, edges, snapped, bypassed, velocity }) {
  const { min, max } = edges;

  if (snapped === 'min') return min;
  if (snapped === 'max') return max;

  // Never pull back if user moved/threw past the border
  if (rawPos < min - 6 || rawPos > max + 6) {
    return currentPos;
  }

  if (bypassed !== 'min') {
    const throwingToMin = velocity <= -3 && rawPos <= min + THROW_SNAP_PX;
    const nearMin = Math.abs(rawPos - min) <= SNAP_ENGAGE_PX;
    if (throwingToMin || nearMin) {
      return min;
    }
  }

  if (bypassed !== 'max') {
    const throwingToMax = velocity >= 3 && rawPos >= max - THROW_SNAP_PX;
    const nearMax = Math.abs(rawPos - max) <= SNAP_ENGAGE_PX;
    if (throwingToMax || nearMax) {
      return max;
    }
  }

  return currentPos;
}

/**
 * Evaluates 2D magnetic border snapping during a drag-move tick.
 */
function applyMagneticDrag({ rawX, rawY, windowSize, workArea, state, insets = VISUAL_INSETS }) {
  const edgesX = getAxisEdges(workArea.x, workArea.width, windowSize.width, insets.left, insets.right);
  const edgesY = getAxisEdges(workArea.y, workArea.height, windowSize.height, insets.top, insets.bottom);

  const nextX = updateAxisDrag({
    rawPos: rawX,
    prevRawPos: state.prevRawX ?? null,
    edges: edgesX,
    prevSnapped: state.snappedX ?? null,
    prevBypassed: state.bypassedX ?? null
  });

  const nextY = updateAxisDrag({
    rawPos: rawY,
    prevRawPos: state.prevRawY ?? null,
    edges: edgesY,
    prevSnapped: state.snappedY ?? null,
    prevBypassed: state.bypassedY ?? null
  });

  return {
    x: Math.round(nextX.pos),
    y: Math.round(nextY.pos),
    state: {
      prevRawX: rawX,
      prevRawY: rawY,
      snappedX: nextX.snapped,
      snappedY: nextY.snapped,
      bypassedX: nextX.bypassed,
      bypassedY: nextY.bypassed
    }
  };
}

/**
 * Computes final resting { x, y } on drag-end, latching throws toward screen edges
 * while leaving forceful drags past the border untouched.
 */
function applyMagneticRelease({
  rawX,
  rawY,
  currentX,
  currentY,
  vx,
  vy,
  windowSize,
  workArea,
  state,
  insets = VISUAL_INSETS
}) {
  const edgesX = getAxisEdges(workArea.x, workArea.width, windowSize.width, insets.left, insets.right);
  const edgesY = getAxisEdges(workArea.y, workArea.height, windowSize.height, insets.top, insets.bottom);

  return {
    x: Math.round(
      resolveAxisRelease({
        rawPos: rawX,
        currentPos: currentX,
        edges: edgesX,
        snapped: state.snappedX ?? null,
        bypassed: state.bypassedX ?? null,
        velocity: vx
      })
    ),
    y: Math.round(
      resolveAxisRelease({
        rawPos: rawY,
        currentPos: currentY,
        edges: edgesY,
        snapped: state.snappedY ?? null,
        bypassed: state.bypassedY ?? null,
        velocity: vy
      })
    )
  };
}

module.exports = {
  FORCEFUL_SPEED_PX,
  SNAP_BREAKAWAY_PX,
  SNAP_ENGAGE_PX,
  THROW_SNAP_PX,
  VISUAL_INSETS,
  applyMagneticDrag,
  applyMagneticRelease,
  getAxisEdges
};
