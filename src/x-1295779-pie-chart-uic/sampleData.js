/**
 * Built-in sample data so the component renders something meaningful the moment
 * it is dropped onto a page, before the author binds the `data` property to a
 * real data resource.
 *
 * This chart accepts TWO shapes for `data`, auto-detected by chart.js:
 *
 *   1) FLAT slice array (pie / donut, or a single-ring sunburst):
 *        Array<{ label: string, value: number, color?: string }>
 *
 *   2) HIERARCHY tree (multi-ring sunburst; top-level children become the slices
 *      for pie/donut):
 *        { name: string, children: Array<HierNode> }
 *      where a leaf is { name, value } and an internal node is { name, children }.
 *
 * SAMPLE_SLICES is the default fallback (flat). SAMPLE_HIERARCHY is used when the
 * chartType is "sunburst" and no data has been bound, so the sunburst still looks
 * good out of the box.
 */

/** Default flat fallback — used for pie/donut (and sunburst when bound flat). */
export const SAMPLE_SLICES = [
	{ label: 'Open', value: 42, color: '#2E93fA' },
	{ label: 'In Progress', value: 27, color: '#66DA26' },
	{ label: 'On Hold', value: 12, color: '#FF9800' },
	{ label: 'Resolved', value: 58, color: '#546E7A' },
	{ label: 'Closed', value: 73, color: '#E91E63' },
	{ label: 'Cancelled', value: 9, color: '#9C27B0' }
];

/** Multi-ring fallback — used for sunburst when no data is bound. */
export const SAMPLE_HIERARCHY = {
	name: 'All Tickets',
	children: [
		{
			name: 'Hardware',
			children: [
				{ name: 'Laptop', value: 24 },
				{ name: 'Desktop', value: 13 },
				{ name: 'Printer', value: 8 },
				{ name: 'Mobile', value: 17 }
			]
		},
		{
			name: 'Software',
			children: [
				{ name: 'OS', value: 21 },
				{ name: 'Email', value: 15 },
				{ name: 'Licensing', value: 9 },
				{ name: 'Browser', value: 6 }
			]
		},
		{
			name: 'Network',
			children: [
				{ name: 'VPN', value: 19 },
				{ name: 'Wi-Fi', value: 22 },
				{ name: 'DNS', value: 5 }
			]
		},
		{
			name: 'Access',
			children: [
				{ name: 'Password', value: 31 },
				{ name: 'MFA', value: 11 },
				{ name: 'Provisioning', value: 7 }
			]
		}
	]
};
