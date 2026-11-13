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
 * Boot the app.
 * Side effects: reads/writes localStorage (if available), builds the UI.
 */
function main() {
  const store = new LayoutStore();
  const planner = Planner.fromLayout(store.load());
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
