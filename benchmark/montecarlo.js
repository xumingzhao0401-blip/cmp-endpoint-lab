// montecarlo.js — NU × box-width detection-rate heatmap (fixed logic
// window) + sliding-slope-window comparison. The paper's main-figure
// candidate. Run: node benchmark/montecarlo.js  (no dependencies, ~1 min)
//
// Setup (identical to the 2026-12-13 preliminary sweep, so the two anchor
// results must reproduce): unified four-stage kernel, midpoint RR held at
// 400 nm/min, NU = (RRc − RRe)/400, Sel = 50, noise sigma = 0.006,
// judged curve = per-revolution Average (maN = 5 trailing). Fixed window:
// DEFAULT_BOX (t0 = 55 s, top 0.78, height 0.44 → bottom 0.34,
// left-in/bottom-out), only the width varies. Sliding slope window:
// sim/slope-window.js defaults (Δt = 1.5 s, h/2 = 5% of amplitude,
// validate 3, dt wait 15 s, stabilise 30 s) at amplitude 0.30 (primary,
// step-scaled), 0.60 and 1.00 (sensitivities — see slope-window.js header
// for the amplitude ambiguity).
//
// Grid: NU 0.00–0.80 (step 0.05, refined to 0.01 across the fixed-window
// cliff 0.20–0.35) × width 20–60 s (step 5 s, refined near the rescue
// threshold) × 20 seeds. The same seed set is used in every cell (paired
// comparison); each (NU, seed) trace is simulated once and judged by all
// widths and all slope variants.
//
// Outputs (benchmark/): montecarlo-data.json, montecarlo-heatmap.csv,
// montecarlo-comparison.csv, montecarlo-figures.html (self-contained SVG).
// Detection = fixed window left-in/bottom-out / slope Down validated.
// Timing error = endpoint time − truth t_edge (slowest-radius clearance),
// median over detected seeds.
'use strict';
const fs = require('fs');
const path = require('path');
const { simulate } = require('../sim/signal');
const { aggregateTraces, judgeWindow, DEFAULT_BOX } = require('../sim/window');
const { judgeSlopeWindow } = require('../sim/slope-window');

const OUT = __dirname;
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);
const NUS = [...new Set([
  ...Array.from({ length: 17 }, (_, i) => +(i * 0.05).toFixed(2)),
  0.21, 0.22, 0.23, 0.24, 0.26, 0.27, 0.28, 0.29, 0.31, 0.32, 0.33, 0.34,
])].sort((a, b) => a - b);
const WIDTHS = [20, 25, 30, 32, 34, 35, 36, 37, 38, 40, 45, 50, 55, 60];
const SLOPE_AMPS = [0.30, 0.60, 1.00]; // primary first
const CONFIG = {
  midpointRR_nm_min: 400, Sel: 50, noiseSigma: 0.006, seeds: SEEDS,
  judgedCurve: 'Average (per-rev mean, maN=5 trailing)',
  fixedBox: { ...DEFAULT_BOX, width: 'swept' },
  slope: { width_s: 1.5, halfHeightFrac: 0.05, validateN: 3, dtWait_s: 15, stabilize_s: 30, amplitudes: SLOPE_AMPS },
};

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}
function stats(errors) { // errors of detected seeds only
  const s = [...errors].sort((a, b) => a - b);
  return {
    n: s.length,
    median: quantile(s, 0.5), q1: quantile(s, 0.25), q3: quantile(s, 0.75),
  };
}
const r3 = x => x === null ? null : +x.toFixed(3);

// ---- sweep -------------------------------------------------------------
const heat = {};   // heat[nu][width] = {rate, err:{...}}
const slope = {};  // slope[nu][amp]  = {rate, errEndpoint, errSlopeEnd, medianValidated}
const truth = {};  // truth[nu] = t_edge
const t0 = Date.now();
for (const nu of NUS) {
  const cellErr = Object.fromEntries(WIDTHS.map(w => [w, []]));
  const cellHit = Object.fromEntries(WIDTHS.map(w => [w, 0]));
  const sl = Object.fromEntries(SLOPE_AMPS.map(a => [a, { hit: 0, errEp: [], errSe: [], validated: [] }]));
  for (const seed of SEEDS) {
    const s = simulate({
      rrCenter: 400 * (1 + nu / 2), rrEdge: 400 * (1 - nu / 2),
      Sel: CONFIG.Sel, noiseSigma: CONFIG.noiseSigma, seed,
    });
    truth[nu] = s.truth.t_edge;
    const avg = aggregateTraces(s.rows, { revPeriod: s.revPeriod, duration: s.params.duration }).avg;
    for (const w of WIDTHS) {
      const r = judgeWindow(avg, { ...DEFAULT_BOX, width: w }, s.params.duration);
      if (r.ok) { cellHit[w]++; cellErr[w].push(r.exit.t - s.truth.t_edge); }
    }
    for (const a of SLOPE_AMPS) {
      const r = judgeSlopeWindow(avg, { amplitude: a }, s.params.duration);
      if (r.ok) {
        sl[a].hit++;
        sl[a].errEp.push(r.endpoint - s.truth.t_edge);
        if (r.slopeEndAt !== null) sl[a].errSe.push(r.slopeEndAt - s.truth.t_edge);
        sl[a].validated.push(r.downValidatedAt);
      }
    }
  }
  heat[nu] = Object.fromEntries(WIDTHS.map(w => [w, {
    rate: cellHit[w] / SEEDS.length, err: stats(cellErr[w]),
  }]));
  slope[nu] = Object.fromEntries(SLOPE_AMPS.map(a => [a, {
    rate: sl[a].hit / SEEDS.length,
    errEndpoint: stats(sl[a].errEp), errSlopeEnd: stats(sl[a].errSe),
    medianValidated: quantile([...sl[a].validated].sort((x, y) => x - y), 0.5),
  }]));
  console.log(`NU=${nu.toFixed(2)} t_edge=${truth[nu].toFixed(1)} ` +
    `fixed30=${(heat[nu][30].rate * 100).toFixed(0)}% slope=${(slope[nu][0.3].rate * 100).toFixed(0)}%`);
}
console.log(`sweep done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

// ---- comparison lines ---------------------------------------------------
// Best width per NU: highest detection rate; tie → smallest |median
// error|; then smallest width.
const comparison = NUS.map(nu => {
  let best = null;
  for (const w of WIDTHS) {
    const c = heat[nu][w];
    const key = [c.rate, -(c.err.median === null ? 1e9 : Math.abs(c.err.median)), -w];
    if (!best || key[0] > best.key[0] ||
        (key[0] === best.key[0] && (key[1] > best.key[1] ||
        (key[1] === best.key[1] && key[2] > best.key[2])))) best = { w, key, c };
  }
  return {
    nu, tEdge: r3(truth[nu]),
    fixed30: { rate: heat[nu][30].rate, errMedian: r3(heat[nu][30].err.median) },
    fixedBest: { width: best.w, rate: best.c.rate, errMedian: r3(best.c.err.median) },
    slope: {
      rate: slope[nu][0.3].rate,
      errEndpointMedian: r3(slope[nu][0.3].errEndpoint.median),
      errSlopeEndMedian: r3(slope[nu][0.3].errSlopeEnd.median),
      medianValidated: r3(slope[nu][0.3].medianValidated),
    },
    slopeAmp06Rate: slope[nu][0.6].rate,
    slopeAmp10Rate: slope[nu][1.0].rate,
  };
});

// ---- anchor checks vs preliminary sweep --------------------------------
const anchors = [
  { name: 'width 30 s, NU=0.26 detection (prelim 10/10)', got: heat[0.26][30].rate, expect: 1 },
  { name: 'width 30 s, NU=0.28 detection (prelim 0/10, borderline)', got: heat[0.28][30].rate, expect: 0 },
  { name: 'NU=0.50, width 36 s detection (prelim 0/10)', got: heat[0.5][36].rate, expect: 0 },
  { name: 'NU=0.50, width 37 s detection (prelim 10/10)', got: heat[0.5][37].rate, expect: 1 },
];
for (const a of anchors) {
  a.ok = a.got === a.expect;
  console.log(`ANCHOR ${a.ok ? 'OK      ' : 'MISMATCH'} ${a.name}: got ${(a.got * 100).toFixed(0)}%`);
}

// ---- write data ---------------------------------------------------------
const data = {
  config: CONFIG, nus: NUS, widths: WIDTHS,
  truthTEdge: Object.fromEntries(NUS.map(nu => [nu, r3(truth[nu])])),
  heatmap: Object.fromEntries(NUS.map(nu => [nu, Object.fromEntries(WIDTHS.map(w => [w, {
    rate: heat[nu][w].rate,
    errMedian: r3(heat[nu][w].err.median),
    errQ1: r3(heat[nu][w].err.q1), errQ3: r3(heat[nu][w].err.q3),
  }]))])),
  slope: Object.fromEntries(NUS.map(nu => [nu, Object.fromEntries(SLOPE_AMPS.map(a => [a, {
    rate: slope[nu][a].rate,
    errEndpointMedian: r3(slope[nu][a].errEndpoint.median),
    errSlopeEndMedian: r3(slope[nu][a].errSlopeEnd.median),
    medianValidated: r3(slope[nu][a].medianValidated),
  }]))])),
  comparison, anchors,
};
fs.writeFileSync(path.join(OUT, 'montecarlo-data.json'), JSON.stringify(data, null, 1));

let csv = 'nu,width_s,detection_rate,err_median_s,err_q1_s,err_q3_s\n';
for (const nu of NUS) for (const w of WIDTHS) {
  const c = data.heatmap[nu][w];
  csv += `${nu},${w},${c.rate},${c.errMedian ?? ''},${c.errQ1 ?? ''},${c.errQ3 ?? ''}\n`;
}
fs.writeFileSync(path.join(OUT, 'montecarlo-heatmap.csv'), csv);

csv = 'nu,t_edge_s,fixed30_rate,fixed30_err_median_s,fixed_best_width_s,fixed_best_rate,' +
  'fixed_best_err_median_s,slope_rate,slope_err_endpoint_median_s,slope_err_slopeend_median_s,' +
  'slope_median_validated_s,slope_amp06_rate,slope_amp10_rate\n';
for (const c of comparison) {
  csv += [c.nu, c.tEdge, c.fixed30.rate, c.fixed30.errMedian ?? '', c.fixedBest.width,
    c.fixedBest.rate, c.fixedBest.errMedian ?? '', c.slope.rate,
    c.slope.errEndpointMedian ?? '', c.slope.errSlopeEndMedian ?? '',
    c.slope.medianValidated ?? '', c.slopeAmp06Rate, c.slopeAmp10Rate].join(',') + '\n';
}
fs.writeFileSync(path.join(OUT, 'montecarlo-comparison.csv'), csv);

// ---- figures (self-contained SVG in HTML) -------------------------------
function heatColor(rate) { // red → amber → green
  const stops = [[215, 48, 39], [254, 204, 92], [26, 152, 80]];
  const x = rate * 2, i = Math.min(1, Math.floor(x)), f = x - i;
  const c = stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * f));
  return `rgb(${c.join(',')})`;
}
function heatmapSvg() {
  const cw = 40, ch = 20, x0 = 64, y0 = 44;
  const W = x0 + WIDTHS.length * cw + 16, H = y0 + NUS.length * ch + 64;
  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="sans-serif">`;
  s += `<text x="${x0}" y="20" font-size="15" font-weight="bold">Fixed logic window: detection rate, NU × box width</text>`;
  s += `<text x="${x0}" y="37" font-size="11" fill="#555">Average trace, left-in/bottom-out, t0=55 s, bottom=0.34, midpoint RR 400 nm/min, Sel=50, σ=0.006, 20 seeds/cell</text>`;
  WIDTHS.forEach((w, j) => {
    s += `<text x="${x0 + j * cw + cw / 2}" y="${y0 + NUS.length * ch + 16}" font-size="11" text-anchor="middle">${w}</text>`;
  });
  s += `<text x="${x0 + WIDTHS.length * cw / 2}" y="${y0 + NUS.length * ch + 36}" font-size="12" text-anchor="middle">box width (s)</text>`;
  NUS.forEach((nu, i) => {
    const y = y0 + (NUS.length - 1 - i) * ch; // NU ascending upward
    s += `<text x="${x0 - 6}" y="${y + ch / 2 + 4}" font-size="11" text-anchor="end">${nu.toFixed(2)}</text>`;
    WIDTHS.forEach((w, j) => {
      const rate = heat[nu][w].rate;
      s += `<rect x="${x0 + j * cw}" y="${y}" width="${cw - 1}" height="${ch - 1}" fill="${heatColor(rate)}"/>`;
      s += `<text x="${x0 + j * cw + cw / 2}" y="${y + ch / 2 + 3.5}" font-size="9" text-anchor="middle" fill="${rate > 0.25 && rate < 0.85 ? '#222' : '#fff'}">${Math.round(rate * 100)}</text>`;
    });
  });
  s += `<text x="16" y="${y0 + NUS.length * ch / 2}" font-size="12" text-anchor="middle" transform="rotate(-90 16 ${y0 + NUS.length * ch / 2})">NU = (RRc−RRe)/RRmid</text>`;
  // colorbar
  const bx = x0, by = y0 + NUS.length * ch + 46;
  for (let k = 0; k <= 20; k++) {
    s += `<rect x="${bx + k * 8}" y="${by}" width="8" height="9" fill="${heatColor(k / 20)}"/>`;
  }
  s += `<text x="${bx}" y="${by + 22}" font-size="10">0%</text>` +
       `<text x="${bx + 80}" y="${by + 22}" font-size="10" text-anchor="middle">50%</text>` +
       `<text x="${bx + 160}" y="${by + 22}" font-size="10" text-anchor="end">100% detected</text>`;
  return s + '</svg>';
}

function lineChart({ title, subtitle, series, yLabel, yMin, yMax, zeroLine }) {
  const W = 860, H = 430, x0 = 70, x1 = 640, y0 = 56, y1 = 372;
  const X = nu => x0 + (nu / 0.8) * (x1 - x0);
  const Y = v => y1 - ((v - yMin) / (yMax - yMin)) * (y1 - y0);
  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="sans-serif">`;
  s += `<text x="${x0}" y="22" font-size="15" font-weight="bold">${title}</text>`;
  s += `<text x="${x0}" y="40" font-size="11" fill="#555">${subtitle}</text>`;
  for (let nu = 0; nu <= 0.81; nu += 0.1) {
    s += `<line x1="${X(nu)}" y1="${y0}" x2="${X(nu)}" y2="${y1}" stroke="#e5e5e5"/>` +
         `<text x="${X(nu)}" y="${y1 + 18}" font-size="11" text-anchor="middle">${nu.toFixed(1)}</text>`;
  }
  const yStep = (yMax - yMin) / 5;
  for (let k = 0; k <= 5; k++) {
    const v = yMin + k * yStep;
    s += `<line x1="${x0}" y1="${Y(v)}" x2="${x1}" y2="${Y(v)}" stroke="#e5e5e5"/>` +
         `<text x="${x0 - 6}" y="${Y(v) + 4}" font-size="11" text-anchor="end">${+v.toFixed(2)}</text>`;
  }
  if (zeroLine && yMin < 0 && yMax > 0) {
    s += `<line x1="${x0}" y1="${Y(0)}" x2="${x1}" y2="${Y(0)}" stroke="#999" stroke-dasharray="4 3"/>`;
  }
  s += `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="none" stroke="#bbb"/>`;
  s += `<text x="${(x0 + x1) / 2}" y="${y1 + 40}" font-size="12" text-anchor="middle">NU = (RRc−RRe)/RRmid</text>`;
  s += `<text x="18" y="${(y0 + y1) / 2}" font-size="12" text-anchor="middle" transform="rotate(-90 18 ${(y0 + y1) / 2})">${yLabel}</text>`;
  series.forEach((sr, si) => {
    const pts = sr.points.filter(p => p.y !== null && p.y !== undefined);
    if (pts.length > 1) {
      s += `<polyline fill="none" stroke="${sr.color}" stroke-width="2" ${sr.dash ? `stroke-dasharray="${sr.dash}"` : ''} points="${pts.map(p => `${X(p.x).toFixed(1)},${Y(Math.max(yMin, Math.min(yMax, p.y))).toFixed(1)}`).join(' ')}"/>`;
    }
    for (const p of pts) {
      s += `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(Math.max(yMin, Math.min(yMax, p.y))).toFixed(1)}" r="3" fill="${sr.color}"/>`;
    }
    const ly = y0 + 14 + si * 22;
    s += `<line x1="${x1 + 18}" y1="${ly - 4}" x2="${x1 + 44}" y2="${ly - 4}" stroke="${sr.color}" stroke-width="2" ${sr.dash ? `stroke-dasharray="${sr.dash}"` : ''}/>` +
         `<circle cx="${x1 + 31}" cy="${ly - 4}" r="3" fill="${sr.color}"/>` +
         `<text x="${x1 + 50}" y="${ly}" font-size="11.5">${sr.label}</text>`;
  });
  return s + '</svg>';
}

const rateChart = lineChart({
  title: 'Detection rate vs NU: fixed window vs sliding slope window',
  subtitle: 'Average trace, midpoint RR 400 nm/min, Sel=50, σ=0.006, 20 seeds/point; slope Δt=1.5 s, h/2=5% of amplitude, validate 3',
  yLabel: 'detection rate', yMin: 0, yMax: 1,
  series: [
    { label: 'fixed window, width 30 s', color: '#d73027',
      points: comparison.map(c => ({ x: c.nu, y: c.fixed30.rate })) },
    { label: 'fixed window, best width per NU', color: '#fdae61',
      points: comparison.map(c => ({ x: c.nu, y: c.fixedBest.rate })) },
    { label: 'slope window, amplitude 0.30', color: '#1a9850',
      points: comparison.map(c => ({ x: c.nu, y: c.slope.rate })) },
    { label: 'slope window, amplitude 0.60', color: '#4575b4', dash: '5 3',
      points: comparison.map(c => ({ x: c.nu, y: c.slopeAmp06Rate })) },
    { label: 'slope window, amplitude 1.00', color: '#888', dash: '2 3',
      points: comparison.map(c => ({ x: c.nu, y: c.slopeAmp10Rate })) },
  ],
});
const errVals = comparison.flatMap(c =>
  [c.fixed30.errMedian, c.fixedBest.errMedian, c.slope.errEndpointMedian, c.slope.errSlopeEndMedian])
  .filter(v => v !== null);
const errChart = lineChart({
  title: 'Endpoint timing error vs NU (median, detected seeds only)',
  subtitle: 'error = endpoint time − t_edge (slowest-radius clearance); slope endpoint = Down validated + 15 s wait',
  yLabel: 'timing error (s)', zeroLine: true,
  yMin: Math.floor((Math.min(...errVals, 0) - 4) / 10) * 10,
  yMax: Math.ceil((Math.max(...errVals, 0) + 4) / 10) * 10,
  series: [
    { label: 'fixed window, width 30 s', color: '#d73027',
      points: comparison.map(c => ({ x: c.nu, y: c.fixed30.errMedian })) },
    { label: 'fixed window, best width per NU', color: '#e08214',
      points: comparison.map(c => ({ x: c.nu, y: c.fixedBest.errMedian })) },
    { label: 'slope window, validated + 15 s', color: '#1a9850',
      points: comparison.map(c => ({ x: c.nu, y: c.slope.errEndpointMedian })) },
    { label: 'slope window, slope-end time', color: '#4575b4', dash: '5 3',
      points: comparison.map(c => ({ x: c.nu, y: c.slope.errSlopeEndMedian })) },
  ],
});

const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<title>CMP endpoint Monte Carlo — NU × width heatmap and slope-window comparison</title>
<style>body{font-family:sans-serif;margin:24px;color:#222}figure{margin:0 0 36px}
figcaption{font-size:12.5px;color:#444;max-width:860px;margin-top:6px;line-height:1.5}</style>
</head><body>
<h2>CMP endpoint Monte Carlo — fixed logic window vs sliding slope window</h2>
<p style="max-width:860px;font-size:13px;line-height:1.55">
Setup: unified four-stage kernel (<code>sim/signal.js</code>), judged curve =
per-revolution Average, midpoint RR 400 nm/min, NU = (RR<sub>c</sub>−RRe)/400,
Sel = 50, noise σ = 0.006, 20 seeds per point, same seed set in every cell.
Fixed window: t<sub>0</sub> = 55 s, bottom = 0.34, left-in/bottom-out, width swept.
Slope window (Luxtron-style, US6780086B2): Δt = 1.5 s, half-height = 5% of
amplitude, 3 consecutive Down windows validate, endpoint = validated + 15 s.
Amplitude is the W→oxide reflectance step (0.30) in the primary config;
0.60 / 1.00 are scaling sensitivities (see <code>sim/slope-window.js</code> header).
Regenerate with <code>node benchmark/montecarlo.js</code>; data in
<code>montecarlo-data.json</code> / <code>montecarlo-*.csv</code>.</p>
<figure>${heatmapSvg()}
<figcaption>Fig. 1 — Fixed-window detection rate over NU × box width. The miss
is a cliff, not a gradient: at the default 30 s width detection collapses
between NU 0.26 and 0.28, and the cliff moves to larger NU as the box widens
(width must match the NU-broadened transition). Cells show % of 20 seeds.</figcaption></figure>
<figure>${rateChart}
<figcaption>Fig. 2 — Detection rate vs NU. The fixed 30 s window falls off its
cliff at NU ≈ 0.27; choosing the best width per NU (oracle) recovers detection
across the sweep. The slope window with step-scaled half-height detects well
past the fixed-window cliff but is not immune at extreme NU, and with
full-scale amplitude scaling it never fires at all.</figcaption></figure>
<figure>${errChart}
<figcaption>Fig. 3 — Median endpoint timing error vs t<sub>edge</sub>
(slowest-radius clearance), detected seeds only. Detection is not timing:
the slope window validates near the start of the smeared fall, so its
endpoint runs increasingly early as NU grows, under both the patent
(validated + 15 s) and slope-end definitions.</figcaption></figure>
</body></html>`;
fs.writeFileSync(path.join(OUT, 'montecarlo-figures.html'), html);
console.log('wrote montecarlo-data.json, montecarlo-heatmap.csv, montecarlo-comparison.csv, montecarlo-figures.html');
