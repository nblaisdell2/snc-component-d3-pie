/**
 * D3 pie / donut / sunburst renderer.
 *
 * `drawChart` fully (re)renders the chart into `container` on every call. It owns
 * the SVG subtree imperatively while the Seismic/snabbdom view only provides the
 * stable host container. Re-rendering on each property change keeps the
 * look-and-feel fully driven by the UI Builder property panel.
 *
 * One component renders three related shapes, chosen by the `chartType` property:
 *   - pie      : full arcs from the center.
 *   - donut    : pie with an inner radius (a hole).
 *   - sunburst : a multi-ring hierarchy (d3-hierarchy partition + arc).
 * Pie and donut share the arc logic (donut is just pie with innerRadius > 0).
 *
 * We import the specific d3 functions we use as NAMED imports (rather than
 * `import * as d3`): the ServiceNow production build tree-shakes a namespace
 * object that's passed around, which would strip methods like `select`.
 *
 * No `d3-transition` (it gets tree-shaken out of the prod bundle) — the draw-in
 * animation tweens arc angles from the start angle via requestAnimationFrame.
 *
 * dispatch(actionName, payload) emits the custom actions declared in now-ui.json
 * (CHART_CLICKED / SLICE_CLICKED / SLICE_HOVERED) so page authors can hook them
 * as event handlers in UI Builder.
 */
import { select } from 'd3-selection';
import { arc as d3arc, pie as d3pie } from 'd3-shape';
import { hierarchy, partition } from 'd3-hierarchy';
import {
	schemeCategory10, schemeTableau10, schemeSet2, schemeSet3,
	schemePaired, schemeDark2, schemePastel1, schemeAccent
} from 'd3-scale-chromatic';
import { format } from 'd3-format';
import { color } from 'd3-color';
import {
	easeLinear, easeCubicOut, easeCubicInOut, easeQuadOut,
	easeExpOut, easeBackOut, easeBounceOut, easeElasticOut
} from 'd3-ease';

// Named categorical schemes selectable via the `colorScheme` property.
const COLOR_SCHEMES = {
	category10: schemeCategory10,
	tableau10: schemeTableau10,
	set2: schemeSet2,
	set3: schemeSet3,
	paired: schemePaired,
	dark2: schemeDark2,
	pastel1: schemePastel1,
	accent: schemeAccent
};

// Easing curves selectable via the `animationEasing` property.
const EASINGS = {
	linear: easeLinear,
	cubicOut: easeCubicOut,
	cubicInOut: easeCubicInOut,
	quadOut: easeQuadOut,
	expOut: easeExpOut,
	backOut: easeBackOut,
	bounceOut: easeBounceOut,
	elasticOut: easeElasticOut
};

const DEFAULT_PALETTE = ['#2E93fA', '#66DA26', '#546E7A', '#E91E63', '#FF9800', '#9C27B0', '#00B8D9', '#FFC400'];

const num = (v, fallback) => {
	const n = typeof v === 'string' ? parseFloat(v) : v;
	return Number.isFinite(n) ? n : fallback;
};

const isBlank = (v) => v === undefined || v === null || v === '';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const DEG = Math.PI / 180;

const escapeHtml = (s) => String(s)
	.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
	.replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const swatchHtml = (cssColor) => {
	const safe = String(cssColor).replace(/[^a-zA-Z0-9#(),.%\s-]/g, '');
	return `<span class="pc-tt-swatch" style="background:${safe}"></span>`;
};

/** Is `data` a flat slice array? */
const isFlat = (d) => Array.isArray(d);
/** Is `data` a hierarchy object ({ children: [...] })? */
const isHierarchy = (d) => d && typeof d === 'object' && !Array.isArray(d) && Array.isArray(d.children);

export function drawChart(container, props, dispatch) {
	// ----- normalize props (values may arrive as strings from the panel) -----
	const chartType = ['pie', 'donut', 'sunburst'].includes(props.chartType) ? props.chartType : 'pie';
	const legendInteractive = props.legendInteractive === true && chartType !== 'sunburst';

	const colorScheme = props.colorScheme || 'custom';
	const palette = Array.isArray(props.colorPalette) && props.colorPalette.length
		? props.colorPalette
		: DEFAULT_PALETTE;
	const effectivePalette = (colorScheme !== 'custom' && COLOR_SCHEMES[colorScheme]) ? COLOR_SCHEMES[colorScheme] : palette;
	const useSeriesColors = props.useSeriesColors !== false;

	const innerRadiusFrac = clamp(num(props.innerRadius, 0), 0, 0.9);
	const padAngle = Math.max(0, num(props.padAngle, 0.005));
	const cornerRadius = Math.max(0, num(props.cornerRadius, 0));
	const startAngleDeg = num(props.startAngle, 0);
	const endAngleDeg = num(props.endAngle, 360);
	const sortSlices = ['none', 'value-desc', 'value-asc', 'label'].includes(props.sortSlices) ? props.sortSlices : 'none';
	const slicePadding = Math.max(0, num(props.slicePadding, 0));
	const minSlicePercent = Math.max(0, num(props.minSlicePercent, 0));
	const sunburstDepth = Math.max(0, Math.round(num(props.sunburstDepth, 0)));

	const labelMode = ['none', 'inside', 'outside', 'leader-line', 'percent'].includes(props.labelMode) ? props.labelMode : 'percent';
	const labelFontSize = num(props.labelFontSize, 12);
	const labelColor = props.labelColor || '#374151';

	const centerLabel = props.centerLabel || '';
	const centerLabelFontSize = num(props.centerLabelFontSize, 22);
	const centerLabelColor = props.centerLabelColor || '#374151';

	const titleFontSize = num(props.titleFontSize, 18);
	const shadowBlur = Math.max(0, num(props.shadowBlur, 4));
	const animationDuration = Math.max(0, num(props.animationDuration, 800));
	const animate = props.animate !== false && animationDuration > 0;
	const animationStagger = Math.max(0, num(props.animationStagger, 0)); // ms delay per slice
	const easeFn = EASINGS[props.animationEasing] || easeCubicOut;

	const dropShadow = props.dropShadow === true;
	const hoverHighlight = props.hoverHighlight !== false;
	const hoverColor = props.hoverColor || '';
	const hoverDimOthers = props.hoverDimOthers === true;

	const showLegend = props.showLegend !== false;
	const legendPosition = ['top', 'right', 'bottom'].includes(props.legendPosition) ? props.legendPosition : 'right';
	const legendFontSize = num(props.legendFontSize, 12);

	const backgroundColor = props.backgroundColor || 'transparent';
	const fontFamily = props.fontFamily || 'inherit';
	const chartTitle = props.chartTitle || '';
	const titleColor = props.titleColor || '#374151';

	const showTooltip = props.showTooltip !== false;
	const tooltipTemplate = isBlank(props.tooltipTemplate)
		? '<strong>{label}</strong><br/>{swatch}{formattedValue} ({percent})'
		: props.tooltipTemplate;
	const tooltipFollowCursor = props.tooltipFollowCursor !== false;
	const tooltipBackground = props.tooltipBackground || 'rgba(17,24,39,0.92)';
	const tooltipTextColor = props.tooltipTextColor || '#ffffff';
	const tooltipFontSize = num(props.tooltipFontSize, 12);

	const makeFmt = (spec) => {
		if (isBlank(spec)) return (n) => `${n}`;
		try { return format(spec); } catch (e) { return (n) => `${n}`; }
	};
	const fmt = makeFmt(props.labelFormat);

	const colorFor = (i) => effectivePalette[i % effectivePalette.length];

	// ----- clear previous render -----
	const root = select(container);
	root.selectAll('*').remove();

	// ----- dimensions -----
	const rect = container.getBoundingClientRect();
	const measuredW = Math.floor(rect.width) || container.clientWidth || 0;
	const width = Math.max(220, measuredW || 600);
	const height = Math.max(120, num(props.chartHeight, 360));

	// running count of slices rendered, surfaced by CHART_CLICKED
	let lastSliceCount = 0;

	// ----- root svg + click target -----
	const svg = root
		.append('svg')
		.attr('class', 'pc-svg')
		.attr('width', width)
		.attr('height', height)
		.attr('viewBox', `0 0 ${width} ${height}`)
		.style('font-family', fontFamily)
		.style('display', 'block');

	svg.append('rect')
		.attr('class', 'pc-bg')
		.attr('width', width)
		.attr('height', height)
		.attr('fill', backgroundColor)
		.on('click', () => {
			dispatch('CHART_CLICKED', { sliceCount: lastSliceCount });
		});

	if (dropShadow) {
		const defs = svg.append('defs');
		const filter = defs.append('filter')
			.attr('id', 'pc-shadow')
			.attr('x', '-30%').attr('y', '-30%')
			.attr('width', '160%').attr('height', '160%');
		filter.append('feDropShadow')
			.attr('dx', 0).attr('dy', 1)
			.attr('stdDeviation', shadowBlur)
			.attr('flood-color', props.shadowColor || 'rgba(0,0,0,0.25)');
	}

	// ----- normalize the incoming data into the two shapes we support -----
	// We always produce `flatSlices` (top-level slices used by pie/donut AND the
	// legend) and, for sunburst, a `treeRoot` hierarchy.
	const data = props.data;
	let flatSlices = [];   // [{ label, value, color? }]
	let treeRoot = null;   // hierarchy object for sunburst (multi-ring)

	if (isFlat(data)) {
		flatSlices = data
			.filter((d) => d && !isBlank(d.label))
			.map((d) => ({ label: String(d.label), value: Math.max(0, num(d.value, 0)), color: d.color }));
		if (chartType === 'sunburst') {
			// A flat array as a sunburst renders a single ring.
			treeRoot = { name: chartTitle || 'root', children: flatSlices.map((s) => ({ name: s.label, value: s.value, color: s.color })) };
		}
	} else if (isHierarchy(data)) {
		treeRoot = data;
		// For pie/donut from a hierarchy: top-level children become slices, each
		// valued by the sum of its descendants.
		const sumNode = (node) => {
			if (Array.isArray(node.children) && node.children.length) {
				return node.children.reduce((acc, c) => acc + sumNode(c), 0);
			}
			return Math.max(0, num(node.value, 0));
		};
		flatSlices = (Array.isArray(data.children) ? data.children : [])
			.map((c) => ({ label: String(c.name !== undefined ? c.name : c.label), value: sumNode(c), color: c.color }));
	}

	// ----- title + empty state helpers -----
	const drawTitle = () => {
		svg.append('text').attr('class', 'pc-title')
			.attr('x', width / 2)
			.attr('y', titleFontSize + 2)
			.attr('text-anchor', 'middle').attr('fill', titleColor)
			.style('font-size', `${titleFontSize}px`).style('font-weight', '600').text(chartTitle);
	};
	const drawEmpty = () => {
		svg.append('text')
			.attr('x', width / 2).attr('y', height / 2)
			.attr('text-anchor', 'middle')
			.attr('fill', '#6b7280')
			.style('font-size', `${Math.max(12, labelFontSize)}px`)
			.text('No data to display');
		if (chartTitle) drawTitle();
	};

	const totalValue = flatSlices.reduce((acc, s) => acc + (Number.isFinite(s.value) ? s.value : 0), 0);
	if ((chartType !== 'sunburst' && (!flatSlices.length || totalValue <= 0)) ||
		(chartType === 'sunburst' && (!treeRoot || !Array.isArray(treeRoot.children) || !treeRoot.children.length))) {
		drawEmpty();
		return;
	}

	// ----- shared tooltip -----
	const tooltipEl = showTooltip
		? root.append('div').attr('class', 'pc-tooltip')
			.style('background', tooltipBackground).style('color', tooltipTextColor)
			.style('font-size', `${tooltipFontSize}px`).style('font-family', fontFamily)
			.style('opacity', 0).style('display', 'none')
		: null;

	const placeTooltip = (clientX, clientY) => {
		if (!tooltipEl) return;
		const cr = container.getBoundingClientRect();
		const node = tooltipEl.node();
		const tw = node.offsetWidth;
		const th = node.offsetHeight;
		let xPos = clientX - cr.left + 14;
		let yPos = clientY - cr.top + 14;
		if (yPos + th > cr.height) yPos = clientY - cr.top - th - 14;
		if (xPos + tw > cr.width) xPos = cr.width - tw - 4;
		if (xPos < 0) xPos = 4;
		if (yPos < 0) yPos = 4;
		tooltipEl.style('left', `${xPos}px`).style('top', `${yPos}px`);
	};
	const hideTooltip = () => { if (tooltipEl) tooltipEl.style('opacity', 0).style('display', 'none'); };

	const renderTooltip = (ctx) => tooltipTemplate.replace(/\{(\w+)\}/g, (m, key) => {
		if (key === 'swatch') return swatchHtml(ctx.color || '#888');
		const v = ctx[key];
		return (v === undefined || v === null) ? '' : escapeHtml(v);
	});

	// ----- layout: reserve space for title + legend, center the chart area -----
	const margin = { top: 8, right: 8, bottom: 8, left: 8 };
	if (chartTitle) margin.top += titleFontSize + 14;

	// legend metrics
	const legendRowH = legendFontSize + 10;
	const legendItemW = (name) => 16 + String(name).length * (legendFontSize * 0.62) + 18;
	const showThisLegend = showLegend && flatSlices.length > 0;
	// labels exactly as drawLegend will render them (after small-slice grouping),
	// so the reserved space and the item placement can't disagree.
	const legendLabels = showThisLegend
		? groupSmallSlices(flatSlices, chartType === 'sunburst' ? 0 : minSlicePercent).map((s) => s.label)
		: [];
	let legendW = 0;
	let legendH = 0;
	// Wrapping layout: multiple COLUMNS for a right legend, multiple ROWS for a
	// top/bottom legend. Computed once here and reused by drawLegend().
	let legendLayout = null;
	if (showThisLegend) {
		legendLayout = computeLegendLayout(legendLabels);
		if (legendPosition === 'right') {
			legendW = legendLayout.legendW;
			margin.right += legendW;
		} else {
			legendH = legendLayout.legendH;
			if (legendPosition === 'top') margin.top += legendH;
			else margin.bottom += legendH;
		}
	}

	const innerW = Math.max(20, width - margin.left - margin.right);
	const innerH = Math.max(20, height - margin.top - margin.bottom);
	const outerR = Math.max(10, Math.min(innerW, innerH) / 2 - (labelMode === 'outside' || labelMode === 'leader-line' ? 28 : 4));
	const cx = margin.left + innerW / 2;
	const cy = margin.top + innerH / 2;

	const plot = svg.append('g')
		.attr('class', 'pc-plot')
		.attr('transform', `translate(${cx},${cy})`)
		.attr('filter', dropShadow ? 'url(#pc-shadow)' : null);

	// background hit target inside the plot so clicks in the empty center/gap fire
	// CHART_CLICKED too (it sits under the arcs; arcs stopPropagation on click).
	plot.append('circle').attr('class', 'pc-plot-bg')
		.attr('r', outerR).attr('fill', 'transparent')
		.on('click', () => dispatch('CHART_CLICKED', { sliceCount: lastSliceCount }));

	const startA = startAngleDeg * DEG;
	const endA = endAngleDeg * DEG;

	// hidden set survives redraws (legend toggle) — pie/donut only
	const hidden = legendInteractive
		? (container.__pcHidden instanceof Set ? container.__pcHidden : (container.__pcHidden = new Set()))
		: new Set();

	// dispatch helpers shared by both renderers
	const fireSliceHover = (label, value, percent) => dispatch('SLICE_HOVERED', { label, value, percent });
	const fireSliceClick = (label, value, percent, depth, col) => dispatch('SLICE_CLICKED', { label, value, percent, depth, color: col });

	if (chartType === 'sunburst') {
		drawSunburst();
	} else {
		drawPieDonut();
	}

	if (showThisLegend) drawLegend();
	if (chartTitle) drawTitle();

	// =====================================================================
	// PIE / DONUT
	// =====================================================================
	function drawPieDonut() {
		// apply min-slice grouping into "Other", then legend-hide filtering
		let slices = groupSmallSlices(flatSlices, minSlicePercent);
		// assign palette colors up-front (stable per label index) so legend matches
		slices = slices.map((s, i) => ({
			label: s.label,
			value: s.value,
			color: (useSeriesColors && s.color) ? s.color : colorFor(i),
			_i: i
		}));
		const allSlices = slices;
		const visible = allSlices.filter((s) => !hidden.has(s.label));
		lastSliceCount = visible.length;

		if (!visible.length) { drawEmpty(); return; }

		// sorting
		const cmp = {
			'value-desc': (a, b) => b.value - a.value,
			'value-asc': (a, b) => a.value - b.value,
			label: (a, b) => (a.label < b.label ? -1 : (a.label > b.label ? 1 : 0))
		}[sortSlices];

		const pieGen = d3pie()
			.value((d) => d.value)
			.startAngle(startA)
			.endAngle(endA)
			.padAngle(padAngle)
			.sort(cmp || null);
		const arcs = pieGen(visible);

		const inR = innerRadiusFrac * outerR;
		const padR = slicePadding;
		const arcGen = d3arc()
			.innerRadius(inR)
			.outerRadius(outerR - padR)
			.cornerRadius(cornerRadius);
		// arc generator for a "popped"/hover-lifted slice (slightly larger)
		const arcHover = d3arc()
			.innerRadius(inR)
			.outerRadius(outerR - padR + 6)
			.cornerRadius(cornerRadius);
		const labelArc = d3arc()
			.innerRadius((inR + outerR) / 2)
			.outerRadius((inR + outerR) / 2);
		const outerLabelArc = d3arc()
			.innerRadius(outerR + 12)
			.outerRadius(outerR + 12);

		const visTotal = visible.reduce((acc, s) => acc + s.value, 0) || 1;
		const pctOf = (v) => `${Math.round((v / visTotal) * 1000) / 10}%`;

		const g = plot.append('g').attr('class', 'pc-arcs');
		const arcSel = g.selectAll('path').data(arcs).join('path')
			.attr('class', 'pc-slice')
			.attr('fill', (d) => d.data.color)
			.attr('stroke', '#ffffff')
			.attr('stroke-width', padR > 0 ? 0 : 1)
			.style('cursor', 'pointer')
			.attr('d', (d) => arcGen(d));

		// interaction
		arcSel
			.on('mouseenter', function (event, d) {
				const col = d.data.color;
				if (hoverHighlight) {
					select(this).attr('d', arcHover(d));
					if (hoverColor) select(this).attr('fill', hoverColor);
				}
				if (hoverDimOthers) arcSel.style('opacity', (q) => (q === d ? 1 : 0.35));
				if (tooltipEl) {
					tooltipEl.html(renderTooltip({
						label: d.data.label, value: d.data.value, formattedValue: fmt(d.data.value),
						percent: pctOf(d.data.value), color: col
					})).style('display', 'block').style('opacity', 1);
					placeTooltip(event.clientX, event.clientY);
				}
				fireSliceHover(d.data.label, d.data.value, pctOf(d.data.value));
			})
			.on('mousemove', function (event) { if (tooltipEl && tooltipFollowCursor) placeTooltip(event.clientX, event.clientY); })
			.on('mouseleave', function (event, d) {
				if (hoverHighlight) {
					select(this).attr('d', arcGen(d));
					if (hoverColor) select(this).attr('fill', d.data.color);
				}
				if (hoverDimOthers) arcSel.style('opacity', 1);
				hideTooltip();
			})
			.on('click', function (event, d) {
				event.stopPropagation();
				fireSliceClick(d.data.label, d.data.value, pctOf(d.data.value), 1, d.data.color);
			});

		// labels
		if (labelMode !== 'none') drawSliceLabels(g, arcs, labelArc, outerLabelArc, outerR, pctOf);

		// center label (donut)
		if (inR > 0 && !isBlank(centerLabel)) drawCenterLabel(visTotal);

		// ----- draw-in animation: tween each arc's end angle from its start -----
		if (animate && typeof requestAnimationFrame === 'function') {
			const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : new Date().getTime());
			const t0 = now();
			arcSel.each(function (d, i) { this.__a = { s: d.startAngle, e: d.endAngle, delay: animationStagger * i }; });
			const maxDelay = animationStagger * Math.max(0, arcs.length - 1);
			const tick = () => {
				const elapsed = now() - t0;
				arcSel.attr('d', function (d) {
					const a = this.__a;
					const k = easeFn(clamp((elapsed - a.delay) / animationDuration, 0, 1));
					const interp = Object.assign({}, d, { startAngle: a.s, endAngle: a.s + (a.e - a.s) * k });
					return arcGen(interp);
				});
				if (elapsed < animationDuration + maxDelay) requestAnimationFrame(tick);
				else arcSel.attr('d', (d) => arcGen(d));
			};
			requestAnimationFrame(tick);
		}
	}

	// per-slice labels for pie/donut
	function drawSliceLabels(g, arcs, labelArc, outerLabelArc, outerR, pctOf) {
		const labelText = (d) => {
			if (labelMode === 'percent') return pctOf(d.data.value);
			if (labelMode === 'inside') return fmt(d.data.value);
			return d.data.label; // outside / leader-line use the slice label
		};
		// hide labels for arcs too thin to read
		const minAngle = 0.18;
		const visible = arcs.filter((d) => (d.endAngle - d.startAngle) > minAngle || labelMode === 'outside' || labelMode === 'leader-line');

		if (labelMode === 'inside' || labelMode === 'percent') {
			g.append('g').attr('class', 'pc-labels').style('pointer-events', 'none')
				.selectAll('text').data(visible).join('text')
				.attr('transform', (d) => `translate(${labelArc.centroid(d)})`)
				.attr('text-anchor', 'middle')
				.attr('dominant-baseline', 'central')
				.attr('fill', labelColor)
				.style('font-size', `${labelFontSize}px`)
				.style('font-weight', '600')
				.text(labelText);
			return;
		}

		// outside / leader-line
		const lg = g.append('g').attr('class', 'pc-labels-outer').style('pointer-events', 'none');
		const labeled = lg.selectAll('g').data(visible).join('g');
		if (labelMode === 'leader-line') {
			labeled.append('polyline')
				.attr('fill', 'none')
				.attr('stroke', labelColor)
				.attr('stroke-width', 1)
				.attr('points', (d) => {
					const c = labelArc.centroid(d);
					const o = outerLabelArc.centroid(d);
					const mid = (d.startAngle + d.endAngle) / 2;
					const onRight = mid < Math.PI;
					const x2 = (onRight ? 1 : -1) * (outerR + 24);
					return [c, o, [x2, o[1]]].map((p) => p.join(',')).join(' ');
				});
		}
		labeled.append('text')
			.attr('transform', (d) => {
				const o = outerLabelArc.centroid(d);
				const mid = (d.startAngle + d.endAngle) / 2;
				const onRight = mid < Math.PI;
				const x2 = (onRight ? 1 : -1) * (outerR + 26);
				return `translate(${x2},${o[1]})`;
			})
			.attr('text-anchor', (d) => {
				const mid = (d.startAngle + d.endAngle) / 2;
				return mid < Math.PI ? 'start' : 'end';
			})
			.attr('dominant-baseline', 'central')
			.attr('fill', labelColor)
			.style('font-size', `${labelFontSize}px`)
			.text((d) => `${d.data.label} (${pctOf(d.data.value)})`);
	}

	function drawCenterLabel(total) {
		// {total} token in centerLabel resolves to the (formatted) sum.
		const txt = String(centerLabel).replace(/\{total\}/g, fmt(total));
		const lines = txt.split('\n');
		const grp = plot.append('g').attr('class', 'pc-center').style('pointer-events', 'none');
		const lh = centerLabelFontSize * 1.1;
		const y0 = -((lines.length - 1) * lh) / 2;
		lines.forEach((ln, i) => {
			grp.append('text')
				.attr('x', 0).attr('y', y0 + i * lh)
				.attr('text-anchor', 'middle')
				.attr('dominant-baseline', 'central')
				.attr('fill', centerLabelColor)
				.style('font-size', `${centerLabelFontSize}px`)
				.style('font-weight', '600')
				.text(ln);
		});
	}

	// =====================================================================
	// SUNBURST (multi-ring hierarchy)
	// =====================================================================
	function drawSunburst() {
		const r = hierarchy(treeRoot)
			.sum((d) => (Array.isArray(d.children) && d.children.length ? 0 : Math.max(0, num(d.value, 0))));
		// sort rings by value if requested
		if (sortSlices === 'value-desc') r.sort((a, b) => b.value - a.value);
		else if (sortSlices === 'value-asc') r.sort((a, b) => a.value - b.value);
		else if (sortSlices === 'label') r.sort((a, b) => {
			const an = a.data.name || a.data.label || '';
			const bn = b.data.name || b.data.label || '';
			return an < bn ? -1 : (an > bn ? 1 : 0);
		});

		partition().size([endA - startA, outerR * outerR])(r);

		const maxDepth = r.height; // rings below the root
		const depthCap = sunburstDepth > 0 ? Math.min(sunburstDepth, maxDepth) : maxDepth;

		// only nodes within the depth cap, excluding the root (depth 0)
		const nodes = r.descendants().filter((d) => d.depth >= 1 && d.depth <= depthCap);
		lastSliceCount = nodes.length;
		if (!nodes.length) { drawEmpty(); return; }

		// color a node by its top-level ancestor so each branch shares a hue family
		const topAncestorIndex = (d) => {
			let n = d;
			while (n.depth > 1) n = n.parent;
			return r.children ? r.children.indexOf(n) : 0;
		};
		const nodeColor = (d) => {
			if (useSeriesColors && d.data && d.data.color) return d.data.color;
			const base = colorFor(topAncestorIndex(d));
			// fade deeper rings a touch so layers read as a hierarchy
			const c = color(base);
			if (!c) return base;
			const lighten = (d.depth - 1) * 0.35;
			return c.brighter(lighten).toString();
		};

		const total = r.value || 1;
		const pctOf = (v) => `${Math.round((v / total) * 1000) / 10}%`;

		const arcGen = d3arc()
			.startAngle((d) => startA + d.x0)
			.endAngle((d) => startA + d.x1)
			.padAngle(padAngle)
			.padRadius(outerR)
			.innerRadius((d) => Math.sqrt(d.y0))
			.outerRadius((d) => Math.max(Math.sqrt(d.y0), Math.sqrt(d.y1) - 1))
			.cornerRadius(cornerRadius);

		const g = plot.append('g').attr('class', 'pc-arcs');
		const arcSel = g.selectAll('path').data(nodes).join('path')
			.attr('class', 'pc-slice')
			.attr('fill', (d) => nodeColor(d))
			.attr('stroke', '#ffffff')
			.attr('stroke-width', 1)
			.style('cursor', 'pointer')
			.attr('d', (d) => arcGen(d));

		const nameOf = (d) => (d.data && (d.data.name !== undefined ? d.data.name : d.data.label)) || '';

		arcSel
			.on('mouseenter', function (event, d) {
				if (hoverHighlight) select(this).attr('fill', () => {
					if (hoverColor) return hoverColor;
					const c = color(nodeColor(d));
					return c ? c.brighter(0.4).toString() : nodeColor(d);
				});
				if (hoverDimOthers) arcSel.style('opacity', (q) => (q === d ? 1 : 0.35));
				if (tooltipEl) {
					tooltipEl.html(renderTooltip({
						label: nameOf(d), value: d.value, formattedValue: fmt(d.value),
						percent: pctOf(d.value), color: nodeColor(d)
					})).style('display', 'block').style('opacity', 1);
					placeTooltip(event.clientX, event.clientY);
				}
				fireSliceHover(nameOf(d), d.value, pctOf(d.value));
			})
			.on('mousemove', function (event) { if (tooltipEl && tooltipFollowCursor) placeTooltip(event.clientX, event.clientY); })
			.on('mouseleave', function (event, d) {
				if (hoverHighlight) select(this).attr('fill', nodeColor(d));
				if (hoverDimOthers) arcSel.style('opacity', 1);
				hideTooltip();
			})
			.on('click', function (event, d) {
				event.stopPropagation();
				fireSliceClick(nameOf(d), d.value, pctOf(d.value), d.depth, nodeColor(d));
			});

		// labels: show on rings/arcs wide enough to read
		if (labelMode !== 'none') {
			const wide = nodes.filter((d) => (d.x1 - d.x0) > 0.12 && (Math.sqrt(d.y1) - Math.sqrt(d.y0)) > labelFontSize + 4);
			g.append('g').attr('class', 'pc-labels').style('pointer-events', 'none')
				.selectAll('text').data(wide).join('text')
				.attr('transform', (d) => {
					const ang = startA + (d.x0 + d.x1) / 2;
					const rad = (Math.sqrt(d.y0) + Math.sqrt(d.y1)) / 2;
					const deg = (ang * 180 / Math.PI) - 90;
					const flip = (ang + Math.PI / 2) % (2 * Math.PI) > Math.PI;
					return `rotate(${deg}) translate(${rad},0) rotate(${flip ? 180 : 0})`;
				})
				.attr('text-anchor', 'middle')
				.attr('dominant-baseline', 'central')
				.attr('fill', labelColor)
				.style('font-size', `${labelFontSize}px`)
				.text((d) => {
					if (labelMode === 'percent') return pctOf(d.value);
					if (labelMode === 'inside') return fmt(d.value);
					return nameOf(d);
				});
		}

		// center label works for sunburst too (the inner hole, if any)
		if (innerRadiusFrac > 0 && !isBlank(centerLabel)) drawCenterLabel(total);

		// ----- draw-in animation: tween every arc's angular sweep from start -----
		if (animate && typeof requestAnimationFrame === 'function') {
			const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : new Date().getTime());
			const t0 = now();
			arcSel.each(function (d, i) { this.__a = { x0: d.x0, x1: d.x1, delay: animationStagger * i }; });
			const maxDelay = animationStagger * Math.max(0, nodes.length - 1);
			const tick = () => {
				const elapsed = now() - t0;
				arcSel.attr('d', function (d) {
					const a = this.__a;
					const k = easeFn(clamp((elapsed - a.delay) / animationDuration, 0, 1));
					const interp = Object.assign(Object.create(Object.getPrototypeOf(d)), d, { x0: a.x0, x1: a.x0 + (a.x1 - a.x0) * k });
					return arcGen(interp);
				});
				if (elapsed < animationDuration + maxDelay) requestAnimationFrame(tick);
				else arcSel.attr('d', (d) => arcGen(d));
			};
			requestAnimationFrame(tick);
		}
	}

	// =====================================================================
	// LEGEND (driven by the top-level slices)
	// =====================================================================
	function drawLegend() {
		// rebuild legend slice list to match what drawPieDonut renders (after
		// grouping + palette assignment) so swatch colors line up.
		let legendSlices = groupSmallSlices(flatSlices, chartType === 'sunburst' ? 0 : minSlicePercent)
			.map((s, i) => ({ label: s.label, color: (useSeriesColors && s.color) ? s.color : colorFor(i) }));

		const legend = svg.append('g').attr('class', 'pc-legend');
		const items = legend.selectAll('g').data(legendSlices).join('g')
			.style('cursor', legendInteractive ? 'pointer' : 'default')
			.style('opacity', (s) => (hidden.has(s.label) ? 0.4 : 1));
		items.append('rect').attr('x', 0).attr('y', -legendFontSize + 2)
			.attr('width', legendFontSize).attr('height', legendFontSize).attr('rx', 2)
			.attr('fill', (s) => s.color);
		items.append('text').attr('x', legendFontSize + 6).attr('y', 0)
			.attr('dominant-baseline', 'alphabetic')
			.attr('fill', '#374151').style('font-size', `${legendFontSize}px`)
			.style('text-decoration', (s) => (hidden.has(s.label) ? 'line-through' : 'none'))
			.text((s) => s.label);

		if (legendInteractive) {
			items.on('click', function (event, s) {
				event.stopPropagation();
				if (hidden.has(s.label)) hidden.delete(s.label);
				else if (legendSlices.length - hidden.size > 1) hidden.add(s.label);
				else return;
				drawChart(container, Object.assign({}, props, { animate: false }), dispatch);
			});
		}

		// Place each item using the pre-computed wrapping layout (legendLayout.rel
		// holds a {dx, dy} offset per item — down-then-across for a right legend,
		// across-then-down for top/bottom).
		if (legendPosition === 'right') {
			const originX = width - legendLayout.legendW + 8;
			const originY = margin.top
				+ Math.max(0, (innerH - legendLayout.blockH) / 2)
				+ legendFontSize;
			items.attr('transform', (s, i) => {
				const p = legendLayout.rel[i];
				return `translate(${originX + p.dx},${originY + p.dy})`;
			});
		} else {
			const originX = Math.max(8, width / 2 - legendLayout.blockW / 2);
			const baseY = legendPosition === 'top'
				? (chartTitle ? titleFontSize + 14 : 0) + legendFontSize + 6
				: height - legendLayout.blockH - 5 + legendFontSize;
			items.attr('transform', (s, i) => {
				const p = legendLayout.rel[i];
				return `translate(${originX + p.dx},${baseY + p.dy})`;
			});
		}
	}

	// =====================================================================
	// helper: compute a WRAPPING legend layout so a long category list stays
	// inside the container — multiple columns when the legend is docked right
	// (wrap down, then start a new column), multiple rows when docked top/bottom
	// (wrap across, then start a new row). Returns the block size plus a per-item
	// {dx, dy} offset array; drawLegend() turns those into absolute transforms.
	// =====================================================================
	function computeLegendLayout(labels) {
		const rowH = legendRowH;
		const n = labels.length;
		if (legendPosition === 'right') {
			const availH = Math.max(rowH, height - margin.top - 8);
			let rowsPerCol = Math.max(1, Math.floor(availH / rowH));
			let cols = Math.max(1, Math.ceil(n / rowsPerCol));
			// keep the legend from swallowing more than ~60% of the width; if it
			// would, cap columns and let the extra rows spill instead.
			const maxCols = Math.max(1, Math.floor((width * 0.6) / 80));
			if (cols > maxCols) {
				cols = maxCols;
				rowsPerCol = Math.max(1, Math.ceil(n / cols));
			}
			const colWidths = [];
			for (let c = 0; c < cols; c++) {
				let w = 0;
				for (let r = 0; r < rowsPerCol; r++) {
					const idx = c * rowsPerCol + r;
					if (idx < n) w = Math.max(w, legendItemW(labels[idx]));
				}
				colWidths.push(Math.min(220, w + 8));
			}
			const colX = [];
			let acc = 0;
			colWidths.forEach((w) => { colX.push(acc); acc += w; });
			const rel = labels.map((_, i) => ({
				dx: colX[Math.floor(i / rowsPerCol)],
				dy: (i % rowsPerCol) * rowH
			}));
			return { legendW: acc + 8, legendH: 0, blockW: acc, blockH: Math.min(rowsPerCol, n) * rowH, rel };
		}
		// top / bottom: greedily wrap items into rows within the available width
		const availW = Math.max(80, width - 16);
		const rel = [];
		let x = 0;
		let row = 0;
		let maxRowW = 0;
		labels.forEach((label) => {
			const w = legendItemW(label);
			if (x > 0 && x + w > availW) { row += 1; x = 0; }
			rel.push({ dx: x, dy: row * rowH });
			x += w;
			if (x > maxRowW) maxRowW = x;
		});
		const rows = row + 1;
		return { legendW: 0, legendH: rows * rowH + 10, blockW: maxRowW, blockH: rows * rowH, rel };
	}

	// =====================================================================
	// helper: group slices below minSlicePercent into a single "Other" slice
	// =====================================================================
	function groupSmallSlices(list, minPct) {
		if (!minPct || minPct <= 0) return list.slice();
		const tot = list.reduce((acc, s) => acc + s.value, 0) || 1;
		const keep = [];
		let other = 0;
		list.forEach((s) => {
			if ((s.value / tot) * 100 < minPct) other += s.value;
			else keep.push(s);
		});
		if (other > 0) keep.push({ label: 'Other', value: other });
		return keep;
	}
}
