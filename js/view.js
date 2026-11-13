/**
 * view.js — PlannerView: draws the planner and turns user input into
 * Planner calls.
 *
 * Role: the only module that touches the DOM. It owns the drawing scale
 * (pixels per inch), renders the SVG sheet (grid, walls, dimension lines) and
 * one absolutely positioned <div> per piece, and handles pointer drags,
 * keyboard shortcuts, form inputs and window resizes. Rendering is a full
 * redraw from the model after every change; with a dorm's worth of furniture
 * that's cheap, and it means the screen can never drift from the data.
 *
 * Created once by main.js. Behavior that needs a real browser is covered by
 * the manual checklist in DESIGN.md.
 */

import {
  CATALOG, GRID_LINE_EVERY_IN, SHEET_MARGIN_PX, MAX_ROOM_WIDTH_PX, MAX_ROOM_HEIGHT_PX,
  BED_HEAD_BAR_PX, NUDGE_STEP_IN, NUDGE_STEP_LARGE_IN, SNAP_GRID_IN, FREE_STEP_IN,
  MIN_ROOM_FT, MAX_ROOM_FT, MIN_PIECE_IN, MAX_PIECE_IN, MAX_NAME_LENGTH,
} from "./constants.js";
import { computeScale, formatNumber } from "./geometry.js";
import { Room } from "./room.js";

const SVG_NS = "http://www.w3.org/2000/svg";

/** Left+right border of the sheet frame (.stage-wrap), so the room never forces a page scroll. */
const STAGE_FRAME_PX = 2;

/** Gap between the dimension line and the wall it measures, and the label offset from that line. */
const DIM_LINE_GAP_PX = 14;
const DIM_LINE_GAP_RIGHT_PX = 16;
const DIM_LABEL_OFFSET_PX = 6;
const DIM_LABEL_OFFSET_RIGHT_PX = 14;

/** Where the headboard bar sits for each rotation (beds' head end starts at the top). */
const HEAD_BAR_STYLE = {
  0: { left: "0", top: "0", width: "100%", height: `${BED_HEAD_BAR_PX}px` },
  90: { right: "0", top: "0", width: `${BED_HEAD_BAR_PX}px`, height: "100%" },
  180: { left: "0", bottom: "0", width: "100%", height: `${BED_HEAD_BAR_PX}px` },
  270: { left: "0", top: "0", width: `${BED_HEAD_BAR_PX}px`, height: "100%" },
};

/**
 * Create an SVG element with attributes and optional text.
 *
 * @param {string} tag  SVG tag name, e.g. "line"
 * @param {Record<string, string|number>} attrs  attributes to set
 * @param {string} [text]  text content (set with textContent)
 * @returns {SVGElement}
 */
function svgEl(tag, attrs, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  if (text != null) node.textContent = text;
  return node;
}

/**
 * Is keyboard focus somewhere the user is typing?
 *
 * @param {Element|null} el  usually document.activeElement
 * @returns {boolean} true for inputs, textareas, selects and contenteditable
 */
function isTypingTarget(el) {
  return !!el && (/^(input|textarea|select)$/i.test(el.tagName) || el.isContentEditable);
}

/** Draws a Planner into index.html and turns pointer, keyboard and form input into Planner calls. */
export class PlannerView {
  /**
   * @param {object} options
   * @param {import("./planner.js").Planner} options.planner  model to draw and edit
   * @param {() => void} options.onChange  called after every finished change (main.js saves here)
   * @throws {Error} if an expected element is missing from index.html
   */
  constructor({ planner, onChange }) {
    this.planner = planner;
    this.onChange = onChange;
    /** Current drawing scale; recomputed on every render from the window width. */
    this.pxPerIn = 1;
    /** Active drag: which piece, where the pointer started, where the piece started. */
    this.drag = null;
    /** True while a resize re-render is waiting for the next animation frame. */
    this.resizeQueued = false;

    const ids = [
      "roomWidth", "roomDepth", "snap", "reset",
      "stageWrap", "sheet", "furnitureLayer",
      "catalog", "customName", "customWidth", "customDepth", "customAdd", "customMsg",
      "readout", "rotate", "remove", "saveStatus",
    ];
    this.el = {};
    for (const id of ids) {
      const node = document.getElementById(id);
      if (!node) throw new Error(`index.html is missing #${id}`);
      this.el[id] = node;
    }
  }

  /**
   * Wire up every control and draw the first frame.
   * Side effects: sets input limits from constants.js, adds DOM event
   * listeners, fills the catalog buttons.
   */
  init() {
    const { el, planner } = this;
    // Limits live in constants.js, not the markup, so the form and the model can't disagree.
    for (const input of [el.roomWidth, el.roomDepth]) Object.assign(input, { min: MIN_ROOM_FT, max: MAX_ROOM_FT });
    for (const input of [el.customWidth, el.customDepth]) Object.assign(input, { min: MIN_PIECE_IN, max: MAX_PIECE_IN });
    el.customName.maxLength = MAX_NAME_LENGTH;
    el.roomWidth.value = formatNumber(planner.room.widthFt);
    el.roomDepth.value = formatNumber(planner.room.depthFt);
    this.updateSnapLabel();

    for (const piece of CATALOG) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = piece.name;
      button.addEventListener("click", () => this.addPiece(piece.name, piece.w, piece.h));
      el.catalog.appendChild(button);
    }

    for (const input of [el.roomWidth, el.roomDepth]) {
      // Focus to blur is one live room edit: the room follows every keystroke,
      // but sizes passed through on the way ("3" while typing "30") don't
      // move furniture for good. See Planner.beginRoomEdit.
      input.addEventListener("focus", () => planner.beginRoomEdit());
      input.addEventListener("input", () => this.applyRoomInput());
      // Enter, or leaving the field: undo a rejected entry, show the size in use.
      input.addEventListener("change", () => this.settleRoomInputs());
      input.addEventListener("blur", () => {
        // Switching to another app or tab blurs the field too. Keep the edit
        // open then, so a half-typed size ("9" on the way to "9.5") doesn't
        // become final while the user looks something up.
        if (!document.hasFocus()) return;
        this.settleRoomInputs();
        planner.endRoomEdit();
      });
    }

    el.snap.addEventListener("click", () => {
      planner.toggleSnap();
      this.updateSnapLabel();
      this.onChange();
    });
    el.reset.addEventListener("click", () => {
      if (!window.confirm("Clear all furniture?")) return;
      planner.clear();
      this.commit();
    });
    el.customAdd.addEventListener("click", () => this.addCustomPiece());
    el.rotate.addEventListener("click", () => { if (planner.rotateSelected()) this.commit(); });
    el.remove.addEventListener("click", () => { if (planner.removeSelected()) this.commit(); });

    el.furnitureLayer.addEventListener("pointerdown", (e) => this.startDrag(e));
    el.furnitureLayer.addEventListener("pointermove", (e) => this.moveDrag(e));
    el.furnitureLayer.addEventListener("pointerup", (e) => this.endDrag(e));
    el.furnitureLayer.addEventListener("pointercancel", (e) => this.endDrag(e));
    el.furnitureLayer.addEventListener("lostpointercapture", (e) => this.endDrag(e));
    el.stageWrap.addEventListener("pointerdown", (e) => {
      // A press on empty floor clears the selection (but not a second finger mid-drag).
      if (this.drag || e.target.closest(".piece")) return;
      planner.select(null);
      this.render();
    });

    document.addEventListener("keydown", (e) => this.handleKey(e));
    window.addEventListener("resize", () => this.queueResize());

    this.render();
  }

  /** Re-render and notify main.js that the layout changed (so it gets saved). */
  commit() {
    this.render();
    this.onChange();
  }

  /**
   * Show the "saving is off" note.
   * Side effects: un-hides #saveStatus.
   */
  showSavingOff() {
    this.el.saveStatus.hidden = false;
  }

  // ---------- input handlers ----------

  /**
   * Add a piece through the planner; show the refusal reason if it doesn't fit.
   *
   * @param {string} name
   * @param {unknown} w  inches
   * @param {unknown} h  inches
   * @returns {boolean} whether the piece was added
   */
  addPiece(name, w, h) {
    const result = this.planner.addPiece(name, w, h);
    this.el.customMsg.textContent = result.ok ? "" : result.reason;
    if (result.ok) this.commit();
    return result.ok;
  }

  /** Read the custom-piece form; clear it on success. */
  addCustomPiece() {
    const { customName, customWidth, customDepth } = this.el;
    if (this.addPiece(customName.value, customWidth.value, customDepth.value)) {
      customName.value = "";
      customWidth.value = "";
      customDepth.value = "";
    }
  }

  /**
   * Apply the room-size fields as the user types. A field is marked invalid
   * only once more typing can't fix it (Room.isPastSaving), so the "1" of
   * "12" doesn't flash red.
   */
  applyRoomInput() {
    const { roomWidth, roomDepth } = this.el;
    this.planner.resizeRoom(roomWidth.value, roomDepth.value);
    for (const input of [roomWidth, roomDepth]) {
      // badInput: text the browser can't read as a number (its value reads as "").
      const flagged = input.validity.badInput || Room.isPastSaving(input.value);
      input.setAttribute("aria-invalid", String(flagged));
    }
    this.commit();
  }

  /**
   * Commit what was typed in the room fields (Enter, or leaving a field). A
   * side whose final value is rejected goes back to its size before the edit
   * (Planner.settleRoomEdit); then both fields show the size in use.
   *
   * Side effects: may resize the room, re-render and save.
   */
  settleRoomInputs() {
    const { roomWidth, roomDepth } = this.el;
    const { widthReverted, depthReverted } = this.planner.settleRoomEdit(roomWidth.value, roomDepth.value);
    this.resetRoomInputs();
    if (widthReverted || depthReverted) this.commit();
  }

  /** Put the room size in use back into both fields and clear invalid marks. */
  resetRoomInputs() {
    for (const [input, value] of [[this.el.roomWidth, this.planner.room.widthFt], [this.el.roomDepth, this.planner.room.depthFt]]) {
      input.value = formatNumber(value);
      input.setAttribute("aria-invalid", "false");
    }
  }

  /** Keep the snap button's label in sync with the planner. */
  updateSnapLabel() {
    this.el.snap.textContent = this.planner.snapEnabled ? `snap: ${SNAP_GRID_IN}″ grid` : `snap: ${FREE_STEP_IN}″ free`;
  }

  /**
   * Keyboard: R rotates, Delete/Backspace removes, arrows nudge (Shift = larger step).
   *
   * @param {KeyboardEvent} e
   * Side effects: may change the selected piece, re-render and save; calls
   * preventDefault only for keys it actually handles.
   */
  handleKey(e) {
    // Leave typing and browser shortcuts alone (Cmd+R must reload, not rotate).
    if (isTypingTarget(document.activeElement) || e.metaKey || e.ctrlKey || e.altKey) return;
    const { planner } = this;
    if (e.key === "r" || e.key === "R") {
      if (planner.rotateSelected()) this.commit();
    } else if (e.key === "Delete" || e.key === "Backspace") {
      if (planner.removeSelected()) {
        e.preventDefault(); // Backspace can mean "go back" in some browsers
        this.commit();
      }
    } else if (e.key.startsWith("Arrow") && planner.selected) {
      e.preventDefault(); // don't scroll the page
      const step = e.shiftKey ? NUDGE_STEP_LARGE_IN : NUDGE_STEP_IN;
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      planner.nudgeSelected(dx, dy);
      this.commit();
    }
  }

  /**
   * Begin dragging the piece under the pointer.
   *
   * @param {PointerEvent} e
   * Side effects: ends any live room edit by blurring the focused field;
   * selects the piece; captures the pointer on the furniture layer (a node
   * that survives re-renders) so the drag keeps tracking even when the
   * pointer leaves the room.
   */
  startDrag(e) {
    // Primary button only (a right-click opens the context menu, not a drag),
    // and one pointer at a time, so a second finger can't take over a drag.
    if (e.button !== 0 || this.drag) return;
    const node = e.target.closest(".piece");
    if (!node) return;
    const item = this.planner.find(Number(node.dataset.id));
    if (!item) return;
    // End any room edit first, or the next keystroke would put this piece back
    // where the edit began. A mouse press moves focus off the field by itself;
    // a touch drag isn't guaranteed to, so blur explicitly.
    if (isTypingTarget(document.activeElement)) document.activeElement.blur();
    this.planner.select(item.id);
    this.drag = {
      pointerId: e.pointerId, id: item.id,
      startX: e.clientX, startY: e.clientY, originX: item.x, originY: item.y,
    };
    this.el.furnitureLayer.setPointerCapture(e.pointerId);
    this.render();
  }

  /**
   * Move the dragged piece by the pointer's travel, converted to inches.
   * Measured from the drag's start (not the last event) so snapping never
   * accumulates rounding error.
   *
   * @param {PointerEvent} e  ignored unless it is from the pointer that started the drag
   * Side effects: moves the piece and re-renders; saving waits for endDrag.
   */
  moveDrag(e) {
    if (!this.drag || e.pointerId !== this.drag.pointerId) return;
    const { id, startX, startY, originX, originY } = this.drag;
    this.planner.dragTo(id,
      originX + (e.clientX - startX) / this.pxPerIn,
      originY + (e.clientY - startY) / this.pxPerIn);
    this.render();
  }

  /**
   * Finish a drag (pointer up, cancelled, or capture lost) and save once.
   *
   * @param {PointerEvent} e  ignored unless it is from the pointer that started the drag
   */
  endDrag(e) {
    if (!this.drag || e.pointerId !== this.drag.pointerId) return;
    this.drag = null;
    this.onChange();
  }

  /** Re-render at most once per frame while the window is being resized. */
  queueResize() {
    if (this.resizeQueued) return;
    this.resizeQueued = true;
    window.requestAnimationFrame(() => {
      this.resizeQueued = false;
      this.render();
    });
  }

  // ---------- drawing ----------

  /**
   * Width available for the room drawing: the viewport minus page padding,
   * sheet margins and frame, capped at MAX_ROOM_WIDTH_PX.
   *
   * @returns {number} pixels
   */
  availableRoomWidth() {
    const body = window.getComputedStyle(document.body);
    const pagePadding = parseFloat(body.paddingLeft) + parseFloat(body.paddingRight);
    const free = document.documentElement.clientWidth - pagePadding
      - SHEET_MARGIN_PX.left - SHEET_MARGIN_PX.right - STAGE_FRAME_PX;
    return Math.min(MAX_ROOM_WIDTH_PX, free);
  }

  /** Redraw everything from the model. */
  render() {
    const { room } = this.planner;
    this.pxPerIn = computeScale(room.widthIn, room.depthIn, this.availableRoomWidth(), MAX_ROOM_HEIGHT_PX);
    this.drawSheet();
    this.drawFurniture();
    this.drawReadout();
  }

  /** Draw the SVG sheet: one-foot grid, walls, and the two dimension lines. */
  drawSheet() {
    const { room } = this.planner;
    const { sheet, furnitureLayer } = this.el;
    const px = (inches) => inches * this.pxPerIn;
    const { left: ox, top: oy } = SHEET_MARGIN_PX;
    const roomW = px(room.widthIn);
    const roomD = px(room.depthIn);
    const sheetW = ox + roomW + SHEET_MARGIN_PX.right;
    const sheetH = oy + roomD + SHEET_MARGIN_PX.bottom;

    sheet.setAttribute("width", sheetW);
    sheet.setAttribute("height", sheetH);
    sheet.setAttribute("viewBox", `0 0 ${sheetW} ${sheetH}`);
    sheet.replaceChildren();

    const grid = svgEl("g", { class: "grid" });
    for (let i = GRID_LINE_EVERY_IN; i < room.widthIn; i += GRID_LINE_EVERY_IN) {
      grid.appendChild(svgEl("line", { x1: ox + px(i), y1: oy, x2: ox + px(i), y2: oy + roomD }));
    }
    for (let i = GRID_LINE_EVERY_IN; i < room.depthIn; i += GRID_LINE_EVERY_IN) {
      grid.appendChild(svgEl("line", { x1: ox, y1: oy + px(i), x2: ox + roomW, y2: oy + px(i) }));
    }
    sheet.appendChild(grid);

    sheet.appendChild(svgEl("rect", { class: "wall", x: ox, y: oy, width: roomW, height: roomD }));

    // Width: line above the room, label centered over it.
    const topY = oy - DIM_LINE_GAP_PX;
    sheet.appendChild(svgEl("line", { class: "dim-line", x1: ox, y1: topY, x2: ox + roomW, y2: topY }));
    sheet.appendChild(svgEl("text", { class: "dim", x: ox + roomW / 2, y: topY - DIM_LABEL_OFFSET_PX, "text-anchor": "middle" },
      `${formatNumber(room.widthFt)} ft`));

    // Depth: line right of the room, label rotated to read along it.
    const rightX = ox + roomW + DIM_LINE_GAP_RIGHT_PX;
    const labelX = rightX + DIM_LABEL_OFFSET_RIGHT_PX;
    const midY = oy + roomD / 2;
    sheet.appendChild(svgEl("line", { class: "dim-line", x1: rightX, y1: oy, x2: rightX, y2: oy + roomD }));
    sheet.appendChild(svgEl("text", { class: "dim", x: labelX, y: midY, "text-anchor": "middle", transform: `rotate(90 ${labelX} ${midY})` },
      `${formatNumber(room.depthFt)} ft`));

    // The furniture layer sits exactly over the room's inside corner.
    Object.assign(furnitureLayer.style, { left: `${ox}px`, top: `${oy}px`, width: `${roomW}px`, height: `${roomD}px` });
  }

  /** Draw one positioned <div> per piece, flagged if it overlaps or doesn't fit. */
  drawFurniture() {
    const { planner } = this;
    const overlapping = planner.overlappingIds();
    const oversized = planner.oversizedIds();
    const nodes = planner.drawOrder().map((item) => {
      const { x, y, w, h } = item.rect;
      const node = document.createElement("div");
      node.className = "piece";
      node.classList.toggle("rug", item.isRug);
      node.classList.toggle("round", item.isRound);
      node.classList.toggle("sel", item.id === planner.selectedId);
      node.classList.toggle("overlap", overlapping.has(item.id) || oversized.has(item.id));
      node.dataset.id = String(item.id);
      Object.assign(node.style, {
        left: `${x * this.pxPerIn}px`, top: `${y * this.pxPerIn}px`,
        width: `${w * this.pxPerIn}px`, height: `${h * this.pxPerIn}px`,
      });

      // textContent, never innerHTML: names are user-typed and come back from storage.
      const size = document.createElement("small");
      size.textContent = item.sizeLabel;
      // One inline wrapper so the <br> breaks the line (a bare <br> inside the
      // flex container would just be another flex item).
      const label = document.createElement("span");
      label.append(item.name, document.createElement("br"), size);
      node.appendChild(label);

      if (item.isBed) {
        const bar = document.createElement("div");
        bar.className = "head";
        Object.assign(bar.style, HEAD_BAR_STYLE[item.rot]);
        node.appendChild(bar);
      }
      return node;
    });
    this.el.furnitureLayer.replaceChildren(...nodes);
  }

  /** Fill the "Selected" panel: name, footprint, and distance to each wall. */
  drawReadout() {
    const { readout } = this.el;
    const item = this.planner.selected;
    if (!item) {
      const muted = document.createElement("span");
      muted.className = "muted";
      muted.textContent = "Nothing selected.";
      readout.replaceChildren(muted);
      return;
    }
    const gap = this.planner.clearancesOf(item);
    const label = (text) => {
      const span = document.createElement("span");
      span.className = "muted";
      span.textContent = text;
      return span;
    };
    const name = document.createElement("b");
    name.textContent = item.name;
    const inches = (n) => `${n.toFixed(0)}″`;
    readout.replaceChildren(
      name, ` — ${item.sizeLabel}`, document.createElement("br"),
      label("left wall:"), ` ${inches(gap.left)} · `, label("right:"), ` ${inches(gap.right)}`,
      document.createElement("br"),
      label("top wall:"), ` ${inches(gap.top)} · `, label("bottom:"), ` ${inches(gap.bottom)}`,
    );
  }
}
