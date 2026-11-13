/**
 * room.test.js — unit tests for the Room model in js/room.js.
 *
 * Run with the rest of the suite: `node --test` from the repo root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { Room } from "../js/room.js";

test("Room converts feet to inches", () => {
  const r = new Room(11, 14);
  assert.equal(r.widthIn, 132);
  assert.equal(r.depthIn, 168);
});

test("Room constructor rejects invalid sizes", () => {
  assert.throws(() => new Room(0, 10), RangeError);
  assert.throws(() => new Room(10, -3), RangeError);
  assert.throws(() => new Room(Number.NaN, 10), RangeError);
  assert.throws(() => new Room(10, 5000), RangeError);
});

test("Room.isValidFeet accepts numbers and numeric strings within limits", () => {
  assert.equal(Room.isValidFeet(12), true);
  assert.equal(Room.isValidFeet("10.75"), true);
  assert.equal(Room.isValidFeet("abc"), false);
  assert.equal(Room.isValidFeet(2), false);
});

test("Room.resize applies each valid side and ignores invalid ones", () => {
  const r = new Room(10, 10);
  assert.deepEqual(r.resize("12", "abc"), { widthOk: true, depthOk: false });
  assert.equal(r.widthFt, 12);
  assert.equal(r.depthFt, 10, "depth unchanged");
  assert.deepEqual(r.resize("", "0"), { widthOk: false, depthOk: false });
  assert.equal(r.widthFt, 12);
});

test("Room.isPastSaving flags values more typing can't fix, not half-typed ones", () => {
  // "1" may be the start of "12", and a blank field may be about to be retyped.
  for (const raw of ["1", "2", "", "11", "60"]) assert.equal(Room.isPastSaving(raw), false, `"${raw}"`);
  for (const raw of ["0", "-4", "61", "500", "5000", "abc", "1e999"]) assert.equal(Room.isPastSaving(raw), true, `"${raw}"`);
});
