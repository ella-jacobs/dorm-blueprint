/**
 * furniture.test.js — unit tests for the Room and FurnitureItem models.
 *
 * Run with the rest of the suite: `node --test` from the repo root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { Room } from "../js/room.js";
import { FurnitureItem } from "../js/furniture.js";

const room = () => new Room(10, 10); // 120 × 120 inches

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

test("Room.resize applies each valid side and ignores invalid ones", () => {
  const r = room();
  assert.deepEqual(r.resize("12", "abc"), { widthOk: true, depthOk: false });
  assert.equal(r.widthFt, 12);
  assert.equal(r.depthFt, 10, "depth unchanged");
  assert.deepEqual(r.resize("", "0"), { widthOk: false, depthOk: false });
  assert.equal(r.widthFt, 12);
});

test("FurnitureItem rejects zero, negative, and huge sizes", () => {
  assert.throws(() => new FurnitureItem({ id: 1, name: "x", w: 0, h: 10 }), RangeError);
  assert.throws(() => new FurnitureItem({ id: 1, name: "x", w: 10, h: -1 }), RangeError);
  assert.throws(() => new FurnitureItem({ id: 1, name: "x", w: 10, h: 99999 }), RangeError);
});

test("FurnitureItem normalizes rotation and reports rotated size", () => {
  const bed = new FurnitureItem({ id: 1, name: "Twin XL bed", w: 38, h: 80, rot: -90 });
  assert.equal(bed.rot, 270);
  assert.deepEqual(bed.size, { w: 80, h: 38 });
});

test("FurnitureItem derives rug / bed / round from the name", () => {
  const make = (name) => new FurnitureItem({ id: 1, name, w: 10, h: 10 });
  assert.equal(make("Area Rug").isRug, true);
  assert.equal(make("Desk").isRug, false);
  assert.equal(make("Queen bed").isBed, true);
  assert.equal(make("Fan").isRound, true);
});

test("moveTo clamps to the walls when dragged outside", () => {
  const desk = new FurnitureItem({ id: 1, name: "Desk", w: 42, h: 24 });
  desk.moveTo(-50, 500, room());
  assert.deepEqual({ x: desk.x, y: desk.y }, { x: 0, y: 96 });
  desk.moveTo(1000, -1000, room());
  assert.deepEqual({ x: desk.x, y: desk.y }, { x: 78, y: 0 });
});

test("rotate against a wall keeps the new footprint inside", () => {
  const bed = new FurnitureItem({ id: 1, name: "Bed", w: 38, h: 80 });
  const r = room();
  bed.moveTo(82, 0, r); // flush to the right wall: 82 + 38 = 120
  bed.rotate(r);        // now 80 wide; would end at 162 without the clamp
  assert.equal(bed.rot, 90);
  assert.equal(bed.x + bed.size.w <= r.widthIn, true);
  assert.equal(bed.x, 40);
});

test("four rotations return to the start", () => {
  const bed = new FurnitureItem({ id: 1, name: "Bed", w: 38, h: 80 });
  const r = room();
  for (let i = 0; i < 4; i++) bed.rotate(r);
  assert.equal(bed.rot, 0);
});

test("fitsIn reflects the current orientation", () => {
  const long = new FurnitureItem({ id: 1, name: "Futon", w: 130, h: 30 });
  const r = new Room(10, 12); // 120 × 144
  assert.equal(long.fitsIn(r), false);
  long.rotate(r);
  assert.equal(long.fitsIn(r), true);
});

test("toJSON contains only the saved fields", () => {
  const it = new FurnitureItem({ id: 3, name: "Desk", w: 42, h: 24, rot: 90, x: 6, y: 12 });
  assert.deepEqual(it.toJSON(), { id: 3, name: "Desk", w: 42, h: 24, rot: 90, x: 6, y: 12 });
});
