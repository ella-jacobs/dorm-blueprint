/**
 * planner.js — the Planner model: a room, the furniture in it, and the rules
 * for changing them.
 *
 * Role: the one stateful object behind the UI. PlannerView calls its methods
 * in response to clicks, drags and keys, then re-renders from it; main.js
 * saves planner.toJSON() after each finished change. No DOM access, so every
 * rule here is covered by tests/planner.test.js.
 */

import {
  DEFAULT_ROOM_FT, SNAP_GRID_IN, FREE_STEP_IN, SCHEMA_VERSION,
  MIN_PIECE_IN, MAX_PIECE_IN,
} from "./constants.js";
import { snapTo, rectsOverlap, wallClearances, fitOrientation, parseDimension } from "./geometry.js";
import { Room } from "./room.js";
import { FurnitureItem } from "./furniture.js";
import { migrateLayout, cleanName } from "./schema.js";

/** The room, its furniture, the selection and snap setting, and every rule for changing them. */
export class Planner {
  /**
   * @param {object} [state]
   * @param {Room}   [state.room]         defaults to DEFAULT_ROOM_FT
   * @param {FurnitureItem[]} [state.items]
   * @param {number} [state.nextId]       next id to hand out; raised above every item id if lower
   * @param {boolean} [state.snapEnabled] snap drags to SNAP_GRID_IN
   * Side effects: clamps every item into the room.
   */
  constructor({ room, items = [], nextId, snapEnabled = true } = {}) {
    this.room = room ?? new Room(DEFAULT_ROOM_FT.width, DEFAULT_ROOM_FT.depth);
    this.items = items;
    const maxId = items.reduce((max, it) => Math.max(max, it.id), 0);
    this.nextId = Math.max(nextId ?? 0, maxId + 1);
    this.snapEnabled = snapEnabled;
    /** @type {number|null} id of the selected piece; selection is not saved */
    this.selectedId = null;
    /**
     * The open room edit, if any: the room size and every piece's position
     * when it began (see beginRoomEdit).
     * @type {{widthFt: number, depthFt: number, origins: Map<number, {x: number, y: number}>}|null}
     */
    this.roomEdit = null;
    this.items.forEach((it) => it.clampInto(this.room));
  }

  /**
   * Build a planner from any saved blob (or nothing).
   *
   * @param {unknown} raw  parsed JSON from storage, or null
   * @returns {Planner} restored planner, or a fresh default one if raw is unusable
   */
  static fromLayout(raw) {
    const layout = migrateLayout(raw);
    if (!layout) return new Planner();
    return new Planner({
      room: new Room(layout.room.widthFt, layout.room.depthFt),
      items: layout.items.map((spec) => new FurnitureItem(spec)),
      nextId: layout.nextId,
      snapEnabled: layout.snapEnabled,
    });
  }

  /** @returns {object} v2 layout, ready for JSON.stringify (round-trips through fromLayout) */
  toJSON() {
    return {
      version: SCHEMA_VERSION,
      room: { widthFt: this.room.widthFt, depthFt: this.room.depthFt },
      items: this.items.map((it) => it.toJSON()),
      nextId: this.nextId,
      snapEnabled: this.snapEnabled,
    };
  }

  /** @returns {FurnitureItem|null} the selected piece, if any */
  get selected() {
    return this.find(this.selectedId);
  }

  /**
   * Look up a piece by id.
   *
   * @param {number|null} id
   * @returns {FurnitureItem|null} the piece, or null if no piece has that id
   */
  find(id) {
    return this.items.find((it) => it.id === id) ?? null;
  }

  /**
   * Select a piece by id, or clear the selection. Unknown ids clear it.
   *
   * @param {number|null} id
   * Side effects: sets selectedId.
   */
  select(id) {
    this.selectedId = this.find(id) ? id : null;
  }

  /**
   * Add a piece centered in the room and select it. If it only fits turned
   * 90°, it's added turned.
   *
   * @param {unknown} name  display name (blank -> DEFAULT_PIECE_NAME)
   * @param {unknown} w     width in inches (string or number)
   * @param {unknown} h     depth in inches
   * @returns {{ok: true, item: FurnitureItem} | {ok: false, reason: string}}
   * Side effects: on success appends to items, bumps nextId, selects the new piece.
   */
  addPiece(name, w, h) {
    const width = parseDimension(w, MIN_PIECE_IN, MAX_PIECE_IN);
    const depth = parseDimension(h, MIN_PIECE_IN, MAX_PIECE_IN);
    if (width === null || depth === null) {
      return { ok: false, reason: `Enter a width and depth between ${MIN_PIECE_IN} and ${MAX_PIECE_IN} inches.` };
    }
    const rot = fitOrientation(width, depth, this.room.widthIn, this.room.depthIn);
    if (rot === null) {
      return { ok: false, reason: `A ${width}×${depth}″ piece doesn't fit in this room either way.` };
    }
    const item = new FurnitureItem({ id: this.nextId++, name: cleanName(name), w: width, h: depth, rot });
    const { w: fw, h: fh } = item.size;
    item.moveTo(Math.round((this.room.widthIn - fw) / 2), Math.round((this.room.depthIn - fh) / 2), this.room);
    this.items.push(item);
    this.selectedId = item.id;
    return { ok: true, item };
  }

  /**
   * Drag a piece to (x, y): snapped to the grid (or whole inches), then
   * clamped inside the walls.
   *
   * @param {number} id  piece to move
   * @param {number} x  unsnapped left edge, inches (may be outside the room)
   * @param {number} y  unsnapped top edge, inches
   * Side effects: moves the piece. Unknown id is a no-op.
   */
  dragTo(id, x, y) {
    const item = this.find(id);
    if (!item) return;
    const step = this.snapEnabled ? SNAP_GRID_IN : FREE_STEP_IN;
    item.moveTo(snapTo(x, step), snapTo(y, step), this.room);
  }

  /**
   * Nudge the selected piece by an exact amount (keyboard arrows; not snapped,
   * so fine adjustment is always possible).
   *
   * @param {number} dx  inches
   * @param {number} dy  inches
   * @returns {boolean} whether a piece was selected (and moved)
   * Side effects: moves the selected piece, clamped inside the walls.
   */
  nudgeSelected(dx, dy) {
    const item = this.selected;
    if (!item) return false;
    item.moveTo(item.x + dx, item.y + dy, this.room);
    return true;
  }

  /**
   * Turn the selected piece a quarter turn clockwise (kept inside the walls).
   *
   * @returns {boolean} whether a piece was selected (and rotated)
   * Side effects: mutates the selected piece's rot and possibly x / y.
   */
  rotateSelected() {
    const item = this.selected;
    if (!item) return false;
    item.rotate(this.room);
    return true;
  }

  /**
   * Delete the selected piece.
   *
   * @returns {boolean} whether a piece was selected (and removed)
   * Side effects: removes it from items and clears the selection.
   */
  removeSelected() {
    if (!this.selected) return false;
    this.items = this.items.filter((it) => it.id !== this.selectedId);
    this.selectedId = null;
    return true;
  }

  /**
   * Remove every piece. Room size, snap setting and nextId are kept.
   * Side effects: empties items and clears the selection.
   */
  clear() {
    this.items = [];
    this.selectedId = null;
  }

  /**
   * Switch drag snapping between the SNAP_GRID_IN grid and whole inches.
   *
   * @returns {boolean} the new snap setting
   * Side effects: flips snapEnabled (saved with the layout).
   */
  toggleSnap() {
    this.snapEnabled = !this.snapEnabled;
    return this.snapEnabled;
  }

  /**
   * Start a live room edit (PlannerView calls this when a room-size field
   * gains focus). The room resizes on every keystroke, so typing "30" briefly
   * applies 3 ft; until endRoomEdit(), resizeRoom() clamps each piece from
   * where it stood here, so a size passed through on the way isn't permanent.
   * Does nothing if an edit is already open: the field getting focus back
   * after the window did isn't a new edit.
   *
   * Side effects: records the room size and every piece's position.
   */
  beginRoomEdit() {
    if (this.roomEdit) return;
    this.roomEdit = {
      widthFt: this.room.widthFt,
      depthFt: this.room.depthFt,
      origins: new Map(this.items.map((it) => [it.id, { x: it.x, y: it.y }])),
    };
  }

  /**
   * Commit what was typed (PlannerView calls this when a room-size field's
   * value is committed). A side whose final value isn't a valid size goes
   * back to its size when the edit began: typing "5000" applies "5" and "50"
   * on the way, and without this the room would stay 50 ft.
   *
   * @param {unknown} widthRaw  the width field's final value
   * @param {unknown} depthRaw  the depth field's final value
   * @returns {{widthReverted: boolean, depthReverted: boolean}} which sides went back
   * Side effects: may resize the room and move pieces back toward where they
   * stood when the edit began. The edit stays open. Outside an edit, nothing.
   */
  settleRoomEdit(widthRaw, depthRaw) {
    const edit = this.roomEdit;
    if (!edit) return { widthReverted: false, depthReverted: false };
    const widthReverted = !Room.isValidFeet(widthRaw) && this.room.widthFt !== edit.widthFt;
    const depthReverted = !Room.isValidFeet(depthRaw) && this.room.depthFt !== edit.depthFt;
    if (widthReverted || depthReverted) {
      this.resizeRoom(widthReverted ? edit.widthFt : this.room.widthFt,
        depthReverted ? edit.depthFt : this.room.depthFt);
    }
    return { widthReverted, depthReverted };
  }

  /**
   * Finish a live room edit (the field lost focus): the positions the last
   * resize produced become final.
   *
   * Side effects: forgets what beginRoomEdit() recorded.
   */
  endRoomEdit() {
    this.roomEdit = null;
  }

  /**
   * Resize the room (each side validated separately) and pull every piece
   * back inside the new walls. During a live room edit, pieces are clamped
   * from their positions when the edit began (see beginRoomEdit).
   *
   * @param {unknown} widthFt
   * @param {unknown} depthFt
   * @returns {{widthOk: boolean, depthOk: boolean}} which sides were accepted
   * Side effects: mutates the room and may move every piece.
   */
  resizeRoom(widthFt, depthFt) {
    const result = this.room.resize(widthFt, depthFt);
    for (const item of this.items) {
      // A piece added mid-edit has no recorded origin; it starts from where it is.
      const origin = this.roomEdit?.origins.get(item.id) ?? item;
      item.moveTo(origin.x, origin.y, this.room);
    }
    return result;
  }

  /**
   * Pieces in the order to draw them: rugs first, so the furniture standing
   * on a rug is drawn over it and can still be clicked; otherwise the order
   * they were added.
   *
   * @returns {FurnitureItem[]} a new array (sort is stable); items is untouched
   */
  drawOrder() {
    return [...this.items].sort((a, b) => Number(b.isRug) - Number(a.isRug));
  }

  /**
   * Ids of pieces that overlap another non-rug piece.
   *
   * @returns {Set<number>}
   */
  overlappingIds() {
    const solid = this.items.filter((it) => !it.isRug);
    const ids = new Set();
    for (let i = 0; i < solid.length; i++) {
      for (let j = i + 1; j < solid.length; j++) {
        if (rectsOverlap(solid[i].rect, solid[j].rect)) {
          ids.add(solid[i].id);
          ids.add(solid[j].id);
        }
      }
    }
    return ids;
  }

  /**
   * Ids of pieces that poke through a wall in their current orientation
   * (only possible after the room is shrunk).
   *
   * @returns {Set<number>}
   */
  oversizedIds() {
    return new Set(this.items.filter((it) => !it.fitsIn(this.room)).map((it) => it.id));
  }

  /**
   * Distance from a piece to each wall.
   *
   * @param {FurnitureItem} item
   * @returns {{left: number, right: number, top: number, bottom: number}} inches
   */
  clearancesOf(item) {
    return wallClearances(item.rect, this.room.widthIn, this.room.depthIn);
  }
}
