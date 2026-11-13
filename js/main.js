/**
 * main.js — entry point: restores the saved layout and starts the planner UI.
 *
 * Role: the only place the three layers meet. Loaded by index.html as an ES
 * module (`<script type="module">`), so it runs after the DOM is parsed.
 *
 *   LayoutStore.load() -> Planner.fromLayout() -> new PlannerView().init()
 *   every finished change -> LayoutStore.save(planner.toJSON())
 */

import { LayoutStore } from "./storage.js";
import { Planner } from "./planner.js";
import { PlannerView } from "./view.js";

/**
 * Rebuild the planner from storage. migrateLayout() sanitizes every field,
 * so this isn't expected to throw; if a bug ever let a bad save through,
 * starting with an empty room beats leaving a blank page until the user
 * clears site data.
 *
 * @param {LayoutStore} store
 * @returns {Planner} the saved layout, or a fresh planner
 */
function restorePlanner(store) {
  try {
    return Planner.fromLayout(store.load());
  } catch {
    return new Planner();
  }
}

/**
 * Boot the app.
 * Side effects: reads/writes localStorage (if available), builds the UI.
 */
function main() {
  const store = new LayoutStore();
  const planner = restorePlanner(store);
  const view = new PlannerView({
    planner,
    onChange: () => {
      if (!store.save(planner.toJSON())) view.showSavingOff();
    },
  });
  view.init();
  if (!store.available) view.showSavingOff();
}

main();
