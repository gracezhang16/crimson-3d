/**
 * Click a door to open it, click again to close it (Claire, 2026-12-02).
 *
 * Purely for fun and for seeing how a door swings over its door zone: door
 * positions aren't saved and don't affect the furniture rules.
 *
 * Which door was clicked? Raycasting (as in interaction.js): a ray is shot
 * from the camera through the clicked pixel, and three.js lists every object
 * it passes through, nearest first. If the nearest one is part of a door, the
 * door turns. If a piece of furniture is in front, the click is the
 * furniture's (interaction.js selects it), so the door stays as it is.
 */

import * as THREE from "three";
import { swing } from "./animate.js";

const CLICK_TOLERANCE = 5; // pixels the pointer may move and still count as a click

/**
 * True if an object and everything it hangs from are visible. Raycasting
 * doesn't skip hidden objects by itself, and a door on a wall that has
 * dropped to a stub is hidden.
 */
function shown(object) {
  for (let o = object; o; o = o.parent) {
    if (!o.visible) return false;
  }
  return true;
}

/**
 * Make the room's doors clickable.
 *
 * @param {object} options
 * @param {HTMLCanvasElement} options.canvas
 * @param {THREE.Camera} options.camera
 * @param {THREE.Group[]} options.doors - door pivots, from buildRoom()
 * @param {() => THREE.Object3D[]} options.pickables - the furniture (layout.pickables)
 * @param {ReturnType<import("./animate.js").createAnimator>} options.animator
 */
export function attachDoors({ canvas, camera, doors, pickables, animator }) {
  if (!doors.length) return;
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let pressedAt = null;

  /** The door pivot under the pointer, if a door is the nearest thing there. */
  function doorUnder(event) {
    const rect = canvas.getBoundingClientRect();
    // Pixel position -> -1..1 across the canvas, y up, as setFromCamera expects.
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects([...doors, ...pickables()], true).find((h) => shown(h.object));
    for (let o = hit?.object; o; o = o.parent) {
      if (o.userData.door) return o;
    }
    return null;
  }

  canvas.addEventListener("pointerdown", (event) => {
    pressedAt = event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
  });
  canvas.addEventListener("pointerup", (event) => {
    const click = pressedAt && Math.hypot(event.clientX - pressedAt.x, event.clientY - pressedAt.y) < CLICK_TOLERANCE;
    pressedAt = null;
    const door = click && doorUnder(event);
    if (door) {
      const state = door.userData.door;
      state.open = !state.open;
      swing(animator, door, state.open ? state.openAngle : 0);
    }
  });
  // A pointing-hand cursor over a door shows it can be clicked.
  canvas.addEventListener("pointermove", (event) => {
    if (event.buttons === 0) {
      canvas.style.cursor = doorUnder(event) ? "pointer" : "";
    }
  });
}
