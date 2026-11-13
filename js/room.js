/**
 * room.js — the Room model: a rectangular floor measured in feet.
 *
 * Role: owns the room's size and the only feet -> inches conversion, so the
 * rest of the model can work purely in inches. Used by Planner; never touches
 * the DOM. Tested in tests/room.test.js.
 */

import { INCHES_PER_FOOT, MIN_ROOM_FT, MAX_ROOM_FT } from "./constants.js";
import { parseDimension } from "./geometry.js";

/** A rectangular room, sized in feet, that gives the rest of the model its size in inches. */
export class Room {
  /**
   * @param {number} widthFt  side-to-side size, feet, within MIN_ROOM_FT..MAX_ROOM_FT
   * @param {number} depthFt  front-to-back size, feet, same limits
   * @throws {RangeError} if either side is not a valid room dimension
   */
  constructor(widthFt, depthFt) {
    if (!Room.isValidFeet(widthFt) || !Room.isValidFeet(depthFt)) {
      throw new RangeError(`Invalid room size ${widthFt} × ${depthFt} ft`);
    }
    this.widthFt = widthFt;
    this.depthFt = depthFt;
  }

  /**
   * Is this value usable as a room side?
   *
   * @param {unknown} value  number or numeric string
   * @returns {boolean}
   */
  static isValidFeet(value) {
    return parseDimension(value, MIN_ROOM_FT, MAX_ROOM_FT) !== null;
  }

  /**
   * Should a room side that is still being typed already be flagged? A
   * positive number under MIN_ROOM_FT is not, because it may be the first
   * digit of a valid size ("1" on the way to "12"), and neither is a blank
   * field (about to be retyped). Zero, a negative number, a value over
   * MAX_ROOM_FT, or text that isn't a number can't be fixed by typing more
   * digits after it.
   *
   * @param {unknown} raw  the field's current value
   * @returns {boolean} true when raw is unusable and can't become valid
   */
  static isPastSaving(raw) {
    if (Room.isValidFeet(raw) || (typeof raw === "string" && raw.trim() === "")) return false;
    const value = Number(raw);
    return !Number.isFinite(value) || value <= 0 || value > MAX_ROOM_FT;
  }

  /** @returns {number} width in inches */
  get widthIn() {
    return this.widthFt * INCHES_PER_FOOT;
  }

  /** @returns {number} depth in inches */
  get depthIn() {
    return this.depthFt * INCHES_PER_FOOT;
  }

  /**
   * Change one or both sides. Each side is validated on its own, so a
   * half-typed width doesn't block a good depth.
   *
   * @param {unknown} widthRaw  new width in feet (string or number); invalid -> unchanged
   * @param {unknown} depthRaw  new depth in feet; invalid -> unchanged
   * @returns {{widthOk: boolean, depthOk: boolean}} which sides were accepted
   * Side effects: mutates widthFt / depthFt.
   */
  resize(widthRaw, depthRaw) {
    const width = parseDimension(widthRaw, MIN_ROOM_FT, MAX_ROOM_FT);
    const depth = parseDimension(depthRaw, MIN_ROOM_FT, MAX_ROOM_FT);
    if (width !== null) this.widthFt = width;
    if (depth !== null) this.depthFt = depth;
    return { widthOk: width !== null, depthOk: depth !== null };
  }
}
