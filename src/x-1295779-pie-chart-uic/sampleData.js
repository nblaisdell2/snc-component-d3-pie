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

/**
 * Default flat fallback — used for pie/donut (and sunburst when bound flat).
 * Deliberately long (24 categories) so the legend can be exercised with many
 * entries out of the box. Colors are supplied so slices stay stable; drop the
 * `color` field to let chart.js auto-assign from its palette instead.
 */
export const SAMPLE_SLICES = [
	{ label: 'Hardware', value: 42, color: '#2E93fA' },
	{ label: 'Software', value: 27, color: '#66DA26' },
	{ label: 'Network', value: 12, color: '#FF9800' },
	{ label: 'Access', value: 58, color: '#546E7A' },
	{ label: 'Email', value: 73, color: '#E91E63' },
	{ label: 'Database', value: 9, color: '#9C27B0' },
	{ label: 'Telephony', value: 34, color: '#00BCD4' },
	{ label: 'Printing', value: 21, color: '#FF5722' },
	{ label: 'Security', value: 47, color: '#795548' },
	{ label: 'Facilities', value: 16, color: '#607D8B' },
	{ label: 'Procurement', value: 29, color: '#3F51B5' },
	{ label: 'Onboarding', value: 38, color: '#4CAF50' },
	{ label: 'Offboarding', value: 11, color: '#FFC107' },
	{ label: 'VPN', value: 25, color: '#8BC34A' },
	{ label: 'Wi-Fi', value: 33, color: '#CDDC39' },
	{ label: 'Storage', value: 18, color: '#009688' },
	{ label: 'Backup', value: 14, color: '#F44336' },
	{ label: 'Monitoring', value: 22, color: '#673AB7' },
	{ label: 'Licensing', value: 8, color: '#2196F3' },
	{ label: 'Mobile', value: 31, color: '#E67E22' },
	{ label: 'Cloud', value: 44, color: '#1ABC9C' },
	{ label: 'Identity', value: 19, color: '#9B59B6' },
	{ label: 'Compliance', value: 13, color: '#34495E' },
	{ label: 'Other', value: 6, color: '#95A5A6' }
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
