/**
 * schema.js — turns whatever is in storage into a clean, current layout.
 *
 * Role: the only place that knows the saved-data formats. Planner.fromLayout()
 * passes any parsed blob through migrateLayout() and gets back either a
 * well-formed v2 layout or null. Pure; tested in tests/schema.test.js.
 *
 * Schema history
 *   v1 (original single-file app, key "dorm-with-doormat-v1", no version field):
 *        { widthFt, depthFt, items: [{ id, name, w, h, rot, rug, x, y }], uid }
 *   v2 (current, key "dorm-blueprint:layout"):
 *        { version: 2, room: { widthFt, depthFt }, items: [{ id, name, w, h, rot, x, y }],
 *          nextId, snapEnabled }
 *        `rug` is dropped (derived from the name); `uid` is renamed `nextId`.
 *
 * Saved data is untrusted: it may be hand-edited, truncated, or written by a
 * buggy older build. Every field is checked; bad items are dropped rather than
 * failing the whole layout.
 */

import {
  SCHEMA_VERSION, DEFAULT_ROOM_FT, MIN_ROOM_FT, MAX_ROOM_FT,
  MIN_PIECE_IN, MAX_PIECE_IN, MAX_NAME_LENGTH, DEFAULT_PIECE_NAME, MAX_ITEM_ID,
} from "./constants.js";
import { parseDimension, normalizeRotation } from "./geometry.js";

/**
 * Clean a furniture name for display: string, trimmed, length-capped, never empty.
 *
 * @param {unknown} raw
 * @returns {string}
 */
export function cleanName(raw) {
  const name = typeof raw === "string" ? raw.trim().slice(0, MAX_NAME_LENGTH) : "";
  return name || DEFAULT_PIECE_NAME;
}

/**
 * Validate one saved item.
 *
 * @param {unknown} raw  one element of a saved items array
 * @returns {{id: unknown, name: string, w: number, h: number, rot: number, x: number, y: number}|null}
 *          sanitized item (id still unchecked; see migrateLayout), or null if unusable
 */
function sanitizeItem(raw) {
  if (!raw || typeof raw !== "object") return null;
  const w = parseDimension(raw.w, MIN_PIECE_IN, MAX_PIECE_IN);
  const h = parseDimension(raw.h, MIN_PIECE_IN, MAX_PIECE_IN);
  if (w === null || h === null) return null; // a piece with no usable size can't be drawn
  // Position just needs to be a finite number; clamping to the room happens
  // in Planner once the room size is known.
  const x = Number.isFinite(raw.x) ? raw.x : 0;
  const y = Number.isFinite(raw.y) ? raw.y : 0;
  return { id: raw.id, name: cleanName(raw.name), w, h, rot: normalizeRotation(raw.rot), x, y };
}

/**
 * Can a saved id (or stored nextId) be kept as is?
 *
 * @param {unknown} id
 * @returns {boolean} true for an integer in 1..MAX_ITEM_ID. Larger values pass
 *          Number.isInteger but leave no room to count up safely (1e20 + 1 === 1e20).
 */
function isUsableId(id) {
  return Number.isInteger(id) && id > 0 && id <= MAX_ITEM_ID;
}

/**
 * Read a room side, falling back to the default when missing or invalid.
 *
 * @param {unknown} raw
 * @param {number} fallback
 * @returns {number}
 */
function roomSide(raw, fallback) {
  return parseDimension(raw, MIN_ROOM_FT, MAX_ROOM_FT) ?? fallback;
}

/**
 * Migrate any saved blob to a clean v2 layout.
 *
 * @param {unknown} raw  result of JSON.parse on a stored string (any shape)
 * @returns {{version: number, room: {widthFt: number, depthFt: number},
 *            items: Array<{id: number, name: string, w: number, h: number, rot: number, x: number, y: number}>,
 *            nextId: number, snapEnabled: boolean} | null}
 *          null when raw isn't an object at all (nothing worth keeping)
 */
export function migrateLayout(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;

  // v1 kept the room size at the top level; v2 nests it. A blob with a newer
  // version number is read as v2 on a best-effort basis.
  const isV1 = !Number.isInteger(raw.version) || raw.version < 2;
  const roomSource = isV1 ? raw : (raw.room && typeof raw.room === "object" ? raw.room : {});
  const room = {
    widthFt: roomSide(roomSource.widthFt, DEFAULT_ROOM_FT.width),
    depthFt: roomSide(roomSource.depthFt, DEFAULT_ROOM_FT.depth),
  };

  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items = [];
  const seenIds = new Set();
  const pendingIds = [];
  for (const entry of rawItems) {
    const item = sanitizeItem(entry);
    if (!item) continue;
    // Ids must be unique positive integers: selection and overlap flags key on them.
    if (isUsableId(item.id) && !seenIds.has(item.id)) {
      seenIds.add(item.id);
    } else {
      pendingIds.push(item);
    }
    items.push(item);
  }
  // A loop, not Math.max(...seenIds): spreading a huge hand-edited list
  // overflows the call stack.
  let maxId = 0;
  for (const id of seenIds) if (id > maxId) maxId = id;
  for (const item of pendingIds) item.id = ++maxId;

  const storedNext = isV1 ? raw.uid : raw.nextId;
  const nextId = Math.max(isUsableId(storedNext) ? storedNext : 1, maxId + 1);

  return {
    version: SCHEMA_VERSION,
    room,
    items,
    nextId,
    // v1 never saved the snap toggle; the original app started with snapping on.
    snapEnabled: typeof raw.snapEnabled === "boolean" ? raw.snapEnabled : true,
  };
}
