/**
 * planner.test.js — unit tests for the Planner model: adding, dragging,
 * rotating, deleting, resizing, overlap, and save/restore round trips.
 *
 * Run with the rest of the suite: `node --test` from the repo root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { Planner } from "../js/planner.js";
import { Room } from "../js/room.js";
import { FurnitureItem } from "../js/furniture.js";
import { DEFAULT_ROOM_FT } from "../js/constants.js";

/** A 10 × 10 ft (120 × 120 in) planner with snapping on. */
const small = () => new Planner({ room: new Room(10, 10) });

test("a new planner uses the default room and is empty", () => {
  const p = new Planner();
  assert.equal(p.room.widthFt, DEFAULT_ROOM_FT.width);
  assert.equal(p.room.depthFt, DEFAULT_ROOM_FT.depth);
  assert.deepEqual(p.items, []);
  assert.equal(p.selected, null);
});

test("the constructor keeps nextId above every item id", () => {
  const items = [new FurnitureItem({ id: 7, name: "Desk", w: 42, h: 24 })];
  const p = new Planner({ room: new Room(10, 10), items, nextId: 1 });
  assert.equal(p.nextId, 8);
  assert.notEqual(p.addPiece("Fan", 12, 12).item.id, 7);
});

test("addPiece centers the piece, selects it, and hands out unique ids", () => {
  const p = small();
  const a = p.addPiece("Desk", 42, 24);
  assert.equal(a.ok, true);
  assert.deepEqual({ x: a.item.x, y: a.item.y }, { x: 39, y: 48 });
  assert.equal(p.selectedId, a.item.id);
  const b = p.addPiece("Desk", 42, 24);
  assert.notEqual(a.item.id, b.item.id);
});

test("addPiece rejects non-numeric, zero and negative sizes", () => {
  const p = small();
  for (const [w, h] of [["", "10"], ["abc", 10], [0, 10], [10, -5], [Number.NaN, 10]]) {
    const result = p.addPiece("x", w, h);
    assert.equal(result.ok, false, `${w} × ${h}`);
    assert.match(result.reason, /width and depth/);
  }
  assert.equal(p.items.length, 0);
});

test("addPiece turns a piece that only fits rotated", () => {
  const p = new Planner({ room: new Room(5, 10) }); // 60 × 120
  const result = p.addPiece("Futon", 80, 30);
  assert.equal(result.ok, true);
  assert.equal(result.item.rot, 90);
  assert.equal(result.item.fitsIn(p.room), true);
});

test("addPiece refuses a piece bigger than the room both ways", () => {
  const p = small();
  const result = p.addPiece("Pool table", 200, 150);
  assert.equal(result.ok, false);
  assert.match(result.reason, /doesn't fit/);
  assert.equal(p.items.length, 0);
});

test("addPiece with a blank name uses the default name", () => {
  const p = small();
  assert.equal(p.addPiece("   ", 10, 10).item.name, "piece");
});

test("dragTo snaps to the 6-inch grid, or whole inches when snapping is off", () => {
  const p = small();
  const { item } = p.addPiece("Fan", 12, 12);
  p.dragTo(item.id, 8.2, 16.9);
  assert.deepEqual({ x: item.x, y: item.y }, { x: 6, y: 18 });
  p.toggleSnap();
  p.dragTo(item.id, 8.2, 16.9);
  assert.deepEqual({ x: item.x, y: item.y }, { x: 8, y: 17 });
});

test("dragTo past the walls clamps inside the room", () => {
  const p = small();
  const { item } = p.addPiece("Fan", 12, 12);
  p.dragTo(item.id, -400, 900);
  assert.deepEqual({ x: item.x, y: item.y }, { x: 0, y: 108 });
});

test("dragTo with an unknown id does nothing", () => {
  const p = small();
  assert.doesNotThrow(() => p.dragTo(999, 1, 1));
});

test("nudge, rotate and delete act on the selection only", () => {
  const p = small();
  assert.equal(p.nudgeSelected(1, 0), false);
  assert.equal(p.rotateSelected(), false);
  assert.equal(p.removeSelected(), false);
  const { item } = p.addPiece("Desk", 42, 24);
  const x0 = item.x;
  assert.equal(p.nudgeSelected(1, 0), true);
  assert.equal(item.x, x0 + 1, "nudges are exact, not snapped");
  assert.equal(p.rotateSelected(), true);
  assert.equal(item.rot, 90);
  assert.equal(p.removeSelected(), true);
  assert.equal(p.items.length, 0);
  assert.equal(p.selected, null);
});

test("select ignores unknown ids", () => {
  const p = small();
  const { item } = p.addPiece("Desk", 42, 24);
  p.select(12345);
  assert.equal(p.selectedId, null);
  p.select(item.id);
  assert.equal(p.selected, item);
});

test("overlappingIds flags overlaps, ignores touching edges and rugs", () => {
  const p = small();
  const a = p.addPiece("Desk", 24, 24).item;
  const b = p.addPiece("Drawers", 24, 24).item;
  const rug = p.addPiece("Rug", 60, 60).item;
  p.toggleSnap();
  p.dragTo(a.id, 0, 0);
  p.dragTo(b.id, 24, 0);   // touching a's right edge
  p.dragTo(rug.id, 0, 0);  // under both
  assert.deepEqual([...p.overlappingIds()], []);
  p.dragTo(b.id, 12, 12);
  assert.deepEqual([...p.overlappingIds()].sort(), [a.id, b.id].sort());
});

test("drawOrder puts rugs first and otherwise keeps the order pieces were added", () => {
  const p = small();
  const bed = p.addPiece("Twin XL bed", 38, 80).item;
  const rug = p.addPiece("Area rug", 60, 96).item;
  const desk = p.addPiece("Desk", 42, 24).item;
  const runner = p.addPiece("Rug", 24, 60).item;
  assert.deepEqual(p.drawOrder().map((it) => it.id), [rug.id, runner.id, bed.id, desk.id]);
  assert.deepEqual(p.items.map((it) => it.id), [bed.id, rug.id, desk.id, runner.id], "items left as added");
});

test("resizeRoom re-clamps pieces and flags ones that no longer fit", () => {
  const p = new Planner({ room: new Room(12, 12) }); // 144 × 144
  const bed = p.addPiece("Queen bed", 60, 80).item;
  p.dragTo(bed.id, 84, 60); // flush to the right and bottom walls
  const result = p.resizeRoom("6", "abc"); // 72 wide; depth input invalid
  assert.deepEqual(result, { widthOk: true, depthOk: false });
  assert.equal(bed.x + bed.size.w <= p.room.widthIn, true, "pulled back inside");
  assert.deepEqual([...p.oversizedIds()], []);
  p.resizeRoom(4, 4); // 48 × 48: bed can't fit at all
  assert.deepEqual({ x: bed.x, y: bed.y }, { x: 0, y: 0 }, "pinned to the corner");
  assert.deepEqual([...p.oversizedIds()], [bed.id]);
});

test("resizeRoom ignores zero, negative, non-numeric and huge input", () => {
  const p = small();
  for (const bad of ["0", "-1", "abc", "", "5000", "1e999"]) {
    p.resizeRoom(bad, bad);
    assert.equal(p.room.widthFt, 10, bad);
    assert.equal(p.room.depthFt, 10, bad);
  }
});

test("outside a room edit, shrinking the room moves pieces for good", () => {
  const p = new Planner({ room: new Room(30, 30) }); // 360 × 360
  const desk = p.addPiece("Desk", 42, 24).item;
  p.dragTo(desk.id, 240, 300);
  p.resizeRoom("3", "30");
  p.resizeRoom("30", "30");
  assert.deepEqual({ x: desk.x, y: desk.y }, { x: 0, y: 300 });
});

test("typing a room size digit by digit doesn't leave pieces pinned to the corner", () => {
  const p = new Planner({ room: new Room(30, 30) }); // 360 × 360
  const desk = p.addPiece("Desk", 42, 24).item;
  p.dragTo(desk.id, 240, 300);
  p.beginRoomEdit();
  p.resizeRoom("3", "30"); // first keystroke of "30": a 36-inch-wide room
  assert.equal(desk.x, 0, "clamped while the room is tiny");
  p.resizeRoom("30", "30"); // second keystroke
  assert.deepEqual({ x: desk.x, y: desk.y }, { x: 240, y: 300 }, "back where it was");
  p.endRoomEdit();
});

test("endRoomEdit makes the clamped positions final", () => {
  const p = new Planner({ room: new Room(30, 30) });
  const desk = p.addPiece("Desk", 42, 24).item;
  p.dragTo(desk.id, 240, 300);
  p.beginRoomEdit();
  p.resizeRoom("10", "30"); // 120 wide: desk pulled in to x = 78
  p.endRoomEdit();
  p.beginRoomEdit();
  p.resizeRoom("30", "30");
  assert.deepEqual({ x: desk.x, y: desk.y }, { x: 78, y: 300 });
});

test("a rejected room size typed digit by digit leaves the room as it was", () => {
  const p = new Planner({ room: new Room(11, 14) }); // 132 × 168
  const desk = p.addPiece("Desk", 42, 24).item;
  p.dragTo(desk.id, 84, 120);
  p.beginRoomEdit();
  for (const typed of ["5", "50", "500", "5000"]) p.resizeRoom(typed, "14");
  assert.equal(p.room.widthFt, 50, "the valid prefixes 5 and 50 apply while typing");
  assert.deepEqual(p.settleRoomEdit("5000", "14"), { widthReverted: true, depthReverted: false });
  assert.equal(p.room.widthFt, 11, "back to the size before the edit");
  assert.equal(p.room.depthFt, 14);
  assert.deepEqual({ x: desk.x, y: desk.y }, { x: 84, y: 120 }, "furniture back where it was");
});

test("settleRoomEdit keeps a valid final size", () => {
  const p = new Planner({ room: new Room(11, 14) });
  p.beginRoomEdit();
  p.resizeRoom("1", "14");
  p.resizeRoom("12", "14");
  assert.deepEqual(p.settleRoomEdit("12", "14"), { widthReverted: false, depthReverted: false });
  assert.equal(p.room.widthFt, 12);
});

test("settleRoomEdit outside a room edit changes nothing", () => {
  const p = new Planner({ room: new Room(11, 14) });
  p.resizeRoom("50", "14");
  assert.deepEqual(p.settleRoomEdit("5000", "14"), { widthReverted: false, depthReverted: false });
  assert.equal(p.room.widthFt, 50);
});

test("beginRoomEdit while an edit is open keeps the original starting point", () => {
  // The field regains focus after switching windows: that isn't a new edit.
  const p = new Planner({ room: new Room(30, 30) });
  const desk = p.addPiece("Desk", 42, 24).item;
  p.dragTo(desk.id, 240, 300);
  p.beginRoomEdit();
  p.resizeRoom("9", "30");
  p.beginRoomEdit();
  p.resizeRoom("90", "30"); // over the limit: room stays 9 ft
  p.settleRoomEdit("90", "30");
  assert.equal(p.room.widthFt, 30);
  assert.deepEqual({ x: desk.x, y: desk.y }, { x: 240, y: 300 });
});

test("a piece added during a room edit is clamped from its own position", () => {
  const p = new Planner({ room: new Room(30, 30) });
  p.beginRoomEdit();
  const fan = p.addPiece("Fan", 12, 12).item; // centered at 174, 174
  p.resizeRoom("12", "12"); // 144 × 144
  assert.deepEqual({ x: fan.x, y: fan.y }, { x: 132, y: 132 });
});

test("clearancesOf measures to every wall", () => {
  const p = small();
  const { item } = p.addPiece("Desk", 42, 24);
  p.toggleSnap();
  p.dragTo(item.id, 10, 20);
  assert.deepEqual(p.clearancesOf(item), { left: 10, right: 68, top: 20, bottom: 76 });
});

test("clear removes all furniture but keeps the room", () => {
  const p = small();
  p.addPiece("Desk", 42, 24);
  p.clear();
  assert.equal(p.items.length, 0);
  assert.equal(p.room.widthFt, 10);
});

test("toJSON -> JSON -> fromLayout round trip restores the same layout", () => {
  const p = new Planner({ room: new Room(11.5, 14) });
  p.addPiece("Twin XL bed", 38, 80);
  p.rotateSelected();
  p.addPiece("<b>Mini fridge</b>", 19, 18);
  p.toggleSnap();
  const restored = Planner.fromLayout(JSON.parse(JSON.stringify(p.toJSON())));
  assert.deepEqual(restored.toJSON(), p.toJSON());
  assert.equal(restored.selected, null, "selection is not persisted");
  const next = restored.addPiece("Desk", 42, 24).item;
  assert.ok(p.items.every((it) => it.id !== next.id), "new ids don't collide with restored ones");
});

test("fromLayout on garbage returns a fresh default planner", () => {
  for (const raw of [null, "junk", 7, []]) {
    const p = Planner.fromLayout(raw);
    assert.equal(p.items.length, 0);
    assert.equal(p.room.widthFt, DEFAULT_ROOM_FT.width);
  }
});

test("fromLayout clamps saved pieces that sit outside the room", () => {
  const p = Planner.fromLayout({ widthFt: 10, depthFt: 10, items: [{ id: 1, name: "Desk", w: 42, h: 24, x: 500, y: -40 }] });
  assert.deepEqual({ x: p.items[0].x, y: p.items[0].y }, { x: 78, y: 0 });
});
