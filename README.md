# D3 Pie Chart — UI Builder custom component

A configurable **pie / donut / sunburst** chart for ServiceNow UI Builder, rendered with
[D3.js](https://d3js.org/). The entire look-and-feel is driven by component properties, so
page builders can restyle it from the UI Builder property panel without touching code. One
component renders three related shapes (selected via the **Chart type** property): a pie, a
donut (pie with a hole), or a multi-ring sunburst. It emits events you can hook (click the
chart, click/hover a slice to drill in).

- **Component tag:** `x-2114311-pie-chart-uic`
- **Scope:** `x_2114311_pie_0`
- **Renderer:** Seismic (`@servicenow/ui-renderer-snabbdom`) + D3 v7

> **Member of the D3 chart family** (shares the `x_2114311` vendor prefix with the line/column
> charts). It does **not** share their `series` data contract — see
> [Data shape — how it differs from the line/column chart](#data-shape--how-it-differs-from-the-linecolumn-chart).

---

## Project layout

```
src/x-2114311-pie-chart-uic/
├── index.js        # createCustomElement: properties, view (stable container), lifecycle handlers
├── chart.js        # drawChart(container, props, dispatch) — the D3 rendering (pie/donut/sunburst)
├── sampleData.js   # SAMPLE_SLICES (flat) + SAMPLE_HIERARCHY (tree) fallbacks so it renders on drop
├── styles.scss     # host + container sizing, tooltip, hover/focus affordances
└── __tests__/
now-ui.json         # UI Builder manifest: properties + actions exposed to authors
now-cli.json        # CLI build config
package.json        # deps incl. d3
scripts/verify_chart.mjs  # headless renderer verification (esbuild + jsdom)
server/             # platform-side Script Include + Data Transform sources (see below)
```

D3 owns the SVG imperatively. The Seismic view renders only a single `.pc-root` div; the
chart is (re)drawn from the `COMPONENT_RENDERED` / `COMPONENT_DOM_READY` lifecycle actions,
and a `ResizeObserver` redraws it when the UI Builder slot resizes. This keeps snabbdom's
virtual DOM and D3's direct DOM mutation on separate elements.

---

## Develop & deploy

> Requires the `snc` CLI with the `ui-component` extension and a configured connection
> profile.

```powershell
# One-time: install the CLI and point it at your instance
npm install -g @servicenow/cli
snc configure profile set            # enter instance URL + credentials

# Install JS deps for this project
npm install

# Local dev harness (hot-reloading), opens example/element.js
snc ui-component develop --open

# Build the deployable update set XML without contacting the instance
snc ui-component generate-update-set --offline

# Build and push the component to the connected instance
snc ui-component deploy
```

After deploying, open **UI Builder → add component → "D3 Pie Chart"** (category
_Primitives_). Bind `data` to a data resource (or leave it empty to show sample data), pick
**Data · Chart type** (pie/donut/sunburst), tune the look-and-feel, and wire the events under
the component's **Events** section.

---

## Data shape — how it differs from the line/column chart

The **line and column** charts in this family use a `series` array — a list of named series,
each carrying its own `data` array of `{ label, value }` points:

```jsonc
// LINE / COLUMN chart `series` property (NOT used by this pie component)
[
  {
    "name": "Submitted",
    "color": "#2E93fA",
    "data": [
      { "label": "Jan", "value": 44 },
      { "label": "Feb", "value": 55 },
    ],
  },
  {
    "name": "Resolved",
    "color": "#66DA26",
    "data": [
      { "label": "Jan", "value": 35 },
      { "label": "Feb", "value": 41 },
    ],
  },
]
```

This **pie / donut / sunburst** component instead uses a single `data` property that is
**one of two shapes**, auto-detected:

**1) Flat slice array** — for pie, donut, or a single-ring sunburst. Each entry is one slice:

```jsonc
[
  { "label": "Open", "value": 42, "color": "#2E93fA" },
  { "label": "In Progress", "value": 27, "color": "#66DA26" },
  { "label": "Closed", "value": 73, "color": "#E91E63" },
]
```

**2) Hierarchy tree** — for a multi-ring sunburst. Leaf nodes carry `value`; internal nodes
sum their children:

```jsonc
{
  "name": "All Tickets",
  "children": [
    {
      "name": "Hardware",
      "children": [
        { "name": "Laptop", "value": 24 },
        { "name": "Desktop", "value": 13 },
      ],
    },
    {
      "name": "Network",
      "children": [
        { "name": "VPN", "value": 19 },
        { "name": "Wi-Fi", "value": 22 },
      ],
    },
    { "name": "Access", "value": 8 },
  ],
}
```

**Auto-detection:** if `data` is an **Array** → flat slices; if it's an **object with a
`children` array** → a hierarchy.

**Cross-shape behavior:**

| Chart type  | Flat array input    | Hierarchy input                                                         |
| ----------- | ------------------- | ----------------------------------------------------------------------- |
| Pie / Donut | one slice per entry | top-level children become the slices (each summed over its descendants) |
| Sunburst    | a single ring       | full multi-ring nesting                                                 |

### Why the difference

A pie/donut is a **part-to-whole** of one dimension — there are no multiple "series", just
slices. A sunburst is inherently **hierarchical**. Neither maps onto the `series` array
(which models "N series × M shared categories"). So this component takes `data` directly as
slices or a tree.

> The server-side **`D3SliceData`** Script Include (in `server/`) produces both of these
> shapes from real platform data, so authors don't hand-build them. (Contrast with the
> line/column charts' `D3ChartData`, which emits the `series` array.)

---

## Feeding data from the platform (Data Transform)

You rarely want to hand-write `data`. The recommended pattern turns real table data into the
slice/hierarchy JSON **on the server** and binds it straight to _Data · Chart data_. All
transform logic lives in a reusable **Script Include** (`server/D3SliceData.js`); a
**Transform data resource** calls it and exposes its output to UI Builder.

```
Table ──GlideAggregate──▶ D3SliceData (Script Include) ──slices/tree JSON──▶ Transform data resource
                                                                                  │ @data.<name>.output
                                                                                  ▼
                                                                        Data · Chart data
```

Server-side source files live in **`server/`** (full setup, including the **required execute
ACL**, is in `server/README.md`):

| File                                            | What it is                                                          |
| ----------------------------------------------- | ------------------------------------------------------------------- |
| `server/D3SliceData.js`                         | Script Include — `fromAggregate()`, `fromHierarchy()`, `fromRows()` |
| `server/d3-pie-chart-data.transform.js`         | FLAT-slices data resource script                                    |
| `server/d3-pie-chart-data.properties.json`      | FLAT-slices data resource inputs                                    |
| `server/d3-pie-chart-data-tree.transform.js`    | HIERARCHY data resource script (sunburst)                           |
| `server/d3-pie-chart-data-tree.properties.json` | HIERARCHY data resource inputs                                      |
| `server/sanity-test.background.js`              | Verify the output shapes in Scripts - Background                    |

- **Pie/donut:** bind _Data · Chart data_ → `@data.d3_pie_chart_data.output` (from
  `fromAggregate`), set **Chart type** to Pie/Donut.
- **Sunburst:** bind _Data · Chart data_ → `@data.d3_pie_chart_data_hierarchy.output` (from
  `fromHierarchy`, a two-level grouping), set **Chart type** to Sunburst.

> **The execute ACL is required** (Type `ux_data_broker`, Operation `execute`, Name = the
> data broker's sys_id, plus one permissive criterion such as `UserIsAuthenticated`) or the
> resource silently fails with "ACL failed for databroker". See `server/README.md`.

---

## Chart type behavior

| `chartType` | Renders                   | Notes                                                                                |
| ----------- | ------------------------- | ------------------------------------------------------------------------------------ |
| `pie`       | full arcs from the center | set `innerRadius` to 0 (default)                                                     |
| `donut`     | pie with a hole           | set `innerRadius` 0–0.9 (e.g. 0.5); add a `centerLabel` (supports `{total}`)         |
| `sunburst`  | nested rings              | uses `d3.partition` + `arc`; flat data → single ring; cap rings with `sunburstDepth` |

`startAngle` / `endAngle` (degrees) carve a partial arc — e.g. a donut with `startAngle -90`
/ `endAngle 90` draws a **half-donut gauge**. `padAngle` puts a gap between slices,
`cornerRadius` rounds them, `slicePadding` shrinks each slice's outer edge.

---

## Configure properties

Panel labels are **prefixed by section** (`Slices · …`, `Labels · …`, etc.) to mimic the
native Data Visualization layout.

> **D3 format specifiers** — value labels and the tooltip accept a
> [d3-format](https://github.com/d3/d3-format#locale_format) number string (`.0f`, `,.0f`,
> `$,.0f`, `.1f`).

### Data

| Property   | `name`      | Default         | Description                                                                                       |
| ---------- | ----------- | --------------- | ------------------------------------------------------------------------------------------------- |
| Chart data | `data`      | built-in sample | Flat slice array `[ {label,value,color?} ]` OR hierarchy `{ name, children:[…] }`. Auto-detected. |
| Chart type | `chartType` | `Pie`           | **Pie**, **Donut**, or **Sunburst**.                                                              |

### Header & border

| Property         | `name`             | Default             |
| ---------------- | ------------------ | ------------------- |
| Title            | `chartTitle`       | `Tickets by Status` |
| Title font size  | `titleFontSize`    | `18`                |
| Title color      | `titleColor`       | `#374151`           |
| Width            | `componentWidth`   | `50%`               |
| Padding          | `componentPadding` | `12px`              |
| Background color | `backgroundColor`  | `transparent`       |
| Border color     | `borderColor`      | blank               |
| Border width     | `borderWidth`      | `0`                 |
| Border radius    | `borderRadius`     | `0`                 |

### Display

| Property                | `name`                       | Default                  | Description                                                                            |
| ----------------------- | ---------------------------- | ------------------------ | -------------------------------------------------------------------------------------- |
| Chart height (px)       | `chartHeight`                | `360`                    | Height of the chart in pixels.                                                         |
| Animate                 | `animate`                    | `true`                   | Sweep slices in on first render / data change.                                         |
| Animation duration (ms) | `animationDuration`          | `800`                    |                                                                                        |
| Animation easing        | `animationEasing`            | `Cubic out`              | Linear, Cubic out, Cubic in-out, Quad out, Exp out, Back out, Bounce out, Elastic out. |
| Base font family        | `fontFamily`                 | blank                    | Inherit from the page when blank.                                                      |
| Drop shadow             | `dropShadow`                 | `false`                  | Soft drop shadow on the slices.                                                        |
| Shadow color / blur     | `shadowColor` / `shadowBlur` | `rgba(0,0,0,0.25)` / `4` | When drop shadow on.                                                                   |
| Hover highlight         | `hoverHighlight`             | `true`                   | Pie/donut: pop the slice out; sunburst: brighten the arc.                              |
| Dim others on hover     | `hoverDimOthers`             | `false`                  | Fade the other slices while hovering one.                                              |

### Slices

| Property                     | `name`            | Default | Description                                                             |
| ---------------------------- | ----------------- | ------- | ----------------------------------------------------------------------- |
| Inner radius (donut hole)    | `innerRadius`     | `0`     | Fraction 0–0.9 removed from the center (0 = pie).                       |
| Pad angle (gap)              | `padAngle`        | `0.005` | Angular gap between slices, in radians.                                 |
| Corner radius                | `cornerRadius`    | `0`     | Round slice corners, in pixels.                                         |
| Start angle (degrees)        | `startAngle`      | `0`     | First slice's leading edge (0 = 12 o'clock).                            |
| End angle (degrees)          | `endAngle`        | `360`   | Where the last slice ends (360 = full circle; e.g. 0/180 = half donut). |
| Sort                         | `sortSlices`      | `None`  | None / Value high→low / Value low→high / Label.                         |
| Outer padding (px)           | `slicePadding`    | `0`     | Shrink each slice's outer radius to separate slices.                    |
| Group small slices below (%) | `minSlicePercent` | `0`     | Combine slices below this percent into "Other" (pie/donut). 0 = off.    |
| Sunburst rings (max depth)   | `sunburstDepth`   | `0`     | Max rings to draw (sunburst). 0 = all.                                  |

### Colors

| Property             | `name`            | Default     | Description                                                                                         |
| -------------------- | ----------------- | ----------- | --------------------------------------------------------------------------------------------------- |
| Use per-slice colors | `useSeriesColors` | `true`      | Use each slice's own `color` when present.                                                          |
| Color scheme         | `colorScheme`     | `Custom`    | A built-in D3 scheme (Category10, Tableau10, Set2, Set3, Paired, Dark2, Pastel1, Accent) or Custom. |
| Color palette        | `colorPalette`    | 8-color set | JSON array used when _Use per-slice colors_ is off and scheme is Custom.                            |

### Labels

| Property               | `name`                | Default   | Description                                                                                        |
| ---------------------- | --------------------- | --------- | -------------------------------------------------------------------------------------------------- |
| Mode                   | `labelMode`           | `Percent` | None / Inside (value) / Outside (label) / Leader line / Percent.                                   |
| Value format           | `labelFormat`         | blank     | D3 number format for value labels.                                                                 |
| Font size              | `labelFontSize`       | `12`      |                                                                                                    |
| Color                  | `labelColor`          | `#374151` |                                                                                                    |
| Center label (donut)   | `centerLabel`         | blank     | Donut/sunburst center text. `{total}` = formatted sum; `\n` = line break. Needs `innerRadius` > 0. |
| Center label font size | `centerLabelFontSize` | `22`      |                                                                                                    |
| Center label color     | `centerLabelColor`    | `#374151` |                                                                                                    |

### Legend

| Property                   | `name`              | Default | Description                                                         |
| -------------------------- | ------------------- | ------- | ------------------------------------------------------------------- |
| Show legend                | `showLegend`        | `true`  | Legend of slice labels (top-level slices).                          |
| Position                   | `legendPosition`    | `Right` | Top / Right / Bottom.                                               |
| Font size                  | `legendFontSize`    | `12`    |                                                                     |
| Clickable to toggle slices | `legendInteractive` | `false` | Click a legend item to hide/show a slice (pie/donut; not sunburst). |

### Tooltip

| Property                | `name`                                   | Default                           | Description                                                                                                                 |
| ----------------------- | ---------------------------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Show tooltip            | `showTooltip`                            | `true`                            |                                                                                                                             |
| Template                | `tooltipTemplate`                        | `<strong>{label}</strong>…`       | Tokens: `{label}`, `{value}`, `{formattedValue}`, `{percent}`, `{swatch}`, `{color}`. Interpolated values are HTML-escaped. |
| Follow cursor           | `tooltipFollowCursor`                    | `true`                            |                                                                                                                             |
| Background / Text color | `tooltipBackground` / `tooltipTextColor` | `rgba(17,24,39,0.92)` / `#ffffff` |                                                                                                                             |
| Font size               | `tooltipFontSize`                        | `12`                              |                                                                                                                             |

---

## Events (actions)

| Action          | When                                     | Payload                                       |
| --------------- | ---------------------------------------- | --------------------------------------------- |
| `CHART_CLICKED` | Click the chart background (not a slice) | `sliceCount`                                  |
| `SLICE_CLICKED` | Click a slice/arc (drill-in)             | `label`, `value`, `percent`, `depth`, `color` |
| `SLICE_HOVERED` | Hover a slice/arc                        | `label`, `value`, `percent`                   |

In UI Builder, add an event handler on (for example) `SLICE_CLICKED` to navigate, open a
record, or set a page parameter using the payload of the clicked slice. For a sunburst,
`depth` tells you which ring was clicked (1 = innermost).

---

## Verifying changes without an instance

`chart.js` imports only d3 submodules, so it can be bundled and run headless:

```bash
node scripts/verify_chart.mjs --chart src/x-2114311-pie-chart-uic/chart.js
```

It esbuild-bundles `chart.js` with real d3, boots jsdom, and calls
`drawChart(container, props, () => {})` across **51 scenarios** (pie/donut/sunburst, empty
data, single slice, all-zero, many slices + grouping, every label mode, legend toggle,
half-donut, sort variants, animate off, etc.), asserting an `<svg>` is produced and nothing
throws. The script auto-installs its deps (`d3@7`, `jsdom`, `esbuild`) into a temp dir on
first run.

Also validate JSON: `node -e "JSON.parse(require('fs').readFileSync('now-ui.json','utf8'))"`
(and the `server/*.properties.json` files).

---

## Conventions (if you extend this)

- **Named d3 submodule imports only** (`import { arc, pie } from 'd3-shape'`), never
  `import * as d3` — the prod build tree-shakes a passed-around namespace and breaks.
- **No `d3-transition`** — animate with `requestAnimationFrame` (here, tweening arc angles).
- **Three-places sync:** every property lives in `now-ui.json`, the `properties` block in
  `index.js`, and a read in `chart.js` (outer-widget styling props are read in `index.js`).
- **Server files are ES5** (`server/*.js`).
- **Tabs** for JS indentation; ESLint `@tectonic/tectonic/servicenow`.
