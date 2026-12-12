// smoke.js — sanity checks for geometry.js + signal.js. Run: node benchmark/smoke.js
// No dependencies. Exits non-zero on any failed check.
'use strict';
const { generateEpdData } = require('../sim/geometry');
const { simulate, FRINGE_NM } = require('../sim/signal');

let fail = 0;
function check(name, cond, detail = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) fail++;
}

// 1. Geometry: 120 s at 10 ms → 12,001 samples. Hit rate is LOW by design:
//    the laser window sits at R=190 mm while the wafer (R=150 mm) sweeps
//    160–220 mm off-centre, so the window only crosses the wafer part of each
//    revolution — this is the old repo's real behaviour, faithfully ported
//    (misses are r=null rows, exactly as generateEpdData() emitted them).
const g = generateEpdData({ duration: 120, dt: 0.01 });
const hits = g.data.filter(d => d.r !== null).length;
const hitRadiiOk = g.data.every(d => d.r === null || (d.r >= 0 && d.r <= 150));
check('geometry sample count', g.data.length === 12001, `${g.data.length} samples`);
check('geometry hit rate ≈ 26% (window mostly off-wafer)', hits > 2000 && hits < 4000, `${hits} hits`);
check('all hit radii within wafer', hitRadiiOk);

// 2. NU = 0 → centre and edge clear together.
const s0 = simulate({ NU: 0, duration: 120, noiseSigma: 0 });
check('NU=0: t_edge == t_center',
  Math.abs(s0.truth.t_edge - s0.truth.t_center) < 1e-9,
  `t_edge=${s0.truth.t_edge.toFixed(2)} s`);

// 3. Defaults (NU=0.30, RR_W=250 nm/min, h0=500 nm):
//    t_center = 500/(250·1.15/60) ≈ 104.3 s; t_edge = 500/(250·0.85/60) ≈ 141.2 s.
//    (Duration 120 s therefore ends mid-transition — expected: the smeared step
//    is wider than a single polish; raise duration to 180 s to see the tail.)
const s = simulate({ duration: 180, noiseSigma: 0 });
check('t_center ≈ 104.3 s', Math.abs(s.truth.t_center - 104.35) < 0.5,
  `t_center=${s.truth.t_center.toFixed(1)} s`);
check('t_edge ≈ 141.2 s (slowest radius)', Math.abs(s.truth.t_edge - 141.18) < 0.5,
  `t_edge=${s.truth.t_edge.toFixed(1)} s`);
check('transition width t_edge − t_center ≈ 37 s (the smeared step)',
  s.truth.t_edge - s.truth.t_center > 30, `${(s.truth.t_edge - s.truth.t_center).toFixed(1)} s`);

// 4. Fringe period: Sel=2 → RR_ox=125 nm/min → 243.7/125·60 ≈ 117 s (visible);
//    Sel=50 (default) → RR_ox=5 → ≈ 2924 s (tail looks flat — the Sel≥100
//    flat-tail prediction in the audit, §五·六).
const sLow = simulate({ Sel: 2, duration: 180, noiseSigma: 0 });
check('Sel=2 fringe period ≈ 117 s', Math.abs(sLow.truth.fringePeriod_s - 117) < 2,
  `${sLow.truth.fringePeriod_s.toFixed(0)} s`);
check('default Sel=50 fringe period ≈ 2924 s (no visible fringe)',
  Math.abs(s.truth.fringePeriod_s - 2924) < 5, `${s.truth.fringePeriod_s.toFixed(0)} s`);

// 5. Step survives smearing: early signal ≈ R_W = 0.60; late signal sits inside
//    the interference band [R̄−A, R̄+A] = [0.20, 0.50] (its exact level depends
//    on the oxide phase at h_ox0 — only the fringe *period* is robust, and
//    check 4 already pins that).
const early = s.rows.filter(r => r.intensity !== null && r.t < 60);
const late = s.rows.filter(r => r.intensity !== null && r.t > 160);
const mean = a => a.reduce((x, r) => x + r.intensity, 0) / a.length;
check('early signal ≈ R_W = 0.60', Math.abs(mean(early) - 0.60) < 0.01,
  `early=${mean(early).toFixed(3)}`);
check('late signal inside interference band [0.20, 0.50]',
  mean(late) >= 0.20 && mean(late) <= 0.50, `late=${mean(late).toFixed(3)}`);

// 6. dt switch: 20 ms halves the sample count; 5 ms doubles it.
check('dt=20 ms → 6001 samples', generateEpdData({ duration: 120, dt: 0.02 }).data.length === 6001);
check('dt=5 ms → 24001 samples', generateEpdData({ duration: 120, dt: 0.005 }).data.length === 24001);

console.log(fail === 0 ? '\nAll smoke checks passed.' : `\n${fail} check(s) FAILED.`);
process.exit(fail === 0 ? 0 : 1);
