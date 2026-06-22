# server/ — platform-side data binding

Platform-side sources for feeding real data to the **D3 Pie Chart** component. These
are created as **records on the instance** (they are NOT shipped by `snc ui-component
deploy`); the files here are the version-controlled source.

This chart's data contract differs from the line/column chart family. A pie/donut/
sunburst consumes ONE of two shapes (auto-detected by the component):

- **Flat slices** (pie / donut / single-ring sunburst):
  `[ { "label": "Open", "value": 42, "color": "#2E93fA" }, ... ]`
- **Hierarchy tree** (multi-ring sunburst):
  `{ "name": "All", "children": [ { "name": "Hardware", "children": [ { "name": "Laptop", "value": 24 } ] } ] }`

So the Script Include here is **`D3SliceData`** (not `D3ChartData`) — it emits these
slice/hierarchy shapes rather than the `series` array used by the other charts.

## Files

| File | What it is |
|---|---|
| `D3SliceData.js` | Script Include — `fromAggregate()`, `fromHierarchy()`, `fromRows()` |
| `d3-pie-chart-data.transform.js` | FLAT-slices data resource script (delegates to `fromAggregate`) |
| `d3-pie-chart-data.properties.json` | FLAT-slices data resource inputs |
| `d3-pie-chart-data-tree.transform.js` | HIERARCHY data resource script (delegates to `fromHierarchy`) |
| `d3-pie-chart-data-tree.properties.json` | HIERARCHY data resource inputs |
| `sanity-test.background.js` | Logs sample flat + hierarchy output to verify the shape |

## Setup (one time)

1. **Create the Script Include.** *System Definition → Script Includes → New*. Name it
   `D3SliceData`, set **Accessible from = All application scopes**, **Client callable =
   false**, and paste `D3SliceData.js`. Save.

2. **Create the Transform data resource(s).** In UI Builder: **Add data resource →
   Transform** (creates a `sys_ux_data_broker_transform` record), **Mutates server data**
   unchecked (read-only).
   - **Flat (pie/donut):** Name it e.g. `D3 Pie Chart Data`. Paste
     `d3-pie-chart-data.transform.js` into the **Script** field, and the **bare JSON array**
     from `d3-pie-chart-data.properties.json` into the **Properties** field (must be just
     the `[ … ]` array — wrapping it in an object or adding a `"readOnly"` entry leaves the
     config panel blank and disables **Add**).
   - **Hierarchy (sunburst):** create a SECOND data resource e.g. `D3 Pie Chart Data
     (Hierarchy)` using `d3-pie-chart-data-tree.transform.js` + `…-tree.properties.json`
     (it needs its own execute ACL too).

3. **Create the execute ACL** (required — the resource won't run without it; you'd get
   "ACL failed for databroker"):
   - Get the data broker's **sys_id** (`sys_ux_data_broker_transform.list` → open → copy
     sys_id).
   - **Elevate roles:** profile menu → **Elevate role** → **security_admin**.
   - **System Security → Access Control (ACL) → New**: **Type** = `ux_data_broker`,
     **Operation** = `execute`, **Name** = paste the data broker **sys_id** (click the
     padlock to switch Name to free text), **Active** = true, and add **one** permissive
     criterion (newer instances reject a fully empty ACL): Security Attribute
     **`UserIsAuthenticated`** (any logged-in user), a specific role, or an Advanced script
     `answer = gs.isLoggedIn();`. **Submit**, then reload UI Builder.

## Bind it in UI Builder

- **Pie / donut:** *Data · Chart data* → `@data.d3_pie_chart_data.output` (your resource's
  name). Set **Data · Chart type** to **Pie** or **Donut**.
- **Sunburst:** *Data · Chart data* → `@data.d3_pie_chart_data_hierarchy.output`, and set
  **Data · Chart type** to **Sunburst**.

## Entry-point inputs

- `fromAggregate(cfg)`: `table`, `filter`, `categoryField`, `metric`
  (`count`/`sum`/`avg`/`min`/`max`), `valueField`, `useDisplayValue`, `colors`,
  `maxCategories`, `sort`, `minSlicePercent`. → flat slices.
- `fromHierarchy(cfg)`: `table`, `filter`, `groupField` (inner ring), `categoryField`
  (outer ring), `metric`, `valueField`, `useDisplayValue`, `rootName`, `colors`, `sort`.
  → `{ name, children: [...] }`.
- `fromRows(rows, cfg)`: `categoryField`, `valueField`, `metric` (combine dups; default
  `sum`), `colors`, `maxCategories`, `sort`, `minSlicePercent`. → flat slices.

## Verify

Run `sanity-test.background.js` in *Scripts - Background* (Global scope) to log the JSON
(flat + hierarchy) before wiring it into a page.

> **Note:** these are **platform records** (Script Include / data resources / ACLs), not
> part of the component bundle that `snc ui-component deploy` ships. Create them on the
> instance as above; the `server/` files are the version-controlled source.
