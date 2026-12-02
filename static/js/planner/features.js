/**
 * Wall features in 3D (SPEC.md 4.3): doors, windows, closets, radiators and
 * outlets, plus the faint door zones on the floor. Claire.
 *
 * Features are panels standing just in front of the wall's inner face; no
 * holes are cut in walls (SPEC.md 8.3). Each one is positioned with
 * featureSpan() from shared/geometry.js, the same function the admin
 * builder's preview uses, so both agree on where a feature is.
 *
 * Doors open and close (2026-12-02): each door panel hangs on a "pivot",
 * an empty group placed where the hinge is. Turning the pivot about its
 * vertical axis swings the panel, just as a real door turns on its hinge.
 * doors.js turns them when a door is clicked.
 */

import * as THREE from "three";
import { featureSpan, inwardNormal } from "../shared/geometry.js";
import { zones } from "./rules.js";

const OUTLET_HEIGHT = 12;          // inches above the floor (SPEC.md 4.3)
const DEFAULT_RADIATOR_HEIGHT = 24;
const DEFAULT_RADIATOR_DEPTH = 6;
const FRAME = 2;                   // inches of frame around doors and windows
const DOOR_OPEN_ANGLE = -Math.PI / 2; // a quarter turn, swinging into the room (see makeDoor)
const KNOB_HEIGHT = 36;            // inches above the floor

const COLORS = {
  doorFrame: 0x5e3b1a,
  door: 0x8b5a2b,
  windowFrame: 0xf2f4f7,
  glass: 0x9cc3e6,
  closetFrame: 0xd6d0c4,
  closetDoor: 0xc9b99c,
  radiator: 0x9aa1ad,
  outlet: 0xfafafa,
  doorZone: 0xa51c30,
  knob: 0xc9a227,
};

/**
 * Build every feature of one room of a suite.
 *
 * @param {{outline: number[][], features: object[]}} room
 * @param {Set<number>} [doorways] - walls whose doors are openings between
 *   rooms (room.js cuts them out of the wall): their doors get a panel with
 *   no frame, hung in the opening and starting open, so the suite still
 *   looks connected
 * @returns {{onWall: THREE.Group[], onFloor: THREE.Group, doors: THREE.Group[]}}
 *   onWall[i] holds the panels mounted on wall i (hidden with the wall when
 *   it drops to a stub); onFloor holds radiators and door zones, which stay;
 *   doors are the door pivots, for doors.js to swing open and shut.
 */
export function buildFeatures(room, doorways = new Set()) {
  const { outline, features } = room;
  const onWall = outline.map(() => new THREE.Group());
  const onFloor = new THREE.Group();
  const doors = [];

  for (const feature of features) {
    let object;
    if (feature.kind === "door") {
      const doorway = doorways.has(feature.wall);
      const door = makeDoor(feature.width, feature.height, { frame: !doorway, open: doorway });
      object = door.group;
      doors.push(door.pivot);
    } else {
      object = makeFeature(feature);
    }
    placeOnWall(object, outline, feature);
    (feature.kind === "radiator" ? onFloor : onWall[feature.wall]).add(object);
  }
  // zones() takes a whole suite, so wrap this room as a one-room suite.
  for (const zone of zones({ rooms: [room] }).filter((z) => z.kind === "door")) {
    onFloor.add(makeZoneTint(zone.corners));
  }
  return { onWall, onFloor, doors };
}

/**
 * A door that opens: an optional frame, and a panel hung on a hinge pivot.
 *
 * In the feature's own space (x along the wall, y up, z into the room), the
 * hinge is on the left as seen from inside the room (the -x side), where the
 * door's offset is measured from; there is nowhere in the data to say which
 * side a door is hung. The panel reaches from the hinge to the right (+x).
 * Turning the pivot by DOOR_OPEN_ANGLE (-90°) sends +x to +z, so the door
 * swings into the room, over its door zone (a width × width square).
 *
 * @param {number} width - the door's width, inches
 * @param {number} height
 * @param {{frame: boolean, open: boolean}} options - frame: false for a doorway
 *   between rooms, where the wall is already cut away; open: start open
 * @returns {{group: THREE.Group, pivot: THREE.Group}}
 */
function makeDoor(width, height, { frame, open }) {
  const group = new THREE.Group();
  const panelWidth = frame ? width - 2 * FRAME : width;
  const panelHeight = frame ? height - FRAME : height;
  if (frame) {
    group.add(box(width, height, 0.8, COLORS.doorFrame));
  }
  const pivot = new THREE.Group();
  pivot.position.x = -panelWidth / 2;
  pivot.add(box(panelWidth, panelHeight, 1.4, COLORS.door, { x: panelWidth / 2 }));
  pivot.add(box(2, 2, 1.5, COLORS.knob, { x: panelWidth - 3, y: KNOB_HEIGHT, z: 1.4 })); // the handle
  pivot.rotation.y = open ? DOOR_OPEN_ANGLE : 0;
  pivot.userData.door = { open, openAngle: DOOR_OPEN_ANGLE };
  group.add(pivot);
  return { group, pivot };
}

/**
 * A box with its bottom-centre at (x, y, z) in the feature's own space:
 * x along the wall, y up, z into the room.
 *
 * @returns {THREE.Mesh}
 */
function box(width, height, depth, color, { x = 0, y = 0, z = 0, opacity = 1 } = {}) {
  const material = new THREE.MeshStandardMaterial({ color, transparent: opacity < 1, opacity });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y + height / 2, z + depth / 2);
  return mesh;
}

/**
 * Build one feature in its own space: x runs along the wall from the
 * feature's centre, y is up from the floor, z points into the room from the
 * wall's inner face.
 *
 * @param {object} feature
 * @returns {THREE.Group}
 */
function makeFeature(feature) {
  const group = new THREE.Group();
  const { width = 0, height = 0 } = feature;
  switch (feature.kind) {
    case "window": {
      const { sill } = feature;
      group.add(box(width, height, 0.8, COLORS.windowFrame, { y: sill }));
      group.add(box(width - 2 * FRAME, height - 2 * FRAME, 1, COLORS.glass, { y: sill + FRAME, opacity: 0.65 }));
      group.add(box(width + 4, 1.5, 4, COLORS.windowFrame, { y: sill - 1.5 })); // the sill ledge
      break;
    }
    case "closet": {
      // A frame with two doors side by side, a small gap between them.
      const doorWidth = width / 2 - FRAME - 0.5;
      group.add(box(width, height, 0.8, COLORS.closetFrame));
      for (const side of [-1, 1]) {
        group.add(box(doorWidth, height - FRAME, 1.4, COLORS.closetDoor, { x: side * (doorWidth / 2 + 0.5) }));
      }
      break;
    }
    case "radiator":
      group.add(box(width, feature.height ?? DEFAULT_RADIATOR_HEIGHT,
        feature.depth ?? DEFAULT_RADIATOR_DEPTH, COLORS.radiator));
      break;
    case "outlet":
      group.add(box(3, 4.5, 0.5, COLORS.outlet, { y: OUTLET_HEIGHT - 2.25 }));
      break;
  }
  return group;
}

/**
 * Move a feature from its own space onto its wall: its centre goes to the
 * middle of its span, and it is turned so x runs along the wall and z points
 * into the room.
 *
 * @param {THREE.Object3D} object
 * @param {number[][]} outline
 * @param {object} feature
 */
function placeOnWall(object, outline, feature) {
  const { start, end } = featureSpan(outline, feature);
  const [nx, ny] = inwardNormal(outline, feature.wall);
  const center = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
  object.position.set(center[0] + nx * 0.1, 0, center[1] + ny * 0.1); // a hair in front of the wall
  // The local z axis must point along the inward normal (nx, 0, ny). A turn
  // of angle a about y sends local z to (sin a, 0, cos a), so a = atan2(nx, ny).
  object.rotation.y = Math.atan2(nx, ny);
}

/**
 * A faint tint on the floor showing where a door swings (SPEC.md 4.3).
 *
 * @param {number[][]} corners - plan coordinates, in order
 * @returns {THREE.Mesh}
 */
function makeZoneTint(corners) {
  // Same trick as the floor in room.js: trace with y flipped, then lie flat.
  const shape = new THREE.Shape(corners.map(([x, y]) => new THREE.Vector2(x, -y)));
  const tint = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshBasicMaterial({ color: COLORS.doorZone, transparent: true, opacity: 0.12, depthWrite: false }),
  );
  tint.rotation.x = -Math.PI / 2;
  tint.position.y = 0.2; // just above the floor so the two don't flicker
  return tint;
}
