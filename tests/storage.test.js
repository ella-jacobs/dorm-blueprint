/**
 * storage.test.js — unit tests for LayoutStore using in-memory fakes for
 * working, missing, throwing and full storage.
 *
 * Run with the rest of the suite: `node --test` from the repo root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { LayoutStore } from "../js/storage.js";
import { Planner } from "../js/planner.js";
import { STORAGE_KEY, LEGACY_STORAGE_KEYS } from "../js/constants.js";

/** Minimal Storage stand-in backed by a Map. */
class MemoryStorage {
  constructor(entries = {}) { this.map = new Map(Object.entries(entries)); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}

/** Storage whose writes fail, like Safari private mode or a full quota. */
class FullStorage extends MemoryStorage {
  setItem() { throw new Error("QuotaExceededError"); }
}

test("save then load round-trips a layout", () => {
  const mem = new MemoryStorage();
  const store = new LayoutStore({ getStorage: () => mem });
  assert.equal(store.available, true);
  const p = new Planner();
  p.addPiece("Desk", 42, 24);
  assert.equal(store.save(p.toJSON()), true);
  assert.deepEqual(Planner.fromLayout(store.load()).toJSON(), p.toJSON());
  assert.equal(mem.getItem("dorm-blueprint:probe"), null, "probe key cleaned up");
});

test("nothing saved -> load returns null", () => {
  assert.equal(new LayoutStore({ getStorage: () => new MemoryStorage() }).load(), null);
});

test("falls back to the legacy key when the current key is empty", () => {
  const legacy = JSON.stringify({ widthFt: 12, depthFt: 12, items: [], uid: 1 });
  const store = new LayoutStore({ getStorage: () => new MemoryStorage({ [LEGACY_STORAGE_KEYS[0]]: legacy }) });
  assert.deepEqual(store.load(), JSON.parse(legacy));
});

test("the current key wins over the legacy key", () => {
  const store = new LayoutStore({
    getStorage: () => new MemoryStorage({
      [STORAGE_KEY]: JSON.stringify({ version: 2, marker: "new" }),
      [LEGACY_STORAGE_KEYS[0]]: JSON.stringify({ marker: "old" }),
    }),
  });
  assert.equal(store.load().marker, "new");
});

test("corrupted JSON doesn't throw and falls through to the next key", () => {
  const store = new LayoutStore({
    getStorage: () => new MemoryStorage({ [STORAGE_KEY]: "{not json", [LEGACY_STORAGE_KEYS[0]]: "[1," }),
  });
  assert.equal(store.load(), null);
});

test("storage getter that throws (blocked site data) -> unavailable, no throw", () => {
  const store = new LayoutStore({ getStorage: () => { throw new Error("SecurityError"); } });
  assert.equal(store.available, false);
  assert.equal(store.load(), null);
  assert.equal(store.save({}), false);
});

test("no storage at all (e.g. Node) -> unavailable", () => {
  const store = new LayoutStore({ getStorage: () => undefined });
  assert.equal(store.available, false);
});

test("storage that rejects writes -> unavailable from the start", () => {
  const store = new LayoutStore({ getStorage: () => new FullStorage() });
  assert.equal(store.available, false);
  assert.equal(store.save({}), false);
});

test("a write that starts failing later flips available to false", () => {
  const mem = new MemoryStorage();
  const store = new LayoutStore({ getStorage: () => mem });
  mem.setItem = () => { throw new Error("QuotaExceededError"); };
  assert.equal(store.save({ version: 2 }), false);
  assert.equal(store.available, false);
});

/**
 * Run fn with globalThis.localStorage replaced by the given property
 * descriptor, then put the original back (Node 25+ defines its own
 * localStorage, and reading it without --localstorage-file prints a warning).
 *
 * @param {PropertyDescriptor} descriptor  stand-in for the global
 * @param {() => void} fn
 */
function withGlobalLocalStorage(descriptor, fn) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, ...descriptor });
  try {
    fn();
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  }
}

test("default constructor: reading window.localStorage throws (blocked site data) -> unavailable", () => {
  withGlobalLocalStorage({ get() { throw new Error("SecurityError"); } }, () => {
    const store = new LayoutStore();
    assert.equal(store.available, false);
    assert.equal(store.load(), null);
  });
});

test("default constructor: no localStorage global -> unavailable", () => {
  withGlobalLocalStorage({ value: undefined }, () => {
    assert.equal(new LayoutStore().available, false);
  });
});

test("default constructor uses the global localStorage when it works", () => {
  const mem = new MemoryStorage();
  withGlobalLocalStorage({ value: mem }, () => {
    const store = new LayoutStore();
    assert.equal(store.available, true);
    store.save({ version: 2 });
    assert.equal(mem.getItem(STORAGE_KEY), JSON.stringify({ version: 2 }));
  });
});
