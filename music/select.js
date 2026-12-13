// Selecting many items: ranges from an anchor, with keyboard, mouse and a dragged finger. No page access here.

/** Ids from a to b in the order shown, both included (either way round). */
export function range(order, a, b) {
  const i = order.indexOf(a), j = order.indexOf(b);
  if (i < 0 || j < 0) return [];
  return order.slice(Math.min(i, j), Math.max(i, j) + 1);
}
/** The selection while a range is being drawn: what was selected before, plus anchor..to. Moving back shrinks it. */
export function withRange(before, order, anchor, to) {
  return new Set([...before, ...range(order, anchor, to)]);
}
/** The cursor after a key: ArrowUp/Down by one, PageUp/Down by a page, Home/End to the ends. */
export function moveCursor(order, cursor, key, page = 10) {
  if (!order.length) return null;
  const i = Math.max(0, order.indexOf(cursor));
  const to = { ArrowDown: i + 1, ArrowUp: i - 1, PageDown: i + page, PageUp: i - page, Home: 0, End: order.length - 1 }[key];
  if (to === undefined) return cursor;
  return order[Math.max(0, Math.min(order.length - 1, cursor === null || cursor === undefined ? 0 : to))];
}
/** How fast the list scrolls by itself while a finger drags a range near its top or bottom edge (px per frame; - up). */
export const EDGE_PX = 64, EDGE_MAX_SPEED = 18;
export function edgeSpeed(y, top, bottom) {
  if (y < top + EDGE_PX) return -Math.ceil(EDGE_MAX_SPEED * Math.min(1, (top + EDGE_PX - y) / EDGE_PX));
  if (y > bottom - EDGE_PX) return Math.ceil(EDGE_MAX_SPEED * Math.min(1, (y - (bottom - EDGE_PX)) / EDGE_PX));
  return 0;
}
