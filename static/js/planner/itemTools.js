/**
 * A small card floating just above the selected item in the 3D view: its
 * name and size, Rotate and Delete buttons, and why it doesn't fit or why the
 * last action didn't happen. It replaced the side panel's "Selected" section
 * (2026-11-26), so everything about an item is where you're looking (Claire).
 *
 * Like the wall labels (labels.js), the toolbar is an ordinary HTML element
 * over the canvas. Each frame we "project" the point just above the item's
 * top through the camera to find where it is on screen, and move the toolbar
 * there. It follows the item while it's dragged, and the view while it turns.
 *
 * The buttons call layout.rotate and layout.remove, the same as the R and
 * Delete keys, so the rules, the "No room to turn it here" note and the
 * delete animation all work the same.
 */

import * as THREE from "three";
import { formatFeetInches } from "../shared/units.js";

const LIFT = 4;    // inches above the item's top, so the card never covers it
const MARGIN = 8;  // pixels the card keeps from the edges of the 3D view

/**
 * Wire up the #item-tools toolbar in `container` (the element around the canvas).
 *
 * @param {HTMLElement} container
 * @param {ReturnType<import("./layout.js").createLayout>} layout
 * @returns {{update: (camera: THREE.Camera) => void}}
 */
export function createItemTools(container, layout) {
  const toolbar = container.querySelector("#item-tools");
  const nameText = toolbar.querySelector("#item-tools-name");
  const sizeText = toolbar.querySelector("#item-tools-size");
  const issueText = toolbar.querySelector("#item-tools-issue");
  const noteText = toolbar.querySelector("#item-tools-note");
  const point = new THREE.Vector3();

  /**
   * Fill in the card's words after every change. A note (e.g. "No room to
   * turn it here") shows until the next change.
   * @param {{note?: string | null}} [change]
   */
  function fill(change = {}) {
    const entry = layout.selected();
    if (!entry) return;
    const { name, width, depth, height } = entry.item;
    nameText.textContent = name;
    sizeText.textContent = `${formatFeetInches(width)} × ${formatFeetInches(depth)}, ${formatFeetInches(height)} tall`;
    sizeText.title = "width × depth, and height";
    issueText.hidden = !entry.issue;
    issueText.textContent = entry.issue ? `⚠ ${entry.issue}` : "";
    noteText.hidden = !change.note;
    noteText.textContent = change.note ?? "";
  }
  layout.onChange(fill);

  toolbar.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-tool]");
    const entry = layout.selected();
    if (!button || !entry) {
      return;
    }
    if (button.dataset.tool === "rotate") {
      layout.rotate(entry);
    } else if (button.dataset.tool === "delete") {
      layout.remove(entry);
    }
  });
  // Clicks on the toolbar are for its buttons, not for the 3D view under it.
  toolbar.addEventListener("pointerdown", (event) => event.stopPropagation());

  /**
   * Put the toolbar above the selected item, or hide it. Called every frame.
   * @param {THREE.Camera} camera
   */
  function update(camera) {
    const entry = layout.selected();
    if (!entry) {
      toolbar.hidden = true;
      return;
    }
    const { group, item } = entry;
    // project() turns a 3D point into screen coordinates from -1 to 1
    // (x right, y up); z above 1 means the point is behind the camera.
    point.set(group.position.x, group.position.y + item.height + LIFT, group.position.z).project(camera);
    const x = ((point.x + 1) / 2) * container.clientWidth;
    const y = ((1 - point.y) / 2) * container.clientHeight;
    const onScreen = point.z < 1 && x >= 0 && x <= container.clientWidth && y >= 0 && y <= container.clientHeight;
    toolbar.hidden = !onScreen;
    if (onScreen) {
      // Keep the whole card inside the 3D view: it's centred above (x, y),
      // so clamp x by half its width, and y so its top stays on screen.
      const half = toolbar.offsetWidth / 2;
      const left = Math.min(Math.max(x, half + MARGIN), container.clientWidth - half - MARGIN);
      const top = Math.max(y, toolbar.offsetHeight + MARGIN + 6);
      toolbar.style.left = `${left}px`;
      toolbar.style.top = `${top}px`;
    }
  }

  return { update };
}
