/**
 * Sanity test for the D3SliceData Script Include.
 * Run in System Definition → Scripts - Background (Global scope) AFTER creating
 * the D3SliceData Script Include. It logs the chart data JSON (flat slices AND a
 * hierarchy) so you can confirm the shape before wiring it into the page. Adjust
 * the cfg objects to your data.
 */
(function () {
	var api = new global.D3SliceData();

	gs.info('--- fromAggregate: FLAT slices (incidents by state) ---');
	gs.info(JSON.stringify(api.fromAggregate({
		table: 'incident',
		categoryField: 'state',
		metric: 'count',
		useDisplayValue: true,
		sort: 'value-desc'
	}), null, 2));

	gs.info('--- fromAggregate: FLAT slices with top-5 + Other (by priority) ---');
	gs.info(JSON.stringify(api.fromAggregate({
		table: 'incident',
		categoryField: 'priority',
		metric: 'count',
		useDisplayValue: true,
		sort: 'value-desc',
		maxCategories: 5,
		minSlicePercent: 3
	}), null, 2));

	gs.info('--- fromHierarchy: TREE for sunburst (category -> subcategory) ---');
	gs.info(JSON.stringify(api.fromHierarchy({
		table: 'incident',
		groupField: 'category',
		categoryField: 'subcategory',
		metric: 'count',
		useDisplayValue: true,
		rootName: 'Incidents'
	}), null, 2));

	gs.info('--- fromRows: reshape plain objects into FLAT slices ---');
	var rows = [
		{ status: 'Open', n: 12 },
		{ status: 'Open', n: 3 },
		{ status: 'Closed', n: 27 },
		{ status: 'On Hold', n: 5 }
	];
	gs.info(JSON.stringify(api.fromRows(rows, {
		categoryField: 'status', valueField: 'n', metric: 'sum', sort: 'value-desc'
	}), null, 2));
})();
