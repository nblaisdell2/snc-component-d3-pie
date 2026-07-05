/**
 * D3SliceData — Script Include (global, accessible from all application scopes)
 * ---------------------------------------------------------------------------
 * Reusable transform that turns platform data into the JSON shapes expected by
 * the x-2114311-pie-chart-uic component's "Data · Chart data" property.
 *
 * This chart's data contract is DIFFERENT from the line/column chart family
 * (which use a `series` array of { name, color, data:[{label,value}] }). A
 * pie/donut/sunburst consumes one of two shapes:
 *
 *   1) FLAT slices  (pie/donut, single-ring sunburst):
 *        [ { label, value, color? }, ... ]
 *
 *   2) HIERARCHY tree (multi-ring sunburst):
 *        { name, children: [ { name, value } | { name, children:[...] } ] }
 *
 * Entry points:
 *   - fromAggregate(cfg)  : flat slices via GlideAggregate grouped by one field.
 *   - fromHierarchy(cfg)  : a nested tree from a TWO-level grouping (groupField
 *                           then categoryField) — good for sunburst.
 *   - fromRows(rows, cfg) : reshape an array of already-fetched plain objects
 *                           into flat slices.
 *
 * Written in ES5 for broad scoped/global compatibility (no arrow funcs / let /
 * const / template literals).
 */
var D3SliceData = Class.create();
D3SliceData.prototype = {
	initialize: function () {},

	/**
	 * Aggregate a table into a FLAT slice array.
	 * cfg: {
	 *   table, filter, categoryField, metric (count|sum|avg|min|max),
	 *   valueField (required if metric!=count), useDisplayValue (default true),
	 *   colors, maxCategories?, sort?, minSlicePercent?
	 * }
	 * Returns: [ { label, value, color? }, ... ]
	 */
	fromAggregate: function (cfg) {
		cfg = cfg || {};
		var table = this._str(cfg.table);
		var categoryField = this._str(cfg.categoryField);
		if (!table || !categoryField) {
			return [];
		}
		var metric = (this._str(cfg.metric) || "count").toLowerCase();
		var valueField = this._str(cfg.valueField);
		var useDisplay =
			cfg.useDisplayValue !== false && cfg.useDisplayValue !== "false";
		if (metric !== "count" && !valueField) {
			return []; // sum/avg/min/max need a numeric field
		}

		var ga = new GlideAggregate(table);
		if (this._str(cfg.filter)) {
			ga.addEncodedQuery(cfg.filter);
		}
		ga.groupBy(categoryField);
		if (metric === "count") {
			ga.addAggregate("COUNT");
		} else {
			ga.addAggregate(metric.toUpperCase(), valueField);
		}
		ga.orderBy(categoryField);
		ga.query();

		var rows = [];
		while (ga.next()) {
			var catLabel = useDisplay
				? ga.getDisplayValue(categoryField)
				: ga.getValue(categoryField);
			var value;
			if (metric === "count") {
				value = parseInt(ga.getAggregate("COUNT"), 10);
			} else {
				value = parseFloat(ga.getAggregate(metric.toUpperCase(), valueField));
			}
			rows.push({
				label: this._blank(catLabel),
				value: isNaN(value) ? 0 : value,
			});
		}
		return this._buildSlices(rows, cfg, null);
	},

	/**
	 * Build a HIERARCHY tree from a TWO-level grouping of a table (ring 1 =
	 * groupField, ring 2 = categoryField), aggregated by a metric. Leaf nodes
	 * carry `value`; internal nodes are summed by the component.
	 * cfg: {
	 *   table, filter, groupField (ring 1), categoryField (ring 2),
	 *   metric, valueField, useDisplayValue (default true),
	 *   rootName?, colors? (applied to ring-1 groups), sort?
	 * }
	 * Returns: { name, children: [ { name, color?, children: [ { name, value } ] } ] }
	 */
	fromHierarchy: function (cfg) {
		cfg = cfg || {};
		var table = this._str(cfg.table);
		var groupField = this._str(cfg.groupField);
		var categoryField = this._str(cfg.categoryField);
		if (!table || !groupField || !categoryField) {
			return { name: this._str(cfg.rootName) || "root", children: [] };
		}
		var metric = (this._str(cfg.metric) || "count").toLowerCase();
		var valueField = this._str(cfg.valueField);
		var useDisplay =
			cfg.useDisplayValue !== false && cfg.useDisplayValue !== "false";
		if (metric !== "count" && !valueField) {
			return { name: this._str(cfg.rootName) || "root", children: [] };
		}

		var ga = new GlideAggregate(table);
		if (this._str(cfg.filter)) {
			ga.addEncodedQuery(cfg.filter);
		}
		ga.groupBy(groupField);
		ga.groupBy(categoryField);
		if (metric === "count") {
			ga.addAggregate("COUNT");
		} else {
			ga.addAggregate(metric.toUpperCase(), valueField);
		}
		ga.orderBy(groupField);
		ga.orderBy(categoryField);
		ga.query();

		var groupOrder = [];
		var groupSeen = {};
		var groupChildren = {};
		while (ga.next()) {
			var gLabel = this._blank(
				useDisplay ? ga.getDisplayValue(groupField) : ga.getValue(groupField),
			);
			var cLabel = this._blank(
				useDisplay
					? ga.getDisplayValue(categoryField)
					: ga.getValue(categoryField),
			);
			var v;
			if (metric === "count") {
				v = parseInt(ga.getAggregate("COUNT"), 10);
			} else {
				v = parseFloat(ga.getAggregate(metric.toUpperCase(), valueField));
			}
			if (isNaN(v)) {
				v = 0;
			}
			if (!groupSeen[gLabel]) {
				groupSeen[gLabel] = true;
				groupOrder.push(gLabel);
				groupChildren[gLabel] = [];
			}
			groupChildren[gLabel].push({ name: String(cLabel), value: v });
		}

		var parsedColors = this._parseColors(cfg.colors);
		var children = [];
		for (var i = 0; i < groupOrder.length; i++) {
			var name = groupOrder[i];
			var node = { name: String(name), children: groupChildren[name] };
			var col = this._colorFor(parsedColors, name, i);
			if (col) {
				node.color = col;
			}
			children.push(node);
		}
		return { name: this._str(cfg.rootName) || "All", children: children };
	},

	/**
	 * Reshape an array of plain objects into a FLAT slice array.
	 * cfg: { categoryField, valueField, metric? (combine dups; default sum),
	 *        colors?, maxCategories?, sort?, minSlicePercent? }
	 * Returns: [ { label, value, color? }, ... ]
	 */
	fromRows: function (rows, cfg) {
		cfg = cfg || {};
		rows = rows || [];
		var categoryField = this._str(cfg.categoryField);
		var valueField = this._str(cfg.valueField);

		var collected = [];
		for (var i = 0; i < rows.length; i++) {
			var r = rows[i] || {};
			var catLabel = this._readField(r, categoryField);
			var value = parseFloat(this._readField(r, valueField));
			collected.push({
				label: this._blank(catLabel),
				value: isNaN(value) ? 0 : value,
			});
		}
		return this._buildSlices(
			collected,
			cfg,
			(this._str(cfg.metric) || "sum").toLowerCase(),
		);
	},

	// ----- internals -------------------------------------------------------

	/**
	 * Build the ordered flat slice array from rows {label, value}.
	 * dupMetric: how to combine duplicate labels (null = assume unique).
	 * Applies sort, top-N (maxCategories), per-slice colors, and small-slice
	 * grouping (minSlicePercent -> "Other").
	 */
	_buildSlices: function (rows, cfg, dupMetric) {
		var order = [];
		var seen = {};
		var totals = {};
		var counts = {};

		for (var i = 0; i < rows.length; i++) {
			var row = rows[i];
			var label = row.label;
			if (!seen[label]) {
				seen[label] = true;
				order.push(label);
				totals[label] = row.value;
				counts[label] = 1;
			} else {
				var m = dupMetric || "sum";
				if (m === "min") {
					totals[label] = Math.min(totals[label], row.value);
				} else if (m === "max") {
					totals[label] = Math.max(totals[label], row.value);
				} else {
					totals[label] += row.value;
				}
				counts[label]++;
			}
		}
		if (dupMetric === "avg") {
			for (var a in totals) {
				totals[a] = totals[a] / counts[a];
			}
		}

		this._sortCategories(order, totals, cfg);

		var max = parseInt(cfg.maxCategories, 10);
		if (max && order.length > max) {
			order = this._topCategories(order, totals, max);
		}

		// small-slice grouping into "Other"
		var minPct = parseFloat(cfg.minSlicePercent);
		var grandTotal = 0;
		for (var t = 0; t < order.length; t++) {
			grandTotal += totals[order[t]];
		}
		if (grandTotal <= 0) {
			grandTotal = 1;
		}

		var parsedColors = this._parseColors(cfg.colors);
		var out = [];
		var other = 0;
		var colorIdx = 0;
		for (var k = 0; k < order.length; k++) {
			var lbl = order[k];
			var val = totals[lbl];
			if (!isNaN(minPct) && minPct > 0 && (val / grandTotal) * 100 < minPct) {
				other += val;
				continue;
			}
			var slice = { label: String(lbl), value: val };
			var color = this._colorFor(parsedColors, lbl, colorIdx);
			if (color) {
				slice.color = color;
			}
			out.push(slice);
			colorIdx++;
		}
		if (other > 0) {
			out.push({ label: "Other", value: other });
		}
		return out;
	},

	_sortCategories: function (categories, totals, cfg) {
		var sort = (this._str(cfg.sort) || "").toLowerCase();
		if (!sort || sort === "none") {
			return;
		}
		var byValue = sort.indexOf("value") > -1;
		var desc = sort.indexOf("desc") > -1;
		if (byValue) {
			categories.sort(function (a, b) {
				return totals[a] - totals[b];
			});
		} else {
			categories.sort(function (a, b) {
				return a < b ? -1 : a > b ? 1 : 0;
			});
		}
		if (desc) {
			categories.reverse();
		}
	},

	_topCategories: function (categories, totals, n) {
		var ranked = categories.slice();
		ranked.sort(function (a, b) {
			return totals[b] - totals[a];
		});
		var keep = {};
		for (var i = 0; i < n && i < ranked.length; i++) {
			keep[ranked[i]] = true;
		}
		var result = [];
		for (var j = 0; j < categories.length; j++) {
			if (keep[categories[j]]) {
				result.push(categories[j]);
			}
		}
		return result;
	},

	_parseColors: function (colors) {
		if (!colors) {
			return null;
		}
		if (typeof colors === "string") {
			var s = colors.replace(/^\s+|\s+$/g, "");
			if (!s) {
				return null;
			}
			try {
				colors = JSON.parse(s);
			} catch (e) {
				colors = s.split(",");
				for (var i = 0; i < colors.length; i++) {
					colors[i] = colors[i].replace(/^\s+|\s+$/g, "");
				}
			}
		}
		if (Object.prototype.toString.call(colors) === "[object Array]") {
			return { type: "array", value: colors };
		}
		if (typeof colors === "object") {
			return { type: "map", value: colors };
		}
		return null;
	},

	_colorFor: function (parsed, label, index) {
		if (!parsed) {
			return null;
		}
		if (parsed.type === "array") {
			if (!parsed.value.length) {
				return null;
			}
			return parsed.value[index % parsed.value.length];
		}
		if (parsed.type === "map") {
			return parsed.value[label] || null;
		}
		return null;
	},

	_readField: function (obj, field) {
		if (!field) {
			return "";
		}
		var v = obj[field];
		if (v && typeof v === "object") {
			if (typeof v.getDisplayValue === "function") {
				return v.getDisplayValue();
			}
			if (v.displayValue !== undefined) {
				return v.displayValue;
			}
			if (v.value !== undefined) {
				return v.value;
			}
		}
		return v === undefined || v === null ? "" : v;
	},

	_str: function (v) {
		return v === undefined || v === null
			? ""
			: ("" + v).replace(/^\s+|\s+$/g, "");
	},

	_blank: function (v) {
		var s = v === undefined || v === null ? "" : "" + v;
		return s === "" ? "(empty)" : s;
	},

	type: "D3SliceData",
};
