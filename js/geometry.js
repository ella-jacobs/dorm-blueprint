/**
 * geometry.js — pure math for laying rectangles out in a rectangular room.
 *
 * Role: the rules every other module leans on — input parsing, snapping,
 * rotation, clamping to walls, overlap, wall clearances, and drawing scale.
 * No DOM, no state, no side effects, so it is tested directly by
 * tests/geometry.test.js.
 *
 * Coordinates: origin at the room's top-left inside corner, x to the right,
 * y down, all in inches. A rect is { x, y, w, h } with w/h already rotated.
 */

import { ROTATIONS, MIN_PX_PER_IN, MAX_PX_PER_IN } from "./constants.js";

/**
 * Parse a user-typed or stored dimension.
 *
 * @param {unknown} raw   string from an input, or a number from saved data
 * @param {number}  min   smallest accepted value (inclusive)
 * @param {number}  max   largest accepted value (inclusive)
 * @returns {number|null} the number, or null when it's blank, non-numeric,
 *                        non-finite, or out of [min, max]
 */
export function parseDimension(raw, min, max) {
  if (typeof raw === "string") {
    // Number("") is 0 and Number(" ") is 0; treat blank as "no value", not zero.
    if (raw.trim() === "") return null;
  } else if (typeof raw !== "number") {
    return null;
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min || value > max) return null;
  return value;
}

/**
 * Round a value to the nearest multiple of a step.
 *
 * @param {number} value  any finite number
 * @param {number} step   positive grid size
 * @returns {number} the nearest multiple of step (never -0)
 */
export function snapTo(value, step) {
  // `|| 0` turns -0 (from rounding small negatives) into 0 so it never prints as "-0".
  return Math.round(value / step) * step || 0;
}

/**
 * Coerce any angle to one of 0/90/180/270 (nearest quarter turn).
 * Saved data may hold 45, -90, 450, "90" or garbage.
 *
 * @param {unknown} degrees
 * @returns {number} one of ROTATIONS; 0 for anything non-numeric
 */
export function normalizeRotation(degrees) {
  const value = Number(degrees);
  if (!Number.isFinite(value)) return 0;
  const quarter = Math.round(value / 90) * 90;
  const normalized = ((quarter % 360) + 360) % 360;
  return ROTATIONS.includes(normalized) ? normalized : 0;
}

/**
 * Footprint of a w×h piece after rotation: a quarter turn swaps the sides.
 *
 * @param {number} w    unrotated width
 * @param {number} h    unrotated depth
 * @param {number} rot  rotation in degrees (one of ROTATIONS)
 * @returns {{w: number, h: number}}
 */
export function rotatedSize(w, h, rot) {
  return rot % 180 === 0 ? { w, h } : { w: h, h: w };
}

/**
 * Keep a w×h rect inside a roomW×roomD room by moving it, never resizing it.
 * When the rect is bigger than the room on an axis it is pinned to 0 on that
 * axis (top/left wall), so it at least starts at a wall and the overflow is
 * visible; the caller flags it as oversized.
 *
 * @param {number} x      desired left edge, inches (may be outside the room)
 * @param {number} y      desired top edge, inches
 * @param {number} w      footprint width (already rotated), inches
 * @param {number} h      footprint depth (already rotated), inches
 * @param {number} roomW  room width, inches
 * @param {number} roomD  room depth, inches
 * @returns {{x: number, y: number}} the nearest in-room position
 */
export function clampPosition(x, y, w, h, roomW, roomD) {
  return {
    x: Math.max(0, Math.min(roomW - w, x)),
    y: Math.max(0, Math.min(roomD - h, y)),
  };
}

/**
 * Which orientation, if any, lets a w×h piece fit in the room.
 * An exact fit (piece side equal to the wall) counts as fitting.
 *
 * @param {number} w      unrotated width, inches
 * @param {number} h      unrotated depth, inches
 * @param {number} roomW  room width, inches
 * @param {number} roomD  room depth, inches
 * @returns {0|90|null} 0 if it fits as given, 90 if only turned, null if neither
 */
export function fitOrientation(w, h, roomW, roomD) {
  if (w <= roomW && h <= roomD) return 0;
  if (h <= roomW && w <= roomD) return 90;
  return null;
}

/**
 * Do two rects share any area? Edges that only touch do not count, so a desk
 * pushed flush against a bed is not flagged.
 *
 * @param {{x:number,y:number,w:number,h:number}} a
 * @param {{x:number,y:number,w:number,h:number}} b
 * @returns {boolean}
 */
export function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/**
 * Distance from each side of a rect to the matching wall. Negative only when
 * the rect is wider or deeper than the room (an oversized piece).
 *
 * @param {{x:number,y:number,w:number,h:number}} rect  footprint, inches
 * @param {number} roomW  room width, inches
 * @param {number} roomD  room depth, inches
 * @returns {{left: number, right: number, top: number, bottom: number}} inches
 */
export function wallClearances(rect, roomW, roomD) {
  return {
    left: rect.x,
    right: roomW - (rect.x + rect.w),
    top: rect.y,
    bottom: roomD - (rect.y + rect.h),
  };
}

/**
 * Pick the drawing scale (pixels per inch) so the room fits a pixel box,
 * bounded by MIN_PX_PER_IN..MAX_PX_PER_IN.
 *
 * @param {number} roomW       room width, inches (> 0)
 * @param {number} roomD       room depth, inches (> 0)
 * @param {number} maxWidthPx  available width for the room drawing
 * @param {number} maxHeightPx available height for the room drawing
 * @returns {number} pixels per inch
 */
export function computeScale(roomW, roomD, maxWidthPx, maxHeightPx) {
  const fit = Math.min(maxWidthPx / roomW, maxHeightPx / roomD);
  // A non-positive available width (very early layout, hidden tab) yields
  // NaN/0/negative; fall back to the smallest legible scale.
  if (!Number.isFinite(fit) || fit <= 0) return MIN_PX_PER_IN;
  return Math.max(MIN_PX_PER_IN, Math.min(MAX_PX_PER_IN, fit));
}

/**
 * Format a number for a label: integers as-is, others to at most 2 decimals.
 *
 * @param {number} n
 * @returns {string}
 */
export function formatNumber(n) {
  return String(Number.isInteger(n) ? n : Math.round(n * 100) / 100);
}
