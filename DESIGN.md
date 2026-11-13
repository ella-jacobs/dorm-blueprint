# Design notes

How Dorm Blueprint is put together, and the edge cases it was designed against.
These notes were first written before the single-file original was split into
modules, so the tests could pin each case down first, and have been kept in
step with the code since.

## The pieces

```
index.html ──loads──> js/main.js  (boot: wires the three layers together)
                          │
          ┌───────────────┼──────────────────┐
          ▼               ▼                  ▼
   js/storage.js     js/planner.js       js/view.js
   LayoutStore       Planner (model)     PlannerView (DOM: SVG sheet,
   (localStorage,      ├─ Room              furniture divs, panel,
    never throws)      ├─ FurnitureItem[]   pointer + keyboard input)
                       └─ migrateLayout()   js/schema.js: any saved blob
                                            -> clean v2 layout

   Shared below them (no DOM, no state):
   js/geometry.js    pure math: parsing, snapping, clamping, overlap, scale
   js/constants.js   units, limits, scale, grid, catalog, storage keys
```

- **Units.** Everything inside the model is in **inches**. Room size is typed
  and shown in **feet** (that's how people know their room); furniture is in
  inches. Conversion happens in exactly one place, `Room` (`widthIn`/`depthIn`).
  Only `PlannerView` converts inches to pixels, via one `pxPerIn` scale
  factor (`computeScale` picks it; the pixel limits it works within are in
  `constants.js`).
- **Model vs. view.** `Planner`, `Room` and `FurnitureItem` have no DOM
  access, so all the rules (snapping, clamping to walls, overlap, rotation,
  serialization) run under `node --test`. `PlannerView` owns the DOM and asks
  the planner to do things; after each change it re-renders from the model.
- **Data flow.** user input -> `PlannerView` handler -> `Planner` method
  (validates, snaps, clamps) -> `view.render()` reads the model -> on a
  finished change `LayoutStore.save(planner.toJSON())`. On boot,
  `LayoutStore.load()` hands whatever it finds to `Planner.fromLayout()`,
  which runs it through `migrateLayout()` first.
- **Why ES modules, no build.** The original was one 300-line `index.html`.
  Splitting along model / view / storage lines makes each file readable on its
  own and lets the logic be tested without a browser, while staying a plain
  static site (no bundler, no framework, no dependencies). The one cost: ES
  modules don't load from `file://`, so local use needs a tiny static server
  (`python3 -m http.server`).

## Edge cases and failure modes

| Case | Behavior | Where | Test |
|---|---|---|---|
| Room size zero, negative, empty, or non-numeric (`"abc"`, `"1e999"`) | Input is ignored and the room keeps its last good size. The field turns red once more typing can't fix the value; a positive value under 3 ft isn't flagged while typing, since it may be the `1` of `12`. Committing the field (Enter or leaving it) puts the size in use back in it | `parseDimension`, `Room.resize`, `Room.isPastSaving` | geometry, room, planner |
| Room size absurdly large (e.g. 5000 ft) | Rejected above `MAX_ROOM_FT` (60 ft) so the sheet can't become thousands of pixels wide. Typed one key at a time, `5000` passes through `5` and `50`, which are valid and applied while typing; when the field is committed, a side whose final value is rejected goes back to its size before the edit, and the furniture goes back to where it stood | same, plus `Planner.settleRoomEdit` | geometry, room, planner |
| Room shrunk below furniture already placed | Every piece is re-clamped to the walls; a piece that can no longer fit at all is pinned to the top-left corner and flagged red | `Planner.resizeRoom`, `oversizedIds` | planner |
| Room size typed digit by digit (`30` passes through `3`) | The room follows every keystroke, but while a room field has focus each piece is clamped from where it stood when the field gained focus, so a size passed through on the way doesn't move furniture for good. Leaving the field (or starting a drag) makes the result final. Switching to another window mid-edit doesn't end the edit, and coming back doesn't restart it | `Planner.beginRoomEdit` / `resizeRoom` / `endRoomEdit`, `PlannerView` | planner |
| Custom piece bigger than the room | If it fits turned 90°, it's added rotated; if it fits neither way it's refused with a message | `Planner.addPiece`, `fitOrientation` | planner |
| Custom piece size zero, negative, non-numeric | Refused with the planner's own message (the form is `novalidate`, so the browser's tooltip never pre-empts it). Enter in any of the three fields adds the piece, like the add button | `Planner.addPiece`, `#customForm` | planner |
| Dragging past a wall / outside the sheet | Position is clamped to the room every move; the pointer is captured by the furniture layer so the drag keeps tracking outside it | `clampPosition`, `Planner.dragTo`, `PlannerView` | geometry, planner |
| Right-click on a piece, or a second finger touching down during a drag | Ignored: only the primary button starts a drag, and only the pointer that started it moves it or ends it | `PlannerView.startDrag` / `moveDrag` / `endDrag` | (manual) |
| Rotating a piece next to a wall | Rotated footprint is re-clamped so it stays inside | `FurnitureItem.rotate` | furniture |
| Overlapping pieces | Both flagged red. Edges that only touch don't count. Rugs never count (furniture sits on them) | `rectsOverlap`, `Planner.overlappingIds` | geometry, planner |
| Rug added after the furniture that stands on it | Rugs are drawn first and stay underneath even when selected, so the bed on a rug can still be clicked and dragged | `Planner.drawOrder`, `.piece.rug.sel` | planner, (manual) |
| Names that only contain "rug", "bed" or "fan" ("Rugby ball", "Bedside table", "Fancy chair") | Ordinary pieces: rug, bed and round styling match whole words only, so a name can't silently switch off overlap checks | `FurnitureItem.isRug` / `isBed` / `isRound` | furniture |
| Saved data is corrupted JSON, wrong types, missing fields, NaN/Infinity, duplicate ids, ids too large to count up from (`1e20`), rotation like 45 or -90 | Sanitized field by field; bad items dropped, ids above `MAX_ITEM_ID` treated as missing and reassigned, rotation normalized to 0/90/180/270; whole blob unusable -> start fresh | `migrateLayout` | schema |
| Saved data from the original version (unversioned, different key) | Read from the legacy key and migrated to schema v2 | `migrateLayout`, `LayoutStore` | schema, storage |
| `localStorage` unavailable (private mode, blocked cookies, quota full) — access itself can throw | Every access is wrapped; the app runs normally and shows "saving is off" | `LayoutStore` | storage |
| Furniture names containing HTML | Rendered with `textContent`, never `innerHTML`; a strict Content-Security-Policy (`default-src 'self'`) also blocks injected inline script, as a second line of defense | `PlannerView`, `index.html` | (manual) |
| Long name on a small piece (a 40-character name on a 12″ fan) | Clipped to the piece's box, keeping the start of the label in view, instead of spilling over other pieces and the walls; words aren't split, and the Selected panel shows the full name | `.piece` in `css/style.css` | (manual) |
| `index.html` opened from disk (`file://`, e.g. double-clicked after a ZIP download) | Browsers block the ES modules, so the planner can't start; a classic script that still runs there shows a note explaining how to serve the folder | `js/file-warning.js`, `#fileWarning` | (manual) |
| Window resize / phone width | Scale is recomputed from the available width on resize; a room too big for the screen scrolls inside its own frame, never the page | `computeScale`, `PlannerView` | geometry |
| Keyboard shortcuts while typing, or with Cmd/Ctrl held | Ignored, so typing "r" in a name field or Cmd+R (reload) doesn't rotate | `PlannerView` | (manual) |
| No mouse (keyboard or screen reader) | Every piece is a focusable button named with its size and any overlap / too-big flag; Tab onto a piece selects it, and focus survives each redraw (after Delete it waits on the furniture layer, so the next Tab reaches the first piece) | `PlannerView.drawFurniture` / `selectPieceFrom` | (manual) |

## Manual test checklist (browser-only behavior)

1. Serve the folder, open it, add a Twin XL bed and a desk; drag the desk onto
   the bed: both turn red. Drag it off: they clear.
2. Drag a piece hard past each wall and release outside the sheet: it stops at
   the wall and the drag ends cleanly.
3. Select a piece, press R, Delete, and the arrow keys (Shift = 6″ steps).
   Click into a text field and press R: nothing rotates. Without the mouse,
   Tab from the reset button onto a piece: it is selected, and R and the
   arrow keys act on it.
4. Type `0`, `-4` and `5000` into room width one key at a time, pressing Tab
   after each: the field turns red once the value can't become valid (at
   `500` for `5000`), and after Tab the room and the field are back to the
   size before you started. In Firefox or Safari also try `abc` (Chrome
   doesn't let letters into a number field). Type `12`: the `1` isn't marked
   red, and the room resizes. Place a piece away from the top-left corner,
   then type `30` into room width one digit at a time: the piece ends where
   it started, not in the corner.
5. Reload: the layout comes back. Open in a private window: the app works
   and the "saving is off" note shows only if storage is actually blocked.
6. Narrow the window to phone width: the panel wraps under the sheet, no
   sideways page scroll.
7. Add a Twin XL bed, then a custom 60 × 96 "area rug" (press Enter in the
   depth field to add it): the bed is still drawn over the rug and can be
   dragged, even with the rug selected.
8. Open `index.html` straight from Finder: a red note explains the page has
   to be served, and how.
