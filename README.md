# Dorm Blueprint

A to-scale dorm room planner in the browser: type your room's dimensions, drag in standard dorm furniture, and see what actually fits before move-in.

<!-- TODO(Ella): one or two sentences on why you built this -->

![Dorm Blueprint: an 11 × 14 ft room drawn as a blueprint. A Twin XL bed, drawers, desk, shelf, rug, mini fridge and fan are placed to scale; the drawers overlap the bed, so both are outlined in red, and the selected desk is highlighted with its distance to each wall shown in the side panel](docs/screenshot.png)

<!-- Live demo link goes here once the site is deployed (see Deploy). -->

## What it does

- **Room to scale.** Enter width and depth in feet; the room is drawn as a blueprint with a one-foot grid and dimension lines, scaled to fit the window.
- **Furniture catalog.** Twin, Twin XL, Full and Queen beds, desk, drawers, shelf and fan, plus custom pieces (mini fridge, futon, rug…) sized in inches.
- **Drag, rotate, nudge.** Drag to place (snaps to a 6″ grid, or 1″ steps with snap off), `R` rotates, `Delete` removes, arrow keys nudge 1″ (`Shift` for 6″). Without a mouse, `Tab` selects each piece in turn.
- **Checks as you go.** Pieces that overlap, or that no longer fit after you shrink the room, turn red. Rugs never count as overlapping. The selected piece shows its distance to every wall.
- **Saved in your browser** (localStorage). No account, no server.

Furniture sizes are typical dorm sizes and approximate; they live in the `CATALOG` table in [`js/constants.js`](js/constants.js).

## How it works

Plain HTML, CSS and JavaScript ES modules: no framework, no build step, no dependencies. The model works in inches and never touches the DOM, so every rule runs under `node --test`; only the view converts inches to pixels, through one scale factor.

```
boot   LayoutStore.load() ──> Planner.fromLayout() ──> PlannerView.init() draws it
         any saved blob, old or corrupt, goes through migrateLayout() first

edit   pointer / key / form ──> PlannerView ──> Planner method ──> render() from the model
                                                validate, snap to grid,
                                                clamp to walls, flag overlaps

save   each finished change ──> LayoutStore.save(planner.toJSON())
```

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

The view redraws everything from the model after each change, so the screen can't drift from the data. Saved layouts are versioned (schema v2) and sanitized field by field on load, so a corrupted or older save can't break the page. [`DESIGN.md`](DESIGN.md) has the full design notes and the edge-case table the tests were written from: zero, negative and huge sizes, non-numeric input, furniture bigger than the room, dragging past walls, overlaps, corrupted or old saves, storage blocked in private mode, window resize.

## Quick start

ES modules don't load from `file://`, so serve the folder with any static server:

```sh
git clone https://github.com/ella-jacobs/dorm-blueprint.git
cd dorm-blueprint
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

## Run the tests

Requires Node 20 or newer; nothing to install.

```sh
node --test        # or: npm test
```

The suite covers geometry, the Room / FurnitureItem / Planner models, save-and-restore round trips, migration of old and corrupted saved data, and storage that is missing, blocked or full. Browser-only behavior (dragging, keyboard, layout) has a manual checklist in [`DESIGN.md`](DESIGN.md#manual-test-checklist-browser-only-behavior).

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs the same command on Node 20, 22, 24 and 26 for every push and pull request.

## Project structure

```
.
├── .github/workflows/
│   └── ci.yml            runs node --test on Node 20, 22, 24 and 26
├── index.html            page markup
├── css/style.css         blueprint styling
├── js/
│   ├── main.js           entry point: load, build the UI, save on change
│   ├── file-warning.js   explains the blank page if index.html is opened from disk
│   ├── constants.js      units, limits, scale, grid, catalog, storage keys
│   ├── geometry.js       pure layout math
│   ├── room.js           Room model
│   ├── furniture.js      FurnitureItem model
│   ├── planner.js        Planner model (the app's state and rules)
│   ├── schema.js         saved-layout migration and sanitizing
│   ├── storage.js        LayoutStore (localStorage wrapper)
│   └── view.js           PlannerView (DOM rendering and input)
├── tests/                node --test unit tests for geometry, room, furniture,
│                         planner, schema and storage (one *.test.js each)
├── docs/screenshot.png   README screenshot
├── DESIGN.md             design notes, edge cases, manual test checklist
├── package.json          "type": "module" for Node; npm test, npm run serve
└── LICENSE
```

## Deploy

It's a static site, so it can be hosted as-is: on Vercel with no build command and the repo root as the output directory, or on GitHub Pages. It is **not deployed** yet.

## Credits

Built by Ella Jacobs.

## License

[MIT](LICENSE)
