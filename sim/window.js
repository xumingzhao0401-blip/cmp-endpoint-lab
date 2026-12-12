// window.js — tool-side signal processing: per-revolution aggregation and
// the fixed rectangular logic-window judgment, ported from the visualization
// so the benchmark and the page run identical logic.
//
// Aggregation (machine practice): each platen revolution contributes one
// point per mode — Average (mean of the rev's samples), Early (minimum,
// fastest-clearing radius seen that rev), Late (maximum, slowest radius) —
// then a causal moving average over the previous maN points (recipe setting
// "previous 5/10 points"; 'centered' also available).
//
// Logic window (Applied fixed-window style, US20230415302): the recipe
// places a fixed box on the trace (time range × signal range) and picks one
// entry edge and one exit edge. The endpoint fires only if the judged curve
// enters through the chosen entry edge AND leaves through the chosen exit
// edge (e.g. left-in/bottom-out = the knee). A too-gradual fall leaves
// through the right edge instead — the miss this project studies.
'use strict';

function aggregateTraces(rows, { revPeriod, duration, maN = 5, maType = 'trailing' }) {
  const modes = { avg: [], early: [], late: [] };
  const hits = rows.filter(r => r.intensity !== null);
  for (let k = 0; k * revPeriod < duration; k++) {
    const pts = hits.filter(s => s.t >= k * revPeriod && s.t < (k + 1) * revPeriod);
    if (pts.length < 3) continue;
    const tm = pts.reduce((a, p) => a + p.t, 0) / pts.length;
    const vs = pts.map(p => p.intensity);
    modes.avg.push({ t: tm, v: vs.reduce((a, b) => a + b, 0) / vs.length });
    modes.early.push({ t: tm, v: Math.min(...vs) });
    modes.late.push({ t: tm, v: Math.max(...vs) });
  }
  for (const m of ['avg', 'early', 'late']) {
    const a = modes[m], n = a.length;
    modes[m] = a.map((p, i) => {
      let s = 0, c = 0;
      if (maType === 'trailing') {
        for (let j = Math.max(0, i - maN + 1); j <= i; j++) { s += a[j].v; c++; }
      } else {
        const h = Math.floor(maN / 2);
        for (let j = i - h; j <= i + h; j++) if (j >= 0 && j < n) { s += a[j].v; c++; }
      }
      return { t: p.t, v: s / c };
    });
  }
  return modes;
}

// Judge one curve against one box. trace: [{t, v}] sorted by t.
// box: { t0, width, top, height, entry, exit } with edges in
// 'left'|'right'|'top'|'bottom'. Returns { entry, exit, ok } where
// entry/exit are {edge, t, v} or null (curve never entered / never left).
function judgeWindow(trace, box, duration = 180) {
  const t1 = box.t0 + box.width, yTop = box.top, yBot = box.top - box.height;
  const val = (tt) => {
    if (tt <= trace[0].t) return trace[0].v;
    for (let i = 1; i < trace.length; i++) {
      if (trace[i].t >= tt) {
        const p = trace[i - 1], q = trace[i];
        return p.v + (q.v - p.v) * (tt - p.t) / Math.max(1e-9, q.t - p.t);
      }
    }
    return trace[trace.length - 1].v;
  };
  const inside = (tt, v) => tt >= box.t0 && tt <= t1 && v >= yBot && v <= yTop;
  let entry = null, exit = null, pt = 0, pv = val(0);
  for (let tt = 0.05; tt <= duration; tt += 0.05) {
    const v = val(tt), inn = inside(tt, v), was = inside(pt, pv);
    if (inn && !was && !entry) {
      let edge;
      if (pt < box.t0) {
        const v0 = val(box.t0);
        edge = (v0 >= yBot && v0 <= yTop) ? 'left' : (v0 > yTop ? 'top' : 'bottom');
      } else edge = pv > yTop ? 'top' : 'bottom';
      entry = { edge, t: tt, v };
    }
    if (!inn && was && entry && !exit) {
      let edge;
      if (pt < t1 && tt >= t1) {
        const v1 = val(t1);
        edge = (v1 >= yBot && v1 <= yTop) ? 'right' : (v1 < yBot ? 'bottom' : 'top');
      } else edge = v < yBot ? 'bottom' : (v > yTop ? 'top' : 'right');
      exit = { edge, t: tt, v };
      break;
    }
    pt = tt; pv = v;
  }
  if (entry && !exit && t1 <= duration) exit = { edge: 'right', t: t1, v: val(t1) };
  return {
    entry, exit,
    ok: !!(entry && exit && entry.edge === box.entry && exit.edge === box.exit),
  };
}

// The README default recipe window: left-in/bottom-out on the Average trace.
const DEFAULT_BOX = { t0: 55, width: 30, top: 0.78, height: 0.44, entry: 'left', exit: 'bottom' };

module.exports = { aggregateTraces, judgeWindow, DEFAULT_BOX };
