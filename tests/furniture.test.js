/**
 * furniture.test.js — unit tests for the FurnitureItem model in js/furniture.js.
 *
 * Run with the rest of the suite: `node --test` from the repo root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { Room } from "../js/room.js";
import { FurnitureItem } from "../js/furniture.js";

/** A fresh 10 × 10 ft (120 × 120 in) room for each test. */
const room = () => new Room(10, 10);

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
  assert.equal(make("rugs").isRug, true);
  assert.equal(make("Desk").isRug, false);
  assert.equal(make("Queen bed").isBed, true);
  assert.equal(make("Bunk beds").isBed, true);
  assert.equal(make("Fan").isRound, true);
  assert.equal(make("Box fan").isRound, true);
});

test("only whole words count, so similar names aren't misread", () => {
  const make = (name) => new FurnitureItem({ id: 1, name, w: 10, h: 10 });
  assert.equal(make("Bedside table").isBed, false);
  assert.equal(make("Embedded shelf").isBed, false);
  assert.equal(make("Rugby ball").isRug, false);
  assert.equal(make("Shrug rack").isRug, false);
  assert.equal(make("Fancy chair").isRound, false);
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

test("sizeLabel gives the footprint as drawn, width × depth in whole inches", () => {
  const desk = new FurnitureItem({ id: 1, name: "Desk", w: 42, h: 24 });
  assert.equal(desk.sizeLabel, "42×24″");
  desk.rotate(room());
  assert.equal(desk.sizeLabel, "24×42″", "a quarter turn swaps the sides");
  const fridge = new FurnitureItem({ id: 2, name: "Mini fridge", w: 19.4, h: 17.5 });
  assert.equal(fridge.sizeLabel, "19×18″");
  assert.deepEqual(fridge.roundedSize, { w: 19, h: 18 });
});

test("toJSON contains only the saved fields", () => {
  const it = new FurnitureItem({ id: 3, name: "Desk", w: 42, h: 24, rot: 90, x: 6, y: 12 });
  assert.deepEqual(it.toJSON(), { id: 3, name: "Desk", w: 42, h: 24, rot: 90, x: 6, y: 12 });
});
