/**
 * Script for the "D3 Pie Chart Data (Hierarchy)" Transform data resource
 * (table: sys_ux_data_broker_transform, "Mutates server data" = false).
 *
 * Turns a TWO-level grouping of a table into the HIERARCHY shape the component
 * uses for a multi-ring SUNBURST:
 *   { name, children: [ { name, color?, children: [ { name, value } ] } ] }
 *
 * `input` keys are the data resource's Properties (see
 * d3-pie-chart-data-tree.properties.json). Bind the output in UI Builder via
 *   @data.<data_resource_name>.output
 * to the component's "Data · Chart data" property, and set the component's
 * "Data · Chart type" to Sunburst.
 *
 * Logic lives in the global D3SliceData Script Include (fromHierarchy).
 */
function transform(input) {
	return new global.D3SliceData().fromHierarchy(input);
}
