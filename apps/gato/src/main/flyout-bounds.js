/**
 * Computes screen-safe { x, y } bounds for the AMOLED flyout panel next to the mini widget.
 * Prefers placing the flyout to the right or left so Gato stays unobstructed, falling back above/below.
 */
function computeFlyoutBounds(mainBounds, flyoutSize, workArea, gap = 6) {
  const minX = workArea.x;
  const maxX = workArea.x + workArea.width - flyoutSize.width;
  const minY = workArea.y;
  const maxY = workArea.y + workArea.height - flyoutSize.height;

  const clampX = (val) => Math.max(minX, Math.min(maxX, Math.round(val)));
  const clampY = (val) => Math.max(minY, Math.min(maxY, Math.round(val)));

  const rightX = mainBounds.x + mainBounds.width + gap;
  const leftX = mainBounds.x - gap - flyoutSize.width;
  const alignedY = clampY(mainBounds.y + mainBounds.height - flyoutSize.height);

  if (rightX <= maxX) {
    return { x: rightX, y: alignedY };
  }
  if (leftX >= minX) {
    return { x: leftX, y: alignedY };
  }

  const aboveY = mainBounds.y - gap - flyoutSize.height;
  const belowY = mainBounds.y + mainBounds.height + gap;
  const centeredX = clampX(mainBounds.x + mainBounds.width - flyoutSize.width);

  if (aboveY >= minY) {
    return { x: centeredX, y: aboveY };
  }
  return { x: centeredX, y: clampY(belowY) };
}

module.exports = {
  computeFlyoutBounds
};
