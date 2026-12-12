// geometry.js — sampling trajectory r(t) for the CMP endpoint laser window.
// PORTED (not rewritten) from the old repo CMP-Kinematics-Simulation-System,
// current index.html: getSweepPos() + generateEpdData().
// Original was DOM-bound (sliders/state/renderEpd); here it is pure functions
// with the same formulas and defaults, so the signal layer can consume it.
// Source: ~/workspace/cmp-endpoint-audit/old-repo/index.html (audited 2026-12-06).
// Audit: ~/workspace/cmp-endpoint-audit/AUDIT_AND_NEW_PROJECT.md §二/§四.

'use strict';

// Wafer-size presets, verbatim from SYS_CONFIG in the old repo.
const SYS_CONFIG = {
  '12': { R_pad: 387.5, R_wafer: 150, R_disk: 54,
          wafer: { inner: 160, outer: 220, min: 100, max: 250 },
          disk: { inner: 120, outer: 350, in_max: 300, out_min: 200, out_max: 400 },
          defect: { r: 200, max: 380 }, epd: { r: 190, min: 50, max: 350 } },
  '8':  { R_pad: 260, R_wafer: 100, R_disk: 50,
          wafer: { inner: 90, outer: 140, min: 30, max: 180 },
          disk: { inner: 80, outer: 230, in_max: 200, out_min: 150, out_max: 250 },
          defect: { r: 120, max: 250 }, epd: { r: 110, min: 30, max: 250 } },
};

// Defaults = old repo's initial state (12", cu_step1-era defaults).
const DEFAULTS = {
  sizeKey: '12',
  platenRpm: 60, waferRpm: 40,
  waferInner: 160, waferOuter: 220, waferProfile: 'linear', // 'linear' | 'sine'
  epdRadius: 190,            // laser window radius on the pad, mm
  duration: 120,            // s — old repo capped at 20 s; real W CMP needs 60–120 s
  dt: 0.01,                 // s — 10 ms, matches the suspected real sampling interval
};

// Wafer-centre offset e_w(t): 0.1 Hz sweep, verbatim from getSweepPos().
function getSweepPos(time, e0, amp, profile) {
  if (amp === 0) return e0;
  const freq = 0.1;
  if (profile === 'sine') return e0 + amp * Math.sin(2 * Math.PI * freq * time);
  const phase = (time * freq) % 1;
  return e0 + amp * (phase < 0.5 ? (phase * 4 - 1) : (3 - phase * 4));
}

// Sampling trajectory. Returns [{ t, r }] with r = null when the laser window
// misses the wafer, plus wafer-frame hit points [{ x, y }] for the 2-D plot.
// Formula verbatim from generateEpdData():
//   rx = R_epd·cos(ωp·t) − e_w(t); ry = R_epd·sin(ωp·t);
//   r_hit = √(rx² + ry²); hit iff r_hit ≤ R_wafer; then rotate by ωc·t.
function generateEpdData(opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const cfg = SYS_CONFIG[o.sizeKey];
  const R_wafer = o.R_wafer ?? cfg.R_wafer;
  const wp = o.platenRpm * Math.PI / 30, wc = o.waferRpm * Math.PI / 30;
  const e0 = (o.waferInner + o.waferOuter) / 2;
  const amp = (o.waferOuter - o.waferInner) / 2;
  const steps = Math.round(o.duration / o.dt);
  const data = [], points = [];
  for (let i = 0; i <= steps; i++) {
    const t = i * o.dt, e_w = getSweepPos(t, e0, amp, o.waferProfile);
    const rx = o.epdRadius * Math.cos(wp * t) - e_w;
    const ry = o.epdRadius * Math.sin(wp * t);
    const r_hit = Math.sqrt(rx * rx + ry * ry);
    if (r_hit <= R_wafer) {
      const tc = wc * t;
      points.push({ x: rx * Math.cos(tc) - ry * Math.sin(tc),
                    y: rx * Math.sin(tc) + ry * Math.cos(tc) });
      data.push({ t, r: r_hit });
    } else {
      data.push({ t, r: null });
    }
  }
  return { data, points, params: { ...o, R_wafer } };
}

module.exports = { SYS_CONFIG, DEFAULTS, getSweepPos, generateEpdData };
