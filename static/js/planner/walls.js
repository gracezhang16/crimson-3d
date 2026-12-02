/**
 * Walls are solid: furniture stays inside its room (Claire, 2026-11-26).
 *
 * Pure: no three.js, no DOM, so tests/walls.test.mjs runs it under node.
 * layout.js uses it for every move and turn:
 *   - A dragged or nudged item is kept inside the room it's in, sliding
 *     along the wall when pushed against it.
 *   - Holding Shift while dragging carries it through walls into another
 *     room; when it's let go, it settles wholly inside the room it's mostly in.
 *   - An item too big for its room, or outside every room (an old layout),
 *     isn't held in, so nothing can get stuck.
 */

import { footprint, insideRoom, pointInPolygon } from "./rules.js";

/** A footprint box for an item centred at (x, y). */
function boxAt(x, y, half) {
  return { minX: x - half.halfX, minY: y - half.halfY, maxX: x + half.halfX, maxY: y + half.halfY };
}

/** An outline's bounding box. */
function outlineBox(outline) {
  const xs = outline.map(([x]) => x);
  const ys = outline.map(([, y]) => y);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

/**
 * Which room a point is in.
 * @param {{x: number, y: number}} point
 * @param {number[][][]} outlines
 * @returns {number | null} the room's index, or null if it's in no room (a wall, or outside)
 */
export function roomAt(point, outlines) {
  const i = outlines.findIndex((outline) => pointInPolygon([point.x, point.y], outline));
  return i >= 0 ? i : null;
}

/**
 * The room an item belongs to: the one its centre is in, or else (centre in
 * a wall's gap) the one covering most of its footprint.
 *
 * @param {{x: number, y: number, rotation: number}} placement
 * @param {{width: number, depth: number}} item
 * @param {number[][][]} outlines
 * @returns {number | null}
 */
export function currentRoom(placement, item, outlines) {
  const room = roomAt(placement, outlines);
  if (room !== null) return room;
  const box = boxAt(placement.x, placement.y, footprint(item, placement.rotation));
  let best = null;
  let bestArea = 0;
  outlines.forEach((outline, i) => {
    const r = outlineBox(outline);
    const area = Math.max(0, Math.min(box.maxX, r.maxX) - Math.max(box.minX, r.minX))
      * Math.max(0, Math.min(box.maxY, r.maxY) - Math.max(box.minY, r.minY));
    if (area > bestArea) {
      best = i;
      bestArea = area;
    }
  });
  return best;
}

/**
 * Could the item fit in this room at all, turned this way? (Compared with
 * the room's bounding box, so an L-shaped room may still say yes.)
 */
export function fitsRoom(item, rotation, outline) {
  const { halfX, halfY } = footprint(item, rotation);
  const r = outlineBox(outline);
  return halfX * 2 <= r.maxX - r.minX && halfY * 2 <= r.maxY - r.minY;
}

/**
 * The spot nearest `position` where the item is wholly inside the room.
 * Usually that's just a clamp to the room's box (rectangular rooms); for
 * L-shapes it searches outwards in square rings for the nearest spot inside.
 *
 * @param {{x: number, y: number}} position - the wanted centre
 * @param {{width: number, depth: number}} item
 * @param {number} rotation
 * @param {number[][]} outline - the room
 * @returns {{x: number, y: number} | null} null if it can't fit in the room
 */
export function placeInside(position, item, rotation, outline) {
  const half = footprint(item, rotation);
  if (insideRoom(boxAt(position.x, position.y, half), outline)) {
    return { x: position.x, y: position.y };
  }
  if (!fitsRoom(item, rotation, outline)) return null;
  const r = outlineBox(outline);
  const x0 = Math.min(Math.max(position.x, r.minX + half.halfX), r.maxX - half.halfX);
  const y0 = Math.min(Math.max(position.y, r.minY + half.halfY), r.maxY - half.halfY);
  const reach = Math.max(r.maxX - r.minX, r.maxY - r.minY);
  for (let ring = 0; ring <= reach; ring++) {
    let best = null;
    let bestDistance = Infinity;
    for (let dx = -ring; dx <= ring; dx++) {
      const dys = Math.abs(dx) === ring ? Array.from({ length: 2 * ring + 1 }, (_, i) => i - ring) : [-ring, ring];
      for (const dy of dys) {
        const x = x0 + dx;
        const y = y0 + dy;
        const distance = Math.hypot(x - position.x, y - position.y);
        if (distance < bestDistance && insideRoom(boxAt(x, y, half), outline)) {
          best = { x, y };
          bestDistance = distance;
        }
      }
    }
    if (best) return best;
  }
  return null;
}

/**
 * Keep a move inside the item's room.
 *
 * @param {{x: number, y: number, rotation: number}} from - where the item is now
 * @param {{x: number, y: number}} to - where it's being moved
 * @param {{width: number, depth: number}} item
 * @param {number[][][]} outlines - every room's outline
 * @returns {{x: number, y: number, pushedIntoRoom: boolean}} where it can go;
 *   pushedIntoRoom is true when `to` was in another room (so the planner can
 *   say "hold Shift to take it through the wall")
 */
export function confineMove(from, to, item, outlines) {
  const room = currentRoom(from, item, outlines);
  if (room === null || !fitsRoom(item, from.rotation, outlines[room])) {
    return { x: to.x, y: to.y, pushedIntoRoom: false }; // nothing to hold it in
  }
  const target = roomAt(to, outlines);
  const spot = placeInside(to, item, from.rotation, outlines[room]) ?? { x: from.x, y: from.y };
  return { ...spot, pushedIntoRoom: target !== null && target !== room };
}
