import { createCustomElement, actionTypes } from "@servicenow/ui-core";
import snabbdom from "@servicenow/ui-renderer-snabbdom";
import styles from "./styles.scss";
import { drawChart } from "./chart";
import { SAMPLE_SLICES, SAMPLE_HIERARCHY } from "./sampleData";

const {
	COMPONENT_RENDERED,
	COMPONENT_DOM_READY,
	COMPONENT_PROPERTY_CHANGED,
	COMPONENT_DISCONNECTED,
} = actionTypes;

/**
 * The view only renders a single stable container. D3 owns everything inside it
 * and is driven imperatively from the lifecycle action handlers below — mixing
 * snabbdom's virtual DOM with D3's direct DOM mutation on the same nodes is what
 * you want to avoid, so we keep them on separate elements.
 */
const view = () => <div className="pc-root" />;

/** Resolve the D3 mount node inside the (open) shadow root. */
const getContainer = (host) =>
	host && host.shadowRoot
		? host.shadowRoot.querySelector(".pc-root") ||
			host.shadowRoot.querySelector("div")
		: null;

/** Coerce a UI Builder value into a CSS length ("50%", "12px"; bare numbers -> px). */
const cssLen = (v, fallback) => {
	if (v === undefined || v === null || v === "") return fallback;
	return /^\d+(\.\d+)?$/.test(String(v)) ? `${v}px` : String(v);
};

/** A non-empty flat slice array? */
const hasFlat = (d) => Array.isArray(d) && d.length > 0;
/** A non-empty hierarchy object? */
const hasTree = (d) =>
	d &&
	typeof d === "object" &&
	!Array.isArray(d) &&
	Array.isArray(d.children) &&
	d.children.length > 0;

/** Render with the sample-data fallback applied when `data` is empty. */
const render = ({ host, properties, dispatch }) => {
	const container = getContainer(host);
	if (!container) return;
	// Configurable outer footprint so the widget need not span the full page width.
	host.style.display = "block";
	host.style.boxSizing = "border-box";
	host.style.width = cssLen(properties.componentWidth, "100%");
	host.style.maxWidth = "100%";
	host.style.padding = cssLen(properties.componentPadding, "0");
	// optional widget border (Header & border section)
	const borderW = parseFloat(properties.borderWidth) || 0;
	host.style.border =
		properties.borderColor && borderW > 0
			? `${borderW}px solid ${properties.borderColor}`
			: "none";
	host.style.borderRadius = cssLen(properties.borderRadius, "0");

	// Pick the sample fallback that matches the chart type when no data is bound:
	// a sunburst looks best with the multi-ring hierarchy; pie/donut use the flat
	// slices. A bound `data` (flat OR tree) always wins.
	let data = properties.data;
	if (!hasFlat(data) && !hasTree(data)) {
		data =
			properties.chartType === "sunburst" ? SAMPLE_HIERARCHY : SAMPLE_SLICES;
	}
	const effectiveProps = { ...properties, data };
	// stash latest inputs so the ResizeObserver can redraw on container resize
	host._pcLast = { container, props: effectiveProps, dispatch };
	try {
		drawChart(container, effectiveProps, dispatch);
		// Record the width we just drew at so the ResizeObserver can distinguish a real
		// resize from its own initial/no-op callback — that callback would otherwise
		// repaint with animation off and snap the draw-in straight to its end state.
		host._pcWidth =
			container.getBoundingClientRect().width || container.clientWidth || 0;
	} catch (e) {
		// Safety net: surface a render failure instead of failing silently.
		container.textContent = `Chart error: ${e && e.message ? e.message : String(e)}`;
		// eslint-disable-next-line no-console
		if (typeof console !== "undefined")
			console.error("[pie-chart] render failed", e);
	}
};

createCustomElement("x-2114311-pie-chart-uic", {
	renderer: { type: snabbdom },
	view,
	styles,
	properties: {
		// Keep in sync with now-ui.json. JSON-typed defaults (data, palette) live HERE.
		data: { default: SAMPLE_SLICES },
		chartType: { default: "pie" },
		// Header & border
		chartTitle: { default: "Tickets by Status" },
		titleFontSize: { default: 18 },
		titleColor: { default: "#374151" },
		componentWidth: { default: "50%" },
		componentPadding: { default: "12px" },
		backgroundColor: { default: "transparent" },
		borderColor: { default: "" },
		borderWidth: { default: 0 },
		borderRadius: { default: 0 },
		// Display
		chartHeight: { default: 360 },
		animate: { default: true },
		animationDuration: { default: 800 },
		animationEasing: { default: "cubicOut" },
		animationStagger: { default: 0 },
		fontFamily: { default: "" },
		dropShadow: { default: false },
		shadowColor: { default: "rgba(0,0,0,0.25)" },
		shadowBlur: { default: 4 },
		hoverHighlight: { default: true },
		hoverColor: { default: "" },
		hoverDimOthers: { default: false },
		// Slices
		innerRadius: { default: 0 },
		padAngle: { default: 0.005 },
		cornerRadius: { default: 0 },
		startAngle: { default: 0 },
		endAngle: { default: 360 },
		sortSlices: { default: "none" },
		slicePadding: { default: 0 },
		minSlicePercent: { default: 0 },
		sunburstDepth: { default: 0 },
		// Colors
		useSeriesColors: { default: true },
		colorScheme: { default: "custom" },
		colorPalette: {
			default: [
				"#2E93fA",
				"#66DA26",
				"#546E7A",
				"#E91E63",
				"#FF9800",
				"#9C27B0",
				"#00B8D9",
				"#FFC400",
			],
		},
		// Labels
		labelMode: { default: "percent" },
		labelFormat: { default: "" },
		labelFontSize: { default: 12 },
		labelColor: { default: "#374151" },
		// Center label (donut)
		centerLabel: { default: "" },
		centerLabelFontSize: { default: 22 },
		centerLabelColor: { default: "#374151" },
		// Legend
		showLegend: { default: true },
		legendPosition: { default: "right" },
		legendFontSize: { default: 12 },
		legendInteractive: { default: false },
		// Tooltip
		showTooltip: { default: true },
		tooltipTemplate: {
			default:
				"<strong>{label}</strong><br/>{swatch}{formattedValue} ({percent})",
		},
		tooltipFollowCursor: { default: true },
		tooltipBackground: { default: "rgba(17,24,39,0.92)" },
		tooltipTextColor: { default: "#ffffff" },
		tooltipFontSize: { default: 12 },
	},
	actionHandlers: {
		// Fires after each (re)render — covers initial paint.
		[COMPONENT_RENDERED]: render,
		// The view is static (doesn't read props), so a property change won't always
		// re-render it. Redraw explicitly when any UI Builder property changes.
		[COMPONENT_PROPERTY_CHANGED]: render,
		// First reliable DOM: wire a ResizeObserver so the chart is responsive to
		// its UI Builder slot without re-animating on every property tweak.
		[COMPONENT_DOM_READY]: (coeffects) => {
			const { host } = coeffects;
			render(coeffects);
			if (typeof ResizeObserver !== "undefined" && !host._pcResizeObserver) {
				const ro = new ResizeObserver(() => {
					const last = host._pcLast;
					if (!last || !last.container) return;
					const w =
						last.container.getBoundingClientRect().width ||
						last.container.clientWidth ||
						0;
					const prevW = host._pcWidth || 0;
					// Only redraw on a genuine width change. observe() fires an initial
					// no-op callback; ignoring it (and height-only changes) keeps the
					// initial draw-in animation from being snapped to its end state.
					if (Math.abs(w - prevW) < 1) return;
					const wasUnsized = prevW < 1; // first real width after a 0-width initial measure
					host._pcWidth = w;
					drawChart(
						last.container,
						{ ...last.props, animate: wasUnsized ? last.props.animate : false },
						last.dispatch,
					);
				});
				const target = getContainer(host);
				if (target) {
					ro.observe(target);
					host._pcResizeObserver = ro;
				}
			}
		},
		[COMPONENT_DISCONNECTED]: ({ host }) => {
			if (host._pcResizeObserver) {
				host._pcResizeObserver.disconnect();
				host._pcResizeObserver = null;
			}
		},
	},
});
