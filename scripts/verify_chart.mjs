#!/usr/bin/env node
/**
 * Headless verification for the D3 Pie/Donut/Sunburst chart renderer.
 *
 * Bundles chart.js (which imports only d3 submodules) with real d3 via esbuild,
 * then runs drawChart(container, props, dispatch) in jsdom across a property
 * matrix, asserting an <svg> is produced with no exceptions. Catches the bulk of
 * renderer bugs without an authenticated ServiceNow instance.
 *
 * Usage:
 *   node verify_chart.mjs --chart <path-to-chart.js> [--export <fnName>]
 *
 * Deps (d3@7, jsdom, esbuild) are auto-installed into a temp dir on first run.
 * d3@7 is the meta-package, so d3-shape / d3-hierarchy / d3-scale-chromatic etc.
 * all resolve through it.
 */
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const get = (flag) => { const i = args.indexOf(flag); return i > -1 ? args[i + 1] : undefined; };
const chartPath = get('--chart');
const exportName = get('--export') || 'drawChart';
if (!chartPath) { console.error('Usage: node verify_chart.mjs --chart <path-to-chart.js>'); process.exit(2); }

// Unique DEPS dir so parallel runs for sibling chart projects don't collide.
const DEPS = join(tmpdir(), 'snc-d3-verify-pie');
if (!existsSync(join(DEPS, 'node_modules', 'esbuild'))) {
  console.log('Installing verify deps (d3@7, jsdom, esbuild) into ' + DEPS + ' ...');
  mkdirSync(DEPS, { recursive: true });
  execSync('npm init -y', { cwd: DEPS, stdio: 'ignore' });
  execSync('npm install d3@7 jsdom esbuild', { cwd: DEPS, stdio: 'inherit' });
}
const req = createRequire(pathToFileURL(join(DEPS, 'package.json')));
const esbuild = req('esbuild');
const { JSDOM } = req('jsdom');

const outfile = join(DEPS, 'chart.cjs');
esbuild.buildSync({
  entryPoints: [chartPath], bundle: true, format: 'cjs', platform: 'node',
  outfile, nodePaths: [join(DEPS, 'node_modules')], logLevel: 'warning'
});

const dom = new JSDOM('<!DOCTYPE html><body><div id="c"></div></body>', { pretendToBeVisual: true });
global.window = dom.window;
global.document = dom.window.document;
try { if (!global.navigator) global.navigator = dom.window.navigator; } catch (_) { /* read-only: fine */ }
global.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
global.cancelAnimationFrame = (id) => clearTimeout(id);
global.performance = global.performance || { now: () => Date.now() };
global.ResizeObserver = class { observe() {} disconnect() {} };
const container = document.getElementById('c');
container.getBoundingClientRect = () => ({ width: 640, height: 360, left: 0, top: 0, right: 640, bottom: 360 });
Object.defineProperty(container, 'clientWidth', { value: 640, configurable: true });

const bundle = req(outfile);
const drawChart = bundle[exportName];
if (typeof drawChart !== 'function') { console.error('Export "' + exportName + '" not found in bundle.'); process.exit(2); }

// ---- data fixtures for THIS chart's `data` prop (flat + hierarchy) ----
const FLAT = [
  { label: 'Open', value: 42, color: '#2E93fA' },
  { label: 'In Progress', value: 27, color: '#66DA26' },
  { label: 'On Hold', value: 12, color: '#FF9800' },
  { label: 'Resolved', value: 58, color: '#546E7A' },
  { label: 'Closed', value: 73, color: '#E91E63' },
  { label: 'Cancelled', value: 9, color: '#9C27B0' }
];
const FLAT_NOCOLOR = FLAT.map((s) => ({ label: s.label, value: s.value }));
const SINGLE = [{ label: 'Only', value: 5 }];
const ALL_ZERO = [{ label: 'a', value: 0 }, { label: 'b', value: 0 }];
const MANY = Array.from({ length: 24 }, (_, i) => ({ label: 'Cat ' + (i + 1), value: (i % 5) + 1 + (i < 3 ? 40 : 0) }));
const HIER = {
  name: 'All',
  children: [
    { name: 'Hardware', children: [
      { name: 'Laptop', value: 24 }, { name: 'Desktop', value: 13 }, { name: 'Printer', value: 8 } ] },
    { name: 'Software', children: [
      { name: 'OS', value: 21 }, { name: 'Email', value: 15 }, { name: 'Browser', value: 6 } ] },
    { name: 'Network', children: [
      { name: 'VPN', value: 19 }, { name: 'Wi-Fi', value: 22 } ] }
  ]
};
const HIER_DEEP = {
  name: 'Root',
  children: [
    { name: 'A', children: [
      { name: 'A1', children: [{ name: 'A1a', value: 5 }, { name: 'A1b', value: 7 }] },
      { name: 'A2', value: 10 } ] },
    { name: 'B', value: 8 }
  ]
};
const HIER_EMPTY = { name: 'root', children: [] };

// ---- scenario matrix ----
const base = { data: FLAT, chartHeight: 360, chartTitle: 'Test' };
const SCENARIOS = [
  // basics
  ['defaults (pie)', {}],
  ['no title', { chartTitle: '' }],
  ['animate off', { animate: false }],
  ['animate on', { animate: true, animationDuration: 400 }],
  ['background color', { backgroundColor: '#fafafa' }],
  ['drop shadow', { dropShadow: true }],
  ['font family', { fontFamily: 'Arial, sans-serif' }],
  // chart types
  ['pie', { chartType: 'pie' }],
  ['donut (innerRadius 0.5)', { chartType: 'donut', innerRadius: 0.5 }],
  ['donut + center {total}', { chartType: 'donut', innerRadius: 0.55, centerLabel: 'Total\n{total}' }],
  ['sunburst (hierarchy)', { chartType: 'sunburst', data: HIER }],
  ['sunburst deep hierarchy', { chartType: 'sunburst', data: HIER_DEEP }],
  ['sunburst from flat (single ring)', { chartType: 'sunburst', data: FLAT }],
  ['sunburst depth cap = 1', { chartType: 'sunburst', data: HIER_DEEP, sunburstDepth: 1 }],
  ['pie from hierarchy (top children)', { chartType: 'pie', data: HIER }],
  // edge data
  ['empty flat data', { data: [] }],
  ['empty hierarchy', { chartType: 'sunburst', data: HIER_EMPTY }],
  ['single slice', { data: SINGLE }],
  ['all zero values', { data: ALL_ZERO }],
  ['no per-slice colors', { data: FLAT_NOCOLOR }],
  ['many slices', { data: MANY }],
  ['many slices + minSlicePercent group', { data: MANY, minSlicePercent: 5 }],
  // slices
  ['padAngle', { padAngle: 0.03 }],
  ['cornerRadius', { cornerRadius: 6 }],
  ['slicePadding', { slicePadding: 3 }],
  ['startAngle/endAngle half-donut', { chartType: 'donut', innerRadius: 0.5, startAngle: -90, endAngle: 90 }],
  ['half pie (0..180)', { startAngle: 0, endAngle: 180 }],
  // sort variants
  ['sort value-desc', { sortSlices: 'value-desc' }],
  ['sort value-asc', { sortSlices: 'value-asc' }],
  ['sort label', { sortSlices: 'label' }],
  ['sort none', { sortSlices: 'none' }],
  ['sunburst sort value-desc', { chartType: 'sunburst', data: HIER, sortSlices: 'value-desc' }],
  // label modes
  ['label none', { labelMode: 'none' }],
  ['label inside', { labelMode: 'inside' }],
  ['label outside', { labelMode: 'outside' }],
  ['label leader-line', { labelMode: 'leader-line' }],
  ['label percent', { labelMode: 'percent' }],
  ['label format $,.0f', { labelMode: 'inside', labelFormat: '$,.0f' }],
  ['sunburst labels', { chartType: 'sunburst', data: HIER, labelMode: 'inside' }],
  // colors
  ['color scheme tableau10', { colorScheme: 'tableau10', useSeriesColors: false }],
  ['color scheme set3', { colorScheme: 'set3', useSeriesColors: false }],
  ['custom palette', { useSeriesColors: false, colorPalette: ['#111', '#222', '#333'] }],
  // legend
  ['legend top', { showLegend: true, legendPosition: 'top' }],
  ['legend right', { showLegend: true, legendPosition: 'right' }],
  ['legend bottom', { showLegend: true, legendPosition: 'bottom' }],
  ['legend off', { showLegend: false }],
  ['legend interactive', { legendInteractive: true }],
  // tooltip / hover
  ['tooltip off', { showTooltip: false }],
  ['tooltip custom template', { tooltipTemplate: '{label}: {value}' }],
  ['hover dim others', { hoverDimOthers: true }],
  ['hover highlight off', { hoverHighlight: false }]
];

let pass = 0;
let fail = 0;
for (const [name, override] of SCENARIOS) {
  container.innerHTML = '';
  try {
    drawChart(container, Object.assign({}, base, override), () => {});
    const svg = container.querySelector('svg');
    if (!svg) throw new Error('no <svg> produced');
    pass += 1;
    console.log('  ok    ' + name);
  } catch (e) {
    fail += 1;
    console.log('  FAIL  ' + name + ': ' + (e && e.message ? e.message : e));
  }
}
console.log('');
console.log('RESULT: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
