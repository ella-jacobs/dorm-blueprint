/**
 * geometry.test.js — unit tests for the pure layout math in js/geometry.js.
 *
 * Run with the rest of the suite: `node --test` from the repo root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseDimension, snapTo, normalizeRotation, rotatedSize, clampPosition,
  fitOrientation, rectsOverlap, wallClearances, computeScale, formatNumber,
} from "../js/geometry.js";
import { MIN_PX_PER_IN, MAX_PX_PER_IN, MIN_ROOM_FT, MAX_ROOM_FT } from "../js/constants.js";

test("parseDimension accepts in-range numbers and numeric strings", () => {
  assert.equal(parseDimension("12", MIN_ROOM_FT, MAX_ROOM_FT), 12);
  assert.equal(parseDimension("10.75", MIN_ROOM_FT, MAX_ROOM_FT), 10.75);
  assert.equal(parseDimension(14, MIN_ROOM_FT, MAX_ROOM_FT), 14);
  assert.equal(parseDimension(" 3 ", MIN_ROOM_FT, MAX_ROOM_FT), 3, "min is inclusive");
  assert.equal(parseDimension(MAX_ROOM_FT, MIN_ROOM_FT, MAX_ROOM_FT), MAX_ROOM_FT, "max is inclusive");
});

test("parseDimension rejects blank, zero, negative, non-numeric, non-finite, huge", () => {
  for (const bad of ["", "   ", "0", "-4", "abc", "12ft", "1e999", "NaN", "Infinity", "5000",
    null, undefined, {}, [], true, NaN, Infinity, -1, 2.99]) {
    assert.equal(parseDimension(bad, MIN_ROOM_FT, MAX_ROOM_FT), null, `should reject ${String(bad)}`);
  }
});

test("snapTo rounds to the nearest grid step", () => {
  assert.equal(snapTo(8, 6), 6);
  assert.equal(snapTo(9, 6), 12);
  assert.equal(snapTo(-2, 6), 0, "no negative zero");
  assert.equal(snapTo(4.4, 1), 4);
});

test("normalizeRotation maps anything to 0/90/180/270", () => {
  assert.equal(normalizeRotation(0), 0);
  assert.equal(normalizeRotation(90), 90);
  assert.equal(normalizeRotation(450), 90);
  assert.equal(normalizeRotation(-90), 270);
  assert.equal(normalizeRotation(360), 0);
  assert.equal(normalizeRotation(44), 0);
  assert.equal(normalizeRotation(46), 90);
  assert.equal(normalizeRotation("180"), 180);
  assert.equal(normalizeRotation("sideways"), 0);
  assert.equal(normalizeRotation(undefined), 0);
});

test("rotatedSize swaps sides on quarter turns only", () => {
  assert.deepEqual(rotatedSize(38, 80, 0), { w: 38, h: 80 });
  assert.deepEqual(rotatedSize(38, 80, 90), { w: 80, h: 38 });
  assert.deepEqual(rotatedSize(38, 80, 180), { w: 38, h: 80 });
  assert.deepEqual(rotatedSize(38, 80, 270), { w: 80, h: 38 });
});

test("clampPosition keeps a rect inside the walls", () => {
  assert.deepEqual(clampPosition(-10, -10, 20, 20, 100, 100), { x: 0, y: 0 });
  assert.deepEqual(clampPosition(95, 200, 20, 20, 100, 100), { x: 80, y: 80 });
  assert.deepEqual(clampPosition(30, 40, 20, 20, 100, 100), { x: 30, y: 40 });
});

test("clampPosition pins a rect larger than the room to the top-left wall", () => {
  assert.deepEqual(clampPosition(50, 50, 150, 20, 100, 100), { x: 0, y: 50 });
  assert.deepEqual(clampPosition(50, 50, 150, 150, 100, 100), { x: 0, y: 0 });
});

test("fitOrientation reports upright, rotated, or no fit", () => {
  assert.equal(fitOrientation(38, 80, 132, 168), 0);
  assert.equal(fitOrientation(80, 38, 60, 120), 90, "fits only turned");
  assert.equal(fitOrientation(200, 200, 132, 168), null);
  assert.equal(fitOrientation(132, 168, 132, 168), 0, "exact fit counts");
});

test("rectsOverlap: shared area overlaps, touching edges do not", () => {
  const a = { x: 0, y: 0, w: 10, h: 10 };
  assert.equal(rectsOverlap(a, { x: 5, y: 5, w: 10, h: 10 }), true);
  assert.equal(rectsOverlap(a, { x: 10, y: 0, w: 10, h: 10 }), false, "touching right edge");
  assert.equal(rectsOverlap(a, { x: 0, y: 10, w: 10, h: 10 }), false, "touching bottom edge");
  assert.equal(rectsOverlap(a, { x: 2, y: 2, w: 2, h: 2 }), true, "fully contained");
  assert.equal(rectsOverlap(a, { x: 20, y: 20, w: 5, h: 5 }), false);
});

test("wallClearances measures every side", () => {
  assert.deepEqual(wallClearances({ x: 10, y: 20, w: 30, h: 40 }, 100, 120),
    { left: 10, right: 60, top: 20, bottom: 60 });
});

test("computeScale fits the room and respects bounds", () => {
  assert.equal(computeScale(132, 168, 600, 430), 430 / 168);
  assert.equal(computeScale(36, 36, 600, 430), MAX_PX_PER_IN, "tiny room is capped");
  assert.equal(computeScale(720, 720, 300, 430), MIN_PX_PER_IN, "huge room on a phone is floored");
  assert.equal(computeScale(132, 168, 0, 430), MIN_PX_PER_IN, "zero width falls back");
  assert.equal(computeScale(132, 168, -50, 430), MIN_PX_PER_IN, "negative width falls back");
});

test("formatNumber trims long decimals", () => {
  assert.equal(formatNumber(11), "11");
  assert.equal(formatNumber(10.75), "10.75");
  assert.equal(formatNumber(1 / 3), "0.33");
});
