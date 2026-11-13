/**
 * schema.test.js — unit tests for migrateLayout(): old, corrupted and hostile
 * saved data must always become a clean v2 layout (or null).
 *
 * Run with the rest of the suite: `node --test` from the repo root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { migrateLayout, cleanName } from "../js/schema.js";
import {
  DEFAULT_ROOM_FT, MAX_NAME_LENGTH, DEFAULT_PIECE_NAME, SCHEMA_VERSION, MAX_ITEM_ID,
} from "../js/constants.js";

test("non-objects migrate to null", () => {
  for (const raw of [null, undefined, 42, "layout", true, [], [1, 2]]) {
    assert.equal(migrateLayout(raw), null, `raw = ${JSON.stringify(raw)}`);
  }
});

test("a v1 layout from the original app migrates to v2", () => {
  const v1 = {
    widthFt: 12, depthFt: 15, uid: 4,
    items: [
      { id: 1, name: "Twin XL bed", w: 38, h: 80, rot: 90, rug: false, x: 0, y: 0 },
      { id: 3, name: "Rug", w: 60, h: 36, rot: 0, rug: true, x: 24, y: 24 },
    ],
  };
  const out = migrateLayout(v1);
  assert.equal(out.version, SCHEMA_VERSION);
  assert.deepEqual(out.room, { widthFt: 12, depthFt: 15 });
  assert.equal(out.nextId, 4);
  assert.equal(out.snapEnabled, true);
  assert.deepEqual(out.items[1], { id: 3, name: "Rug", w: 60, h: 36, rot: 0, x: 24, y: 24 }, "rug flag dropped");
});

test("a clean v2 layout passes through unchanged", () => {
  const v2 = {
    version: 2, room: { widthFt: 11, depthFt: 14 }, nextId: 2, snapEnabled: false,
    items: [{ id: 1, name: "Desk", w: 42, h: 24, rot: 0, x: 6, y: 6 }],
  };
  assert.deepEqual(migrateLayout(v2), v2);
});

test("bad room sizes fall back to defaults", () => {
  const out = migrateLayout({ widthFt: -5, depthFt: "wide", items: [] });
  assert.deepEqual(out.room, { widthFt: DEFAULT_ROOM_FT.width, depthFt: DEFAULT_ROOM_FT.depth });
  const out2 = migrateLayout({ version: 2, room: "nope" });
  assert.deepEqual(out2.room, { widthFt: DEFAULT_ROOM_FT.width, depthFt: DEFAULT_ROOM_FT.depth });
});

test("items with unusable sizes are dropped, others sanitized", () => {
  const out = migrateLayout({
    widthFt: 11, depthFt: 14,
    items: [
      null, "desk", 7,
      { id: 1, name: "zero", w: 0, h: 10 },
      { id: 2, name: "nan", w: "abc", h: 10 },
      { id: 3, name: "huge", w: 99999, h: 10 },
      { id: 4, name: "  Desk  ", w: 42, h: 24, rot: 30, x: "left", y: null },
    ],
  });
  assert.equal(out.items.length, 1);
  assert.deepEqual(out.items[0], { id: 4, name: "Desk", w: 42, h: 24, rot: 0, x: 0, y: 0 });
});

test("missing, duplicate and invalid ids are reassigned uniquely", () => {
  const out = migrateLayout({
    items: [
      { id: 5, name: "a", w: 10, h: 10 },
      { id: 5, name: "b", w: 10, h: 10 },
      { name: "c", w: 10, h: 10 },
      { id: -2, name: "d", w: 10, h: 10 },
      { id: 1.5, name: "e", w: 10, h: 10 },
    ],
    uid: 2,
  });
  const ids = out.items.map((it) => it.id);
  assert.equal(new Set(ids).size, ids.length, "ids unique");
  assert.equal(ids[0], 5, "first valid id kept");
  assert.ok(ids.every((id) => Number.isInteger(id) && id > 0));
  assert.ok(out.nextId > Math.max(...ids), "nextId beyond every id even when stored uid is stale");
});

test("ids and nextId too large to count up from are replaced", () => {
  // 1e20 passes Number.isInteger, but 1e20 + 1 === 1e20, so counting up from
  // it would hand every new piece the same id.
  const out = migrateLayout({
    version: 2, nextId: 1e20,
    items: [
      { id: 1e20, name: "a", w: 10, h: 10 },
      { name: "b", w: 10, h: 10 },
      { id: Number.MAX_SAFE_INTEGER, name: "c", w: 10, h: 10 },
    ],
  });
  const ids = out.items.map((it) => it.id);
  assert.equal(new Set(ids).size, ids.length, "ids unique");
  assert.ok(ids.every((id) => id > 0 && id <= MAX_ITEM_ID), `ids in range: ${ids}`);
  assert.ok(out.nextId > Math.max(...ids) && out.nextId <= MAX_ITEM_ID + 1, `nextId ${out.nextId}`);
  assert.notEqual(out.nextId, out.nextId + 1, "nextId can still be counted up from");
});

test("a very large saved layout migrates without overflowing the stack", () => {
  const items = Array.from({ length: 200_000 }, (_, i) => ({ id: i + 1, name: "x", w: 10, h: 10 }));
  const out = migrateLayout({ version: 2, items });
  assert.equal(out.items.length, items.length);
  assert.equal(out.nextId, items.length + 1);
});

test("a save from a newer version is read best-effort as v2", () => {
  const out = migrateLayout({
    version: 99, room: { widthFt: 12, depthFt: 13 }, nextId: 7, snapEnabled: false, futureField: "ignored",
    items: [{ id: 6, name: "Desk", w: 42, h: 24, rot: 0, x: 0, y: 0 }],
  });
  assert.equal(out.version, SCHEMA_VERSION);
  assert.deepEqual(out.room, { widthFt: 12, depthFt: 13 });
  assert.equal(out.nextId, 7);
  assert.equal(out.snapEnabled, false);
  assert.equal("futureField" in out, false, "unknown fields are dropped");
});

test("a stored nextId above every item id is kept", () => {
  const out = migrateLayout({ version: 2, nextId: 50, items: [{ id: 3, name: "a", w: 10, h: 10 }] });
  assert.equal(out.nextId, 50);
});

test("items that aren't an array become an empty list", () => {
  assert.deepEqual(migrateLayout({ items: "lots" }).items, []);
  assert.deepEqual(migrateLayout({}).items, []);
});

test("cleanName trims, caps length, and never returns empty", () => {
  assert.equal(cleanName("  Mini fridge "), "Mini fridge");
  assert.equal(cleanName(""), DEFAULT_PIECE_NAME);
  assert.equal(cleanName(42), DEFAULT_PIECE_NAME);
  assert.equal(cleanName("x".repeat(200)).length, MAX_NAME_LENGTH);
});
