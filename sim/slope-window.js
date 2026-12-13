// slope-window.js — sliding slope window (Luxtron OptiView 9300 style,
// US6780086B2), the second rectangular-window implementation documented in
// docs/window-method-report.md §1A. Do not confuse with the fixed logic
// window in sim/window.js (Applied US20230415302): here the rectangle is
// not placed at a fixed time — it walks along the trace.
//
// Mechanics (patent): the signal enters each window at the midpoint of its
// left edge. Exit through the top = Up (rising), through the bottom = Down
// (falling), through the right edge = Side (flat). The next window's left
// midpoint sits at the previous exit point (chaining). A slope is only
// validated after N consecutive same-type windows (patent example N = 3).
// Modes: Slope Start declares the slope on validation; Slope End declares
// it when N validated windows are followed by N Side windows.
//
// Numeric parameters (the only concrete values in the sources, patent
// example): window width Δt = 1.5 s; half-height h/2 = 5% of the full
// signal amplitude (their friction signal: full amplitude ≈ 200 units,
// h/2 ≈ 10); validation count 3; post-detection wait dt = 15 s; initial
// stabilisation period ≈ 30 s.
//
// AMPLITUDE AMBIGUITY (read before trusting any number): the patent does
// not define whether "full signal amplitude" means the sensor full scale
// or the size of the transition step. For this project's normalised
// reflectance trace the choice is decisive. The Average trace's steepest
// 1.5 s drop is ≈ 0.042 (uniform) and ≈ 0.034 even at NU = 0.8, so:
//   amplitude = 1.00 (full scale)  → h/2 = 0.050: never fires, even uniform;
//   amplitude = 0.72 (W plateau)   → h/2 = 0.036: fires only at low NU;
//   amplitude = 0.30 (W→oxide step R_W − 0.42) → h/2 = 0.015: fires at
//     every NU tested, because the steepest part of the smeared fall
//     (fast radii clearing) barely degrades with NU — NU stretches the
//     tail, not the initial slope.
// A recipe engineer setting this up on a tool scales h to the step seen
// on test traces (same workflow the fixed-window patent describes), so
// the default here is amplitude = 0.30. The benchmark also runs the
// full-scale variant as a sensitivity case; treat any slope-window claim
// as conditional on this scaling choice.
//
// ENDPOINT DEFINITION for tungsten CMP (falling step): the patent's W-plug
// example detects the falling slope, waits a predetermined dt, then
// declares endpoint — it deliberately does NOT wait for level-off, to
// avoid over-polishing the oxide. We follow that: endpoint =
// (time the Down slope validates, i.e. exit of the Nth consecutive Down
// window) + dtWait. Caveat specific to this signal: Down validation
// happens near the START of the smeared fall (fast radii), while ground
// truth t_edge is the SLOWEST radius, so at large NU the patent-mode
// endpoint is systematically early and dtWait would have to grow with NU
// to compensate. The Slope-End time (validated Down run followed by N
// Side windows = fall finished) is therefore also reported, as the
// alternative definition that tracks t_edge; the benchmark compares both
// timing errors. Detection (did Down validate at all) is definition-
// independent and is the headline comparison against the fixed window's
// NU cliff.
'use strict';

const DEFAULT_SLOPE = {
  width: 1.5,           // Δt, s — patent example
  halfHeightFrac: 0.05, // h/2 = 5% of amplitude — patent example
  amplitude: 0.30,      // W→oxide reflectance step (see header ambiguity)
  validateN: 3,         // consecutive same-type windows — patent example
  dtWait: 15,           // s post-detection wait — patent dt example
  stabilize: 30,        // s initial stabilisation — patent example
};

// Linear interpolation of trace [{t, v}] at time tt (clamped at the ends).
function interp(trace, tt) {
  if (tt <= trace[0].t) return trace[0].v;
  for (let i = 1; i < trace.length; i++) {
    if (trace[i].t >= tt) {
      const p = trace[i - 1], q = trace[i];
      return p.v + (q.v - p.v) * (tt - p.t) / Math.max(1e-9, q.t - p.t);
    }
  }
  return trace[trace.length - 1].v;
}

// Judge one curve with the sliding slope window.
// trace: [{t, v}] sorted by t. Returns the chained window sequence plus
// the Down-validation / slope-end / endpoint times (null when absent).
function judgeSlopeWindow(trace, opts = {}, duration = 180) {
  const o = { ...DEFAULT_SLOPE, ...opts };
  const hh = o.halfHeightFrac * o.amplitude; // half-height h/2
  const tEnd = Math.min(duration, trace[trace.length - 1].t);
  const windows = [];
  let t = o.stabilize, v = interp(trace, t);
  while (t < tEnd) {
    const top = v + hh, bottom = v - hh, tRight = t + o.width;
    // Walk trace segments from (t, v) to find the first exit: crossing
    // top/bottom (interpolated) or reaching the right edge.
    let exitT = Math.min(tRight, tEnd), exitV = interp(trace, exitT), type = 'side';
    let pt = t, pv = v;
    for (let i = 0; i < trace.length; i++) {
      const q = trace[i];
      if (q.t <= t) continue;
      if (q.t > tRight) break;
      if (q.v >= top || q.v <= bottom) {
        const level = q.v >= top ? top : bottom;
        const dv = q.v - pv;
        const f = dv !== 0 ? (level - pv) / dv : 0;
        exitT = pt + f * (q.t - pt);
        exitV = level;
        type = q.v >= top ? 'up' : 'down';
        break;
      }
      pt = q.t; pv = q.v;
    }
    if (exitT <= t) break; // numerical safety; should not happen
    windows.push({ type, tStart: t, tEnd: exitT, vStart: v, vEnd: exitV });
    t = exitT; v = exitV;
  }

  // First validated Down run: validateN consecutive Down windows.
  let downStartAt = null, downValidatedAt = null, downRunEndIdx = -1;
  let run = 0;
  for (let i = 0; i < windows.length; i++) {
    run = windows[i].type === 'down' ? run + 1 : 0;
    if (run >= o.validateN) {
      downStartAt = windows[i - o.validateN + 1].tStart;
      downValidatedAt = windows[i].tEnd;
      downRunEndIdx = i;
      break;
    }
  }
  // Slope End: after validation, the Down run ends and validateN
  // consecutive Side windows follow (fall finished). Intermittent Down
  // windows after validation reset the Side count.
  let slopeEndAt = null;
  if (downValidatedAt !== null) {
    let sideRun = 0;
    for (let i = downRunEndIdx + 1; i < windows.length; i++) {
      sideRun = windows[i].type === 'side' ? sideRun + 1 : 0;
      if (sideRun >= o.validateN) { slopeEndAt = windows[i].tEnd; break; }
    }
  }
  return {
    windows,
    halfHeight: hh,
    downStartAt,
    downValidatedAt,
    slopeEndAt,
    endpoint: downValidatedAt !== null ? downValidatedAt + o.dtWait : null,
    ok: downValidatedAt !== null,
  };
}

module.exports = { judgeSlopeWindow, DEFAULT_SLOPE };
