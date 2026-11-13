/**
 * storage.js — LayoutStore: saves and loads the layout in localStorage
 * without ever throwing.
 *
 * Role: the persistence boundary. main.js loads once on boot and saves after
 * each finished change. localStorage can be missing or hostile — Safari
 * private mode, blocked site data (where merely reading `window.localStorage`
 * throws a SecurityError), or a full quota — so every access is wrapped and
 * failures surface as `available === false` instead of breaking the app.
 * Tested in tests/storage.test.js with a fake storage object.
 */

import { STORAGE_KEY, LEGACY_STORAGE_KEYS } from "./constants.js";

/** Throwaway key written once to prove storage actually accepts writes. */
const PROBE_KEY = "dorm-blueprint:probe";

/**
 * Default storage getter. A function (not a value) because the property
 * access itself is what throws when site data is blocked.
 *
 * @returns {Storage|undefined}
 */
function browserStorage() {
  return globalThis.localStorage;
}

/** Saves and loads the layout in localStorage; reports failure through `available`, never by throwing. */
export class LayoutStore {
  /**
   * @param {object} [options]
   * @param {() => Storage|undefined} [options.getStorage]  returns a Storage-like object; may throw
   * @param {string}   [options.key]         key to read and write
   * @param {string[]} [options.legacyKeys]  older keys to read from if `key` is empty
   * Side effects: writes and removes a probe key to test availability.
   */
  constructor({ getStorage = browserStorage, key = STORAGE_KEY, legacyKeys = LEGACY_STORAGE_KEYS } = {}) {
    this.key = key;
    this.legacyKeys = legacyKeys;
    /** @type {Storage|null} */
    this.storage = null;
    try {
      const storage = getStorage();
      if (storage) {
        storage.setItem(PROBE_KEY, "1");
        storage.removeItem(PROBE_KEY);
        this.storage = storage;
      }
    } catch {
      // Unavailable or read-only: leave storage null; the app runs unsaved.
    }
  }

  /** @returns {boolean} whether layouts can be saved in this browser */
  get available() {
    return this.storage !== null;
  }

  /**
   * Read the saved layout: the current key first, then each legacy key.
   * Corrupt JSON under one key falls through to the next.
   *
   * @returns {unknown} parsed JSON (any shape — pass it to Planner.fromLayout), or null
   */
  load() {
    if (!this.storage) return null;
    for (const key of [this.key, ...this.legacyKeys]) {
      try {
        const text = this.storage.getItem(key);
        if (text != null) return JSON.parse(text);
      } catch {
        // Unparseable or unreadable entry: try the next key.
      }
    }
    return null;
  }

  /**
   * Save a layout under the current key.
   *
   * @param {object} layout  plain object (Planner#toJSON())
   * @returns {boolean} true if written; false if storage is off or the write failed
   * Side effects: writes to storage. A failed write (e.g. quota exceeded)
   * marks the store unavailable so the UI can say saving is off.
   */
  save(layout) {
    if (!this.storage) return false;
    try {
      this.storage.setItem(this.key, JSON.stringify(layout));
      return true;
    } catch {
      this.storage = null;
      return false;
    }
  }
}
