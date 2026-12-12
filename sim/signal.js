// signal.js — NEW signal layer (the old repo had none: no reflectance, no
// thickness, no noise anywhere in the codebase — audit §三).
// Hybrid two-stage model, settled with the user 2026-12-06 (audit §五·六):
//   stage 1 (W present): opaque metal, signal ≈ R_W (constant);
//   transition: each sampled radius clears at its own t_c(r) — NU smears the step;
//   stage 2 (W gone): exposed oxide keeps being removed if selectivity is low,
//     transparent-film interference R = R̄ + A·cos(4π·n·h_ox/λ + φ).
// Laser: 670 nm red (ISRM, US6429130B1). One fringe per 243.7 nm oxide removed.
// Sel = RR_W / RR_ox and NU are first-level parameters, side by side.
// dt: 5/10/20 ms switchable, default 10 ms (suspected real interval; audit §五·五).
// Output format: time_s, intensity (machine counts / arbitrary units until a
// real log file calibrates the scale).
'use strict';

const { generateEpdData } = require('./geometry');

const LAMBDA_NM = 670;          // ISRM laser, red
const FRINGE_NM = 243.7;        // oxide removed per interference fringe (patent)
const N_OX = LAMBDA_NM / (2 * FRINGE_NM); // ≈ 1.375, effective index reproducing it

const DEFAULTS = {
  h0W_nm: 500,        // initial W thickness
  rrWMean_nm_min: 250,// mean W removal rate
  NU: 0.30,           // (RR_center − RR_edge) / RR_mean, 0–0.40 in benchmarks
  Sel: 50,            // RR_W / RR_ox; Sel ≥ 100 → flat tail, no fringes (prediction)
  hOx0_nm: 500,       // oxide thickness under the W at t = 0 (phase reference only)
  R_W: 0.60,          // W reflectance (arb. units)
  R_bar: 0.35, A: 0.15, phi: 0, // oxide interference mean / amplitude / phase
  noiseSigma: 0.005,  // per-sample white noise (arb. units) — PLACEHOLDER:
                      // audit §五·五: real noise is likely per-revolution clustered,
                      // not white; remodel once a real log file is available.
  driftPerMin: 0,     // linear baseline drift per minute (arb. units)
  duration: 120, dt: 0.01,
  seed: 1,            // deterministic PRNG seed so runs are reproducible
};

// Small deterministic PRNG (mulberry32) — same seed, same scatter.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(rand) { // Box–Muller
  const u1 = Math.max(rand(), 1e-12), u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

// RR(r): linear centre→edge profile. NU = (RRc − RRe)/RRmean.
function rrProfile(p, R_wafer) {
  const RRc = p.rrWMean_nm_min * (1 + p.NU / 2);
  const RRe = p.rrWMean_nm_min * (1 - p.NU / 2);
  return (r) => RRc + (RRe - RRc) * (r / R_wafer);
}

// Clearance time of radius r, seconds. t_c(r) = h0 / RR(r).
function clearanceTime(p, r, R_wafer) {
  return p.h0W_nm / (rrProfile(p, R_wafer)(r) / 60);
}

// Ground truth (PROPOSED definition, pending user confirmation — see README):
// t_edge = clearance time of the slowest radius (r = R_wafer).
function truthTEdge(p, R_wafer) {
  return clearanceTime(p, R_wafer, R_wafer);
}

function simulate(opts = {}) {
  const p = { ...DEFAULTS, ...opts };
  const rrOx = p.rrWMean_nm_min / p.Sel;              // nm/min
  const fringePeriod_s = (FRINGE_NM / rrOx) * 60;     // s per fringe
  const { data, params } = generateEpdData({ duration: p.duration, dt: p.dt });
  const R_wafer = params.R_wafer;
  const rand = rng(p.seed);
  const rows = data.map(({ t, r }) => {
    if (r === null) return { t, r: null, intensity: null, stage: 'miss' };
    const tc = clearanceTime(p, r, R_wafer);
    let s, stage;
    if (t < tc) { s = p.R_W; stage = 'W'; }
    else {
      const hOx = p.hOx0_nm - rrOx * ((t - tc) / 60);
      s = p.R_bar + p.A * Math.cos(4 * Math.PI * N_OX * hOx / LAMBDA_NM + p.phi);
      stage = 'oxide';
    }
    s += p.driftPerMin * (t / 60) + p.noiseSigma * gauss(rand);
    return { t, r, intensity: s, stage, tc };
  });
  return {
    rows,
    truth: {
      t_edge: truthTEdge(p, R_wafer),
      t_center: clearanceTime(p, 0, R_wafer),
      fringePeriod_s: rrOx > 0 ? fringePeriod_s : Infinity,
      rrOx_nm_min: rrOx,
    },
    params: p,
  };
}

module.exports = { LAMBDA_NM, FRINGE_NM, N_OX, DEFAULTS, rrProfile,
                   clearanceTime, truthTEdge, simulate };
