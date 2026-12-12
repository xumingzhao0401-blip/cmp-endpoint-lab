// signal.js — unified signal layer. One physics kernel, shared by the
// visualization (visualization/cmp-endpoint-visual.html), the smoke checks
// and the future Monte Carlo benchmark. (Before 2026-12-12 this file held a
// simplified two-stage model while the visualization ran a four-stage one —
// the "two-model split" flagged in the repo audit. The two-stage model is
// kept as model:'two-stage', an ablation baseline.)
//
// Full model (default), per sampled radius r at time t:
//   initiation climb — rough W grains scatter the laser (Bennett–Porteus),
//     reflectance rises to the plateau as the surface planarizes
//     (Xu et al., ECS J. Solid State Sci. Technol. 5(6) P361, 2016);
//   W plateau R_W = 0.72, translucent gradient below 50 nm remaining
//     (equivalent optical transition thickness; W skin depth at 670 nm is
//     ~15–20 nm, the 50 nm includes local height/grain variation);
//   Ti/TiN barrier plateau R = 0.50, 30 nm, removed at rrBarrierFrac × RR_W(r)
//     (non-uniform W/barrier clearance: Cui et al., ECS J. Solid State Sci.
//     Technol. 6(9) P633, 2017);
//   oxide interference R = 0.42 + 0.22·cos(4π·n·h_ox/λ), n = 1.456
//     (SiO2 at 670 nm, Malitson; one fringe per 230.1 nm oxide removed).
// Removal profile RR(r) is quadratic centre→edge (flat at centre), as in the
// visualization. NU = (RR_c − RR_e)/RR_mid where RR_mid = (RR_c + RR_e)/2 is
// the centre–edge midpoint mean — NOT the area-weighted wafer mean
// (which would be RR_c/3 + 2·RR_e/3 for a linear profile). Sel = RR_W/RR_ox;
// oxide thins at the LOCAL rate RR(r)/Sel once the barrier is gone.
// Laser: 670 nm red (ISRM-style, through the pad window).
// Sampling geometry defaults to the visualization kinematics (platen 93 rpm,
// sine sweep) so benchmark numbers match the README; geometry.js defaults
// remain the old-repo preset (60/40 rpm, linear sweep) — pass
// {platenRpm:60, waferProfile:'linear'} to reproduce those.
// Assumption: blanket (unpatterned) wafer, fixed-pressure recipe, no RTPC
// radial closed-loop control. See docs/physics.md.
'use strict';

const { generateEpdData } = require('./geometry');

const LAMBDA_NM = 670;                    // ISRM laser, red
const N_OX = 1.456;                       // SiO2 refractive index at 670 nm
const FRINGE_NM = LAMBDA_NM / (2 * N_OX); // ≈ 230.1 nm oxide per fringe
const GRAIN_P = {                         // initial roughness σ0 (nm),
  fine:   { s0: 20, D: 100 },             // planarization length D (nm)
  medium: { s0: 30, D: 150 },
  coarse: { s0: 45, D: 250 },
};
const SIG_MIN = 5;                        // residual roughness after planarization

const DEFAULTS = {
  model: 'full',            // 'full' four-stage | 'two-stage' ablation
  h0W_nm: 500,              // initial W thickness
  rrCenter: 500,            // W removal rate at centre, nm/min (README case)
  rrEdge: 300,              // W removal rate at edge, nm/min
  hBarrier_nm: 30,          // Ti/TiN barrier thickness (assumption, calibrate)
  R_barrier: 0.50,          // barrier reflectance
  rrBarrierFrac: 0.5,       // barrier RR = frac × RR_W(r) (assumption)
  R_W: 0.72,                // W plateau reflectance
  Sel: 50,                  // RR_W / RR_ox; 50 ⇒ fringe period ~1,700 s, flat tail
  hOx0_nm: 1000,            // oxide thickness under the barrier (phase reference)
  grain: 'medium',          // initiation-climb grain preset
  noiseSigma: 0.006,        // per-sample white noise — placeholder; real noise
                            // is likely per-revolution clustered (see physics.md)
  driftPerMin: 0,           // linear baseline drift per minute
  duration: 180, dt: 0.01,  // s; dt 5/10/20 ms switchable
  seed: 1,                  // deterministic PRNG seed
  platenRpm: 93,            // visualization kinematics (see header)
  waferProfile: 'sine',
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

// Removal-rate profile RR(r), nm/min: quadratic centre→edge, as in the viz.
function rrAt(p, r, R_wafer) {
  return p.rrEdge + (p.rrCenter - p.rrEdge) * (1 - (r / R_wafer) ** 2);
}
function midpointMean(p) { return (p.rrCenter + p.rrEdge) / 2; }
function nonUniformity(p) { return (p.rrCenter - p.rrEdge) / midpointMean(p); }

// Clearance times (s) at radius r: W gone, then barrier gone (oxide exposed).
function tcW(p, r, R_wafer) { return p.h0W_nm / rrAt(p, r, R_wafer) * 60; }
function tcB(p, r, R_wafer) {
  return tcW(p, r, R_wafer) + p.hBarrier_nm / (rrAt(p, r, R_wafer) * p.rrBarrierFrac) * 60;
}

// Remaining film thicknesses (nm) at radius r, time t.
function hW(p, r, t, R_wafer) { return Math.max(0, p.h0W_nm - rrAt(p, r, R_wafer) / 60 * t); }
function hBarrier(p, r, t, R_wafer) {
  const w = tcW(p, r, R_wafer);
  if (t <= w) return p.hBarrier_nm;
  return Math.max(0, p.hBarrier_nm - rrAt(p, r, R_wafer) * p.rrBarrierFrac / 60 * (t - w));
}
function hOx(p, r, t, R_wafer) {
  // Oxide thins at the LOCAL rate RR(r)/Sel (not the wafer-mean rate).
  const c = p.model === 'two-stage' ? tcW(p, r, R_wafer) : tcB(p, r, R_wafer);
  if (t <= c) return p.hOx0_nm;
  return Math.max(0, p.hOx0_nm - (rrAt(p, r, R_wafer) / p.Sel) / 60 * (t - c));
}

// Initiation climb: roughness decays with removed thickness; specular
// reflectance is reduced by the Bennett–Porteus scatter factor.
function scatterF(p, r, t, R_wafer) {
  const g = GRAIN_P[p.grain];
  const sigma = SIG_MIN + (g.s0 - SIG_MIN) * Math.exp(-(rrAt(p, r, R_wafer) / 60 * t) / g.D);
  return Math.exp(-((4 * Math.PI * sigma / LAMBDA_NM) ** 2));
}

// Optical signal at radius r, time t (no noise). Identical to the
// visualization's Ropt() in 'full' mode.
function reflectance(p, r, t, R_wafer) {
  if (p.model === 'two-stage') {
    // Ablation baseline: opaque W, hard jump to oxide interference.
    if (t < tcW(p, r, R_wafer)) return 0.60;
    return 0.35 + 0.15 * Math.cos(4 * Math.PI * N_OX * hOx(p, r, t, R_wafer) / LAMBDA_NM);
  }
  const hw = hW(p, r, t, R_wafer);
  let v;
  if (hw >= 50) v = p.R_W;
  else if (hw > 0) v = p.R_barrier + (p.R_W - p.R_barrier) * (hw / 50);
  else {
    const ro = 0.42 + 0.22 * Math.cos(4 * Math.PI * N_OX * hOx(p, r, t, R_wafer) / LAMBDA_NM);
    v = ro + (p.R_barrier - ro) * (hBarrier(p, r, t, R_wafer) / p.hBarrier_nm);
  }
  if (hw > 0) { // climb only while W remains, blended out as W thins
    const f = scatterF(p, r, t, R_wafer);
    v *= 1 + (f - 1) * (hw >= 50 ? 1 : hw / 50);
  }
  return v;
}

// Ground truth: t_edge = clearance time of the SLOWEST radius. RR(r) is
// monotonic, so the slowest radius is one of the ends — centre when
// edge-fast (rrEdge > rrCenter), edge when centre-fast. (Returning the edge
// unconditionally was wrong for edge-fast recipes.)
function truthTEdge(p, R_wafer) {
  return Math.max(tcW(p, 0, R_wafer), tcW(p, R_wafer, R_wafer));
}

function simulate(opts = {}) {
  const p = { ...DEFAULTS, ...opts };
  const { data, params } = generateEpdData({
    duration: p.duration, dt: p.dt,
    platenRpm: p.platenRpm, waferProfile: p.waferProfile,
    ...(opts.geometry || {}),
  });
  const R_wafer = params.R_wafer;
  const rand = rng(p.seed);
  const rows = data.map(({ t, r }) => {
    if (r === null) return { t, r: null, intensity: null, stage: 'miss' };
    const hw = hW(p, r, t, R_wafer);
    const stage = hw > 0 ? 'W'
      : (p.model !== 'two-stage' && hBarrier(p, r, t, R_wafer) > 0) ? 'barrier'
      : 'oxide';
    const s = reflectance(p, r, t, R_wafer)
      + p.driftPerMin * (t / 60) + p.noiseSigma * gauss(rand);
    return { t, r, intensity: s, stage, tc: tcW(p, r, R_wafer) };
  });
  const rrOxMid = midpointMean(p) / p.Sel; // nm/min, at midpoint-mean radius rate
  return {
    rows,
    truth: {
      t_edge: truthTEdge(p, R_wafer),
      t_center: tcW(p, 0, R_wafer),
      t_edge_radius: tcW(p, R_wafer, R_wafer),
      NU: nonUniformity(p),
      fringePeriod_s: rrOxMid > 0 ? (FRINGE_NM / rrOxMid) * 60 : Infinity,
      rrOx_nm_min: rrOxMid,
    },
    params: p,
    R_wafer,
    revPeriod: 60 / p.platenRpm,
  };
}

module.exports = {
  LAMBDA_NM, N_OX, FRINGE_NM, GRAIN_P, DEFAULTS,
  rrAt, midpointMean, nonUniformity, tcW, tcB, hW, hBarrier, hOx,
  reflectance, truthTEdge, simulate,
};
