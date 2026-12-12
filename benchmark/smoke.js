// smoke.js — sanity + regression checks for the unified kernel.
// Run: node benchmark/smoke.js  (no dependencies; exits non-zero on failure)
// The window checks pin the project's core claim: with the default recipe
// window (left-in/bottom-out on the Average trace), uniform removal fires
// the endpoint, large centre–edge NU makes the Average curve exit right
// (miss → maxTime), and the two-stage ablation model cannot reproduce the
// miss — the barrier plateau is what makes the fall too gradual.
'use strict';
const { generateEpdData } = require('../sim/geometry');
const { simulate } = require('../sim/signal');
const { aggregateTraces, judgeWindow, DEFAULT_BOX } = require('../sim/window');

let fail = 0;
function check(name, cond, detail = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) fail++;
}
function verdict(opts, box = DEFAULT_BOX, mode = 'avg') {
  const s = simulate({ noiseSigma: 0, ...opts });
  const tr = aggregateTraces(s.rows, { revPeriod: s.revPeriod, duration: s.params.duration });
  return { s, w: judgeWindow(tr[mode], box, s.params.duration) };
}

// 1. Geometry (visualization kinematics: 93 rpm, sine sweep): the window
//    only crosses the wafer part of each revolution — ~26% hit rate,
//    per-revolution clusters, exactly as on the tool.
const g = generateEpdData({ duration: 180, dt: 0.01, platenRpm: 93, waferProfile: 'sine' });
const hits = g.data.filter(d => d.r !== null).length;
check('geometry sample count', g.data.length === 18001, `${g.data.length} samples`);
check('geometry hit rate ≈ 26% (window mostly off-wafer)',
  hits > 4000 && hits < 5200, `${hits} hits (${(100 * hits / g.data.length).toFixed(1)}%)`);
check('all hit radii within wafer',
  g.data.every(d => d.r === null || (d.r >= 0 && d.r <= 150)));

// 2. Uniform removal: sharp fall, window catches the knee.
const uni = verdict({ rrCenter: 400, rrEdge: 400 });
check('uniform: t_edge = 75.0 s', Math.abs(uni.s.truth.t_edge - 75) < 0.1,
  `t_edge=${uni.s.truth.t_edge.toFixed(1)} s`);
check('uniform Average: left-in/bottom-out (endpoint fires)',
  uni.w.ok && uni.w.exit.edge === 'bottom',
  `exit ${uni.w.exit.edge}@${uni.w.exit.t.toFixed(1)} s`);

// 3. Centre-fast (default): smeared fall, Average exits right — the miss.
const cf = verdict({});
check('centre-fast: t_edge = 100.0 s (edge slowest)',
  Math.abs(cf.s.truth.t_edge - 100) < 0.1, `t_edge=${cf.s.truth.t_edge.toFixed(1)} s`);
check('centre-fast Average: left-in/RIGHT-out (miss → maxTime)',
  !cf.w.ok && cf.w.entry.edge === 'left' && cf.w.exit.edge === 'right',
  `exit right@${cf.w.exit.t.toFixed(1)} s v=${cf.w.exit.v.toFixed(2)} (box bottom 0.34)`);

// 4. Edge-fast: slowest radius is the centre — truthTEdge must not return
//    the edge (fastest) time. Window still misses on Average.
const ef = verdict({ rrCenter: 300, rrEdge: 500 });
check('edge-fast: t_edge = 100.0 s (centre slowest, NU<0)',
  Math.abs(ef.s.truth.t_edge - 100) < 0.1 && ef.s.truth.NU < 0,
  `t_edge=${ef.s.truth.t_edge.toFixed(1)} s NU=${ef.s.truth.NU.toFixed(2)}`);
check('edge-fast Average: right-out miss', !ef.w.ok && ef.w.exit.edge === 'right',
  `exit right v=${ef.w.exit.v.toFixed(2)}`);

// 5. Other judged curves / wider box rescue the same centre-fast polish.
const early = verdict({}, DEFAULT_BOX, 'early');
check('centre-fast Early: bottom-out (fires, but far before t_edge)',
  early.w.ok && early.w.exit.t < cf.s.truth.t_edge - 25,
  `exit bottom@${early.w.exit.t.toFixed(1)} s vs t_edge 100 s`);
const late = verdict({}, { ...DEFAULT_BOX, t0: 85 }, 'late');
check('centre-fast Late, box moved later: bottom-out',
  late.w.ok && late.w.exit.edge === 'bottom',
  `exit bottom@${late.w.exit.t.toFixed(1)} s`);
const wide = verdict({}, { ...DEFAULT_BOX, width: 40 });
check('centre-fast Average, box widened to 40 s: bottom-out',
  wide.w.ok && wide.w.exit.edge === 'bottom',
  `exit bottom@${wide.w.exit.t.toFixed(1)} s`);

// 6. Ablation: the two-stage model (no barrier plateau) does NOT reproduce
//    the miss — evidence the barrier stage is load-bearing.
const abl = verdict({ model: 'two-stage' });
check('two-stage ablation centre-fast: bottom-out (miss NOT reproduced)',
  abl.w.ok && abl.w.exit.edge === 'bottom',
  `exit bottom@${abl.w.exit.t.toFixed(1)} s`);

// 7. Initiation climb: early signal well below the plateau.
const s = simulate({ noiseSigma: 0 });
const mean = a => a.reduce((x, r) => x + r.intensity, 0) / a.length;
const climb = mean(s.rows.filter(r => r.intensity !== null && r.t < 3));
const plateau = mean(s.rows.filter(r => r.intensity !== null && r.t > 38 && r.t < 45));
check('initiation climb: early signal < plateau − 0.1',
  climb < plateau - 0.1, `early=${climb.toFixed(3)} plateau=${plateau.toFixed(3)}`);

// 8. Fringe period (n = 1.456, 230.1 nm/fringe): Sel=50 → flat tail;
//    Sel=2 → visible fringes.
check('Sel=50 fringe period ≈ 1726 s (flat tail)',
  Math.abs(s.truth.fringePeriod_s - 1726) < 10, `${s.truth.fringePeriod_s.toFixed(0)} s`);
const sLow = simulate({ Sel: 2, noiseSigma: 0 });
check('Sel=2 fringe period ≈ 69 s (visible)',
  Math.abs(sLow.truth.fringePeriod_s - 69) < 2, `${sLow.truth.fringePeriod_s.toFixed(1)} s`);

// 9. dt switch: 20 ms halves the sample count; 5 ms doubles it.
check('dt=20 ms → 6001 samples', generateEpdData({ duration: 120, dt: 0.02 }).data.length === 6001);
check('dt=5 ms → 24001 samples', generateEpdData({ duration: 120, dt: 0.005 }).data.length === 24001);

console.log(fail === 0 ? '\nAll smoke checks passed.' : `\n${fail} check(s) FAILED.`);
process.exit(fail === 0 ? 0 : 1);
