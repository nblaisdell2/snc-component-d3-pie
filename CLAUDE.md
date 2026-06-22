# CLAUDE.md — D3 Pie / Donut / Sunburst Chart UI component

Context for Claude Code (or any agent) continuing work on this project.

## What this is

A ServiceNow **Next Experience / UI Builder** custom component that renders a configurable
**pie, donut, OR sunburst** chart with D3 v7 — one component, three shapes selected by the
`chartType` property. It is a sibling of the **D3 Line Chart** and **D3 Column Chart**
components and mirrors their architecture and conventions, but uses a DIFFERENT data
contract (slices/hierarchy, not `series`).

- Component tag: `x-1295779-pie-chart-uic`  ·  Scope: `x_1295779_pie_0`  ·  CSS prefix `pc`
- Vendor prefix `x_1295779` is shared with the line/column charts (same publisher).

## Architecture (important conventions)

- **Seismic + D3 split.** The snabbdom `view` renders only a single stable `<div class="pc-root">`.
  D3 owns the SVG imperatively. `drawChart(container, props, dispatch)` in
  `src/x-1295779-pie-chart-uic/chart.js` fully re-renders on every property change. Never mix
  snabbdom virtual DOM with D3 mutation on the same nodes.
- **Lifecycle** (`index.js`): redraw on `COMPONENT_RENDERED` and `COMPONENT_PROPERTY_CHANGED`;
  a `ResizeObserver` (wired in `COMPONENT_DOM_READY`) redraws on width changes only, and skips
  re-animating so the sweep-in isn't snapped to its end state.
- **D3 imports must be NAMED submodule imports** (`import { arc, pie } from 'd3-shape'`,
  `import { hierarchy, partition } from 'd3-hierarchy'`), not `import * as d3`. The ServiceNow
  prod build tree-shakes a passed-around namespace object and would strip methods. Only the
  `d3` meta-package is a dependency; submodules resolve through it.
- **No `d3-transition`.** The sweep-in animation tweens each arc's angle from the start angle
  via `requestAnimationFrame`. Don't introduce `d3-transition` — it gets tree-shaken out of
  the prod bundle.
- **Indentation is TABS** in JS (see `.editorconfig`); ESLint uses `@tectonic/tectonic/servicenow`.
- **Server files are ES5** (`server/*.js`) — scoped/global ServiceNow compatibility (no `let`/
  arrow funcs/template literals in those).

## Files

- `src/x-1295779-pie-chart-uic/index.js` — `createCustomElement`: property defaults + lifecycle.
  Also picks the sample fallback (flat for pie/donut, hierarchy for sunburst) and applies the
  outer-widget styling props (width/padding/border) to the host element.
- `src/x-1295779-pie-chart-uic/chart.js` — the D3 renderer (the bulk of the logic): a single
  `drawChart` that branches into `drawPieDonut()` and `drawSunburst()`, with shared
  legend/tooltip/empty-state/animation helpers.
- `src/x-1295779-pie-chart-uic/sampleData.js` — `SAMPLE_SLICES` (flat) + `SAMPLE_HIERARCHY` (tree).
- `src/x-1295779-pie-chart-uic/styles.scss` — host/container/tooltip styles (`pc-` prefix).
- `now-ui.json` — UI Builder manifest: every property (section-prefixed labels) + the
  `CHART_CLICKED` / `SLICE_CLICKED` / `SLICE_HOVERED` actions. **Keep in sync with the
  `properties` block in `index.js` and the prop reads in `chart.js`.**
- `scripts/verify_chart.mjs` — headless renderer verification (esbuild + jsdom), 51 scenarios.
- `server/` — platform-side sources (Script Include `D3SliceData` + two Data Transform
  scripts/properties + a sanity-test background script). NOT shipped by `snc ui-component deploy`;
  created as platform records on the instance. See README "Feeding data from the platform".

## Data contract (DIFFERENT from line/column)

The line/column charts use a `series` array `[ { name, color, data:[{label,value}] } ]`. THIS
component uses a single `data` property that is EITHER:

- **Flat slices:** `[ { label, value, color? } ]` (pie/donut, single-ring sunburst), or
- **Hierarchy:** `{ name, children: [ { name, value } | { name, children:[…] } ] }` (multi-ring
  sunburst).

Auto-detected: an Array → flat; an object with `children` → hierarchy. For pie/donut from a
hierarchy, the top-level children become the slices (summed over descendants). For sunburst
from a flat array, a single ring. `server/D3SliceData.js` produces both shapes
(`fromAggregate` → flat, `fromHierarchy` → tree, `fromRows` → flat).

## Build / dev / deploy

```bash
npm install
snc ui-component develop --open          # local hot-reload harness (example/element.js)
snc ui-component generate-update-set --offline
snc ui-component deploy                   # push to the connected instance
```
Requires the `snc` CLI (`npm i -g @servicenow/cli`) + a configured profile
(`snc configure profile set`). The CLI needs a real instance connection.

## How to verify changes without an instance

`chart.js` imports only d3 submodules, so it bundles and runs headless:

```bash
node scripts/verify_chart.mjs --chart src/x-1295779-pie-chart-uic/chart.js
```

It esbuild-bundles `chart.js` with real d3, boots jsdom, and runs `drawChart` across 51
property/data scenarios (pie/donut/sunburst, empty/single/all-zero data, many slices +
grouping, every label mode, half-donut, sort variants, legend toggle, animate off, …),
asserting an `<svg>` is produced and nothing throws. Deps (`d3@7`, `jsdom`, `esbuild`)
auto-install into a unique temp dir (`snc-d3-verify-pie`).

## Likely next tasks / ideas

- Drill-down sunburst (click a ring to zoom into that branch).
- Real unit tests under `__tests__/` (currently a stub) using the jsdom approach above.
- If adding a property: update `now-ui.json` (manifest), `index.js` (default), and read it in
  `chart.js` (or `index.js` for host-level styling) — all three places.
