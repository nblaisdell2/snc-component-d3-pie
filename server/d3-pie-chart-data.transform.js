/**
 * Script for the "D3 Pie Chart Data" Transform data resource
 * (table: sys_ux_data_broker_transform, "Mutates server data" = false).
 *
 * Paste this into the data resource's Script field. `input` is an object whose
 * keys are the data resource's Properties (see d3-pie-chart-data.properties.json).
 * The returned value is the data resource output, bound in UI Builder via
 *   @data.<data_resource_name>.output
 * to the component's "Data · Chart data" property.
 *
 * Returns a FLAT slice array [ { label, value, color? }, ... ] suitable for a
 * pie, donut, or single-ring sunburst. All logic lives in the global
 * D3SliceData Script Include so it is reusable.
 */
function transform(input) {
	return new global.D3SliceData().fromAggregate(input);
}
