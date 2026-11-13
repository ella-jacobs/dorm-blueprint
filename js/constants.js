/**
 * constants.js — the shared tunable numbers and fixed tables in Dorm Blueprint.
 *
 * Role: single source for units, size limits, snapping, drawing scale, sheet
 * margins, storage keys, and the furniture catalog. Drawing offsets that
 * only the view uses (dimension-line spacing, the frame border) live at the
 * top of view.js. Imported by the model
 * (geometry/room/furniture/planner), the persistence layer, and the view.
 * Nothing here has side effects.
 *
 * Unit convention: model values are INCHES unless a name ends in `_FT`;
 * drawing values end in `_PX`.
 */

/** Inches in one foot; the only feet<->inches conversion factor in the app. */
export const INCHES_PER_FOOT = 12;

/** Room size shown on first visit (a common double-room footprint). */
export const DEFAULT_ROOM_FT = Object.freeze({ width: 11, depth: 14 });

/**
 * Smallest accepted room side, in feet. Anything under a closet's width is
 * almost certainly a half-typed number ("1" on the way to "12"), so it's
 * ignored rather than applied.
 */
export const MIN_ROOM_FT = 3;

/**
 * Largest accepted room side, in feet. Far beyond any dorm room; the cap keeps
 * a typo like "1100" from producing a sheet thousands of pixels wide.
 */
export const MAX_ROOM_FT = 60;

/** Smallest accepted furniture side, in inches (a 0-inch piece can't be drawn or grabbed). */
export const MIN_PIECE_IN = 1;

/** Largest accepted furniture side, in inches: no piece can exceed the largest room. */
export const MAX_PIECE_IN = MAX_ROOM_FT * INCHES_PER_FOOT;

/**
 * Longest furniture name kept, so labels and the Selected panel stay short.
 * It doesn't guarantee a fit: a long name on a small piece is clipped by CSS.
 */
export const MAX_NAME_LENGTH = 40;

/** Name used when a custom piece is added with a blank name. */
export const DEFAULT_PIECE_NAME = "piece";

/** Drag snapping step when snapping is on: 6″ is fine enough to plan, coarse enough to line things up. */
export const SNAP_GRID_IN = 6;

/** Drag step when snapping is off: whole inches (sub-inch precision is noise at this scale). */
export const FREE_STEP_IN = 1;

/** Arrow-key nudge; never snapped, so exact placement is always possible. */
export const NUDGE_STEP_IN = 1;

/** Shift+arrow nudge: one snap-grid step. */
export const NUDGE_STEP_LARGE_IN = SNAP_GRID_IN;

/** Allowed rotations, in degrees clockwise. Pieces are always axis-aligned rectangles. */
export const ROTATIONS = Object.freeze([0, 90, 180, 270]);

/** Spacing of the faint background grid lines on the sheet: one per foot. */
export const GRID_LINE_EVERY_IN = INCHES_PER_FOOT;

/**
 * Smallest drawing scale, in pixels per inch. Keeps a 60 ft room legible: past
 * this point it scrolls inside its frame instead of shrinking further.
 */
export const MIN_PX_PER_IN = 1.5;

/** Largest drawing scale, so a tiny room isn't blown up past what reads as a floor plan. */
export const MAX_PX_PER_IN = 9;

/** Widest the room is drawn, in pixels before margins; the scale is chosen to fit. */
export const MAX_ROOM_WIDTH_PX = 600;

/** Tallest the room is drawn, in pixels before margins. */
export const MAX_ROOM_HEIGHT_PX = 430;

/** Space around the room on the sheet for the dimension lines and labels. */
export const SHEET_MARGIN_PX = Object.freeze({ left: 54, top: 42, right: 66, bottom: 34 });

/** Thickness of the bar drawn at a bed's headboard end. */
export const BED_HEAD_BAR_PX = 4;

/**
 * Largest piece id (and stored nextId) accepted from saved data. Real layouts
 * use small ids; the cap keeps the id counter far below
 * Number.MAX_SAFE_INTEGER, past which `id + 1 === id` and new pieces would
 * share an id. Larger saved values are treated as missing and reassigned.
 */
export const MAX_ITEM_ID = 1_000_000_000;

/** Current saved-layout schema version (see schema.js for the history). */
export const SCHEMA_VERSION = 2;

/** localStorage key for the current schema. */
export const STORAGE_KEY = "dorm-blueprint:layout";

/**
 * Keys earlier versions saved under, read only when STORAGE_KEY is empty so
 * layouts saved before the rename still load. "dorm-with-doormat-v1" is the
 * key the original single-file app used (schema v1, see schema.js).
 */
export const LEGACY_STORAGE_KEYS = Object.freeze(["dorm-with-doormat-v1"]);

/**
 * Standard dorm furniture, in inches (w = width, h = depth when unrotated).
 * Sizes are typical and approximate; anything else goes in as a custom piece.
 */
export const CATALOG = Object.freeze([
  { name: "Twin bed", w: 39, h: 75 },
  { name: "Twin XL bed", w: 38, h: 80 },
  { name: "Full bed", w: 54, h: 75 },
  { name: "Queen bed", w: 60, h: 80 },
  { name: "Desk", w: 42, h: 24 },
  { name: "Drawers", w: 30, h: 18 },
  { name: "Shelf", w: 30, h: 12 },
  { name: "Fan", w: 12, h: 12 },
].map(Object.freeze));
