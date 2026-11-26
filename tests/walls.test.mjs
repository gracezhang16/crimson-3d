// Tests for solid walls (static/js/planner/walls.js).
// Run with: node --test tests/*.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";

import { confineMove, currentRoom, fitsRoom, placeInside, roomAt } from "../static/js/planner/walls.js";
import { footprintBox, insideRoom } from "../static/js/planner/rules.js";

const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
// Bedroom A (0-120) and a common room (125-305), with a 5 in wall between them.
const BEDROOM = rect(0, 0, 120, 144);
const COMMON = rect(125, 0, 180, 144);
const SUITE = [BEDROOM, COMMON];
const DESK = { width: 42, depth: 24 };
const L_ROOM = [[0, 0], [120, 0], [120, 60], [60, 60], [60, 144], [0, 144]];

test("roomAt and currentRoom find the room an item is in", () => {
  assert.equal(roomAt({ x: 60, y: 70 }, SUITE), 0);
  assert.equal(roomAt({ x: 200, y: 70 }, SUITE), 1);
  assert.equal(roomAt({ x: 122, y: 70 }, SUITE), null);           // inside the wall
  // Centre in the wall: the room with more of the footprint (the desk reaches 21 in each way).
  assert.equal(currentRoom({ x: 122, y: 70, rotation: 0 }, DESK, SUITE), 0);
  assert.equal(currentRoom({ x: 500, y: 500, rotation: 0 }, DESK, SUITE), null);
});

test("a move towards the next room stops at the wall", () => {
  const moved = confineMove({ x: 60, y: 70, rotation: 0 }, { x: 180, y: 70 }, DESK, SUITE);
  assert.deepEqual(moved, { x: 99, y: 70, pushedIntoRoom: true });   // east edge flush with the wall at 120
});

test("a move within the room is untouched, and pushing at an outside wall isn't 'into a room'", () => {
  assert.deepEqual(confineMove({ x: 60, y: 70, rotation: 0 }, { x: 70, y: 80 }, DESK, SUITE), { x: 70, y: 80, pushedIntoRoom: false });
  assert.deepEqual(confineMove({ x: 60, y: 70, rotation: 0 }, { x: 60, y: -40 }, DESK, SUITE), { x: 60, y: 12, pushedIntoRoom: false });
});

test("in an L-shaped room the item can't cut across the missing corner", () => {
  // Desk in the bottom-left leg, dragged towards the notch (the empty top-right corner's inside).
  const spot = placeInside({ x: 90, y: 100 }, DESK, 0, L_ROOM);
  assert.ok(insideRoom(footprintBox({ ...spot, rotation: 0 }, DESK), L_ROOM));
  assert.deepEqual(spot, { x: 39, y: 100 }); // 51 in left into the leg beats 52 in up into the top
});

test("items too big for their room, or outside every room, aren't held in", () => {
  const huge = { width: 200, depth: 30 };
  assert.equal(fitsRoom(huge, 0, BEDROOM), false);
  assert.equal(placeInside({ x: 60, y: 70 }, huge, 0, BEDROOM), null);
  assert.deepEqual(confineMove({ x: 60, y: 70, rotation: 0 }, { x: 200, y: 70 }, huge, SUITE), { x: 200, y: 70, pushedIntoRoom: false });
  assert.deepEqual(confineMove({ x: 500, y: 500, rotation: 0 }, { x: 510, y: 500 }, DESK, SUITE), { x: 510, y: 500, pushedIntoRoom: false });
});
