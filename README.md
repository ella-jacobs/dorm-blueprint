# Dorm Blueprint

A to-scale dorm room planner in the browser: type your room's dimensions, drag in standard dorm furniture, and see what actually fits before move-in.

<!-- TODO(Ella): one or two sentences on why you built this -->

![Dorm Blueprint: an 11 × 14 ft room drawn as a blueprint with a Twin XL bed, desk, drawers, shelf, rug, mini fridge and fan placed to scale](docs/screenshot.png)

**Live demo:** not deployed yet (see [Deploy](#deploy)).

## What it does

- **Room to scale.** Enter width and depth in feet; the room is drawn as a blueprint with a one-foot grid and dimension lines, scaled to fit the window.
- **Furniture catalog.** Twin, Twin XL, Full and Queen beds, desk, drawers, shelf, fan, plus custom pieces (mini fridge, futon, rug…) in inches.
- **Drag, rotate, nudge.** Drag to place (snaps to a 6″ grid, or 1″ steps with snap off), `R` rotates, `Delete` removes, arrow keys nudge 1″ (`Shift` for 6″).
- **Checks as you go.** Pieces that overlap, or that no longer fit after you shrink the room, turn red. Rugs never count as overlapping. The selected piece shows its distance to every wall.
- **Saved in your browser** (localStorage). No account, no server.

Furniture sizes are typical dorm sizes and approximate; they live in the `CATALOG` table in [`js/constants.js`](js/constants.js).

## How it works

Plain HTML, CSS and JavaScript ES modules. No framework, no build step, no dependencies.

```
index.html ──> js/main.js
                 ├─ js/storage.js   LayoutStore   localStorage, never throws
                 ├─ js/planner.js   Planner       room + furniture + rules   ─┐
                 │    ├─ js/room.js       Room            feet <-> inches     │ pure, no DOM,
                 │    ├─ js/furniture.js  FurnitureItem   size/rotate/move    │ unit-tested
                 │    ├─ js/schema.js     migrateLayout   old/corrupt saves   │ with node --test
                 │    └─ js/geometry.js   snapping, clamping, overlap, scale ─┘
                 └─ js/view.js      PlannerView   all DOM: SVG sheet, drag, keys
```

The model works in inches and never touches the DOM; the view converts to pixels with one scale factor and redraws from the model after every change, then `main.js` saves the layout. Saved data is versioned (schema v2) and sanitized on load, so a corrupted or older save can't break the page. [`DESIGN.md`](DESIGN.md) has the full design notes and the edge-case table the tests were written from (zero/negative/huge sizes, non-numeric input, furniture bigger than the room, dragging past walls, overlaps, corrupted or old saves, storage blocked in private mode, window resize).

## Run it locally

ES modules don't load from `file://`, so serve the folder with any static server:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

## Run the tests

Requires Node 20 or newer; nothing to install.

```sh
node --test
```

Covers geometry, the Room / FurnitureItem / Planner models, save-and-restore round trips, migration of old and corrupted saved data, and storage that is missing, blocked or full. Browser-only behavior (dragging, keyboard, layout) has a manual checklist in [`DESIGN.md`](DESIGN.md#manual-test-checklist-browser-only-behavior).

## Project structure

```
index.html            page markup
css/style.css         blueprint styling
js/constants.js       units, limits, scale, grid, catalog, storage keys
js/geometry.js        pure layout math
js/room.js            Room model
js/furniture.js       FurnitureItem model
js/planner.js         Planner model (the app's state and rules)
js/schema.js          saved-layout migration and sanitizing
js/storage.js         LayoutStore (localStorage wrapper)
js/view.js            PlannerView (DOM rendering and input)
js/main.js            entry point
tests/*.test.js       node --test unit tests
docs/screenshot.png   README screenshot
DESIGN.md             design notes, edge cases, manual test checklist
package.json          marks js/ as ES modules for node; `npm test` = `node --test`
```

## Deploy

It's a static site, so it can be hosted as-is (for example on Vercel with no build command and the repo root as the output directory, or GitHub Pages). It is **not deployed** yet.

## Credits

Built by Ella Jacobs.

## License

[MIT](LICENSE)
