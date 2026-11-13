/**
 * furniture.js — the FurnitureItem model: one rectangular piece in the room.
 *
 * Role: holds a piece's identity, size, rotation and position (inches, top-left
 * corner of its rotated footprint) and knows how to move and rotate itself
 * without leaving the room. Used by Planner; no DOM. Tested in
 * tests/furniture.test.js.
 */

import { MIN_PIECE_IN, MAX_PIECE_IN } from "./constants.js";
import { clampPosition, normalizeRotation, rotatedSize, parseDimension } from "./geometry.js";

/**
 * Name patterns that change how a piece behaves or is drawn. Whole words
 * only (singular or plural), so "Bedside table", "Rugby ball" and "Fancy
 * chair" are ordinary pieces.
 */
const RUG_PATTERN = /\brugs?\b/i;   // furniture sits on rugs, so they never count as overlapping
const BED_PATTERN = /\bbeds?\b/i;   // beds get a headboard bar so orientation is visible
const ROUND_PATTERN = /\bfans?\b/i; // fans are drawn as circles

/** One rectangular piece of furniture: identity, size, rotation and position, all in inches. */
export class FurnitureItem {
  /**
   * Create a piece. The position is taken as given; Planner clamps it into
   * the room.
   *
   * @param {object} spec
   * @param {number} spec.id    unique positive integer within a planner
   * @param {string} spec.name  display name
   * @param {number} spec.w     unrotated width, inches
   * @param {number} spec.h     unrotated depth, inches
   * @param {number} [spec.rot=0] rotation, degrees (normalized to 0/90/180/270)
   * @param {number} [spec.x=0] left edge of the rotated footprint, inches
   * @param {number} [spec.y=0] top edge of the rotated footprint, inches
   * @throws {RangeError} if w or h is outside MIN_PIECE_IN..MAX_PIECE_IN
   */
  constructor({ id, name, w, h, rot = 0, x = 0, y = 0 }) {
    if (parseDimension(w, MIN_PIECE_IN, MAX_PIECE_IN) === null
      || parseDimension(h, MIN_PIECE_IN, MAX_PIECE_IN) === null) {
      throw new RangeError(`Invalid piece size ${w} × ${h} in`);
    }
    this.id = id;
    this.name = name;
    this.w = w;
    this.h = h;
    this.rot = normalizeRotation(rot);
    this.x = x;
    this.y = y;
  }

  /** @returns {{w: number, h: number}} footprint after rotation */
  get size() {
    return rotatedSize(this.w, this.h, this.rot);
  }

  /** @returns {{w: number, h: number}} footprint after rotation, rounded to whole inches for display */
  get roundedSize() {
    const { w, h } = this.size;
    return { w: Math.round(w), h: Math.round(h) };
  }

  /**
   * The size shown on the sheet and in the Selected panel: the footprint as
   * drawn, width (left to right) × depth (top to bottom), so both places and
   * the custom-piece W / D fields read the same way.
   *
   * @returns {string} e.g. "42×24″"
   */
  get sizeLabel() {
    const { w, h } = this.roundedSize;
    return `${w}×${h}″`;
  }

  /** @returns {{x: number, y: number, w: number, h: number}} footprint rect in room coordinates */
  get rect() {
    const { w, h } = this.size;
    return { x: this.x, y: this.y, w, h };
  }

  /** @returns {boolean} true for rugs (ignored by overlap checks, drawn dashed) */
  get isRug() {
    return RUG_PATTERN.test(this.name);
  }

  /** @returns {boolean} true for beds (drawn with a headboard bar) */
  get isBed() {
    return BED_PATTERN.test(this.name);
  }

  /** @returns {boolean} true for pieces drawn as circles */
  get isRound() {
    return ROUND_PATTERN.test(this.name);
  }

  /**
   * Does the piece fit in the room in its current orientation?
   *
   * @param {import("./room.js").Room} room
   * @returns {boolean}
   */
  fitsIn(room) {
    const { w, h } = this.size;
    return w <= room.widthIn && h <= room.depthIn;
  }

  /**
   * Move to (x, y), then clamp so the footprint stays inside the walls.
   *
   * @param {number} x  desired left edge, inches
   * @param {number} y  desired top edge, inches
   * @param {import("./room.js").Room} room
   * Side effects: mutates x / y.
   */
  moveTo(x, y, room) {
    const { w, h } = this.size;
    const clamped = clampPosition(x, y, w, h, room.widthIn, room.depthIn);
    this.x = clamped.x;
    this.y = clamped.y;
  }

  /**
   * Re-apply the wall clamp at the current position (after a room resize).
   *
   * @param {import("./room.js").Room} room
   * Side effects: may mutate x / y.
   */
  clampInto(room) {
    this.moveTo(this.x, this.y, room);
  }

  /**
   * Turn a quarter turn clockwise, keeping the top-left corner where it was,
   * then clamp in case the new footprint pokes through a wall.
   *
   * @param {import("./room.js").Room} room
   * Side effects: mutates rot, and possibly x / y.
   */
  rotate(room) {
    this.rot = normalizeRotation(this.rot + 90);
    this.clampInto(room);
  }

  /** @returns {{id, name, w, h, rot, x, y}} plain object for saving */
  toJSON() {
    const { id, name, w, h, rot, x, y } = this;
    return { id, name, w, h, rot, x, y };
  }
}
