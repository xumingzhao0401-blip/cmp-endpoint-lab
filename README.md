# CMP Endpoint Lab — abnormal tungsten endpoint signals

Paper-oriented project: why the optical endpoint of tungsten CMP loses its
knee when centre–edge removal-rate non-uniformity (NU) smears the transition,
and what algorithm still catches it. Built from an audit of the old repo
[`CMP-Kinematics-Simulation-System`](https://github.com/xumingzhao0401-blip/CMP-Kinematics-Simulation-System),
whose EPD module simulated **where** the laser samples, not **what** it sees
(no reflectance, no thickness, no signal anywhere in the code). The signal
layer here is new; the geometry layer is ported from the old repo.

## The failure mode

The recipe judges the endpoint on the per-revolution **Average** trace with a
rectangular window (fixed logic window: enter through one edge, exit through
another — e.g. left-in / bottom-out counts as the knee). When centre–edge NU
is large, different radii clear at very different times, the raw scatter in the
falling region spreads into a waterfall, and the Average curve's slope becomes
so gradual that it can only exit the window through the **right** edge (flat
pass-through). The endpoint call never fires and the tool polishes to the
recipe's **maxTime** limit.

Reproduced in the interactive visualization (default window: left edge 55 s,
width 30 s, bottom 0.34, left-in/bottom-out, selectivity Sel = 50):

| Case (centre/edge RR, nm/min) | Average trace | Window verdict |
|---|---|---|
| Uniform 400/400 | sharp fall | left-in/bottom-out at 83.3 s ✓ |
| Centre-fast 500/300 | smeared fall | left-in/**right-out** (v = 0.37 at exit) ✗ → maxTime |
| Edge-extreme 550/220 | smeared fall | left-in/**right-out** (v = 0.41) ✗ → maxTime |
| Edge-fast 300/500 | smeared fall | left-in/**right-out** (v = 0.51) ✗ → maxTime |

Widening the window to 40 s rescues the centre-fast case (bottom-out at
91.7 s): window width must match the NU-broadened transition width. The
window bottom also cannot sit at the oxide level (~0.28) — the Ti/TiN barrier
plateau (~0.50) splits the fall into two stages and even the uniform case
cannot fall through within 30 s.

Monte Carlo (`benchmark/montecarlo.js`, `docs/montecarlo-results.md`) maps
this properly: at the default 30 s width detection collapses at a sharp
cliff, NU ≈ 0.27 (100% at 0.26, 45% at 0.27, 0% at 0.28; only 4 of 406
NU × width cells are intermediate — the miss is deterministic, not a
gradient), and the cliff moves to larger NU as the box widens (≥ 0.80 at
60 s). The Luxtron-style sliding slope window (step-scaled half-height)
detects at 100% up to NU = 0.75 — it keys on the initial fall slope, which
NU barely degrades — but its endpoint times increasingly early (−53 s vs
t_edge at NU = 0.8), because validation tracks the fast radii. Detection
and timing rank the methods in opposite orders; both are reported against
t_edge throughout.

## What's in here

| Path | What it is |
|---|---|
| `visualization/cmp-endpoint-visual.html` | Interactive single-file simulation — **live at https://xumingzhao0401-blip.github.io/cmp-endpoint-lab/visualization/cmp-endpoint-visual.html** : 3D tool view (wafer face-down on the pad, laser through the pad window), cross-section film profile with history ghosts, raw scatter trace + per-revolution Average/Early/Late curves, rectangular-window judgment, video-style scrubbing. Open in a browser (Three.js from CDN; 2D views work offline). |
| `visualization/算法说明.md` | Model and algorithm notes for the visualization (Chinese): film stack, initiation-stage climb, sampling pipeline, detection, window judgment, verification numbers. |
| `sim/geometry.js` | Ported sweep geometry from the old repo (window at pad radius 190 mm, wafer centre sweep), pure functions. |
| `sim/signal.js` | Unified four-stage signal kernel (initiation climb → W plateau → Ti/TiN barrier → oxide interference), identical physics to the visualization; `model:'two-stage'` keeps the old hard-jump model as an ablation baseline. |
| `sim/window.js` | Per-revolution Average/Early/Late aggregation + fixed logic-window judgment, ported from the visualization. |
| `sim/slope-window.js` | Sliding slope window (Luxtron OptiView style, US6780086B2): chained rectangle, Up/Down/Side exit classification, 3-window validation. Header documents the amplitude-scaling ambiguity and the endpoint definition. |
| `benchmark/smoke.js` | 18 sanity/regression checks (`node benchmark/smoke.js`, no dependencies), including the window-miss reproduction and the two-stage ablation contrast. |
| `benchmark/montecarlo.js` | NU × box-width detection-rate heatmap + sliding-slope-window comparison (`node benchmark/montecarlo.js`, ~10 s); writes `montecarlo-data.json`, `montecarlo-*.csv`, `montecarlo-figures.html` (self-contained SVG). |
| `docs/montecarlo-results.md` | Monte Carlo results: cliff-vs-width map, slope-window detection/timing asymmetry, graded conclusions, caveats. |
| `docs/physics.md` | Equations, parameter table, falsifiable predictions. |
| `docs/project-notes.md` | Project record: old-repo audit, model decisions, version-by-version verification (Chinese). |
| `docs/window-method-report.md` | Literature/patent research on the rectangular endpoint-window method: Luxtron sliding slope window (US6780086B2) vs Applied fixed logic window (US20230415302), parameters, vendors, what remains unverified. |

## Model essentials (settled)

- Process: tungsten CMP; laser **670 nm red** (ISRM-style, through the pad
  window). Sampling only while the window is under the wafer (10 ms hits,
  ~26% duty cycle — samples arrive in per-revolution clusters with gaps).
- Film stack: W (reflectance 0.72) → Ti/TiN barrier (0.50, ~30 nm) → oxide
  (~0.28 + interference). Non-uniform clearance makes the falling scatter a
  continuous waterfall, not two clusters (cf. Cui et al., *ECS J. Solid State
  Sci. Technol.* 6(9) P633, 2017).
- Initiation stage: rough W grains scatter the laser, so the trace climbs
  before it plateaus (Xu et al., *ECS J. Solid State Sci. Technol.* 5(6) P361,
  2016). Baseline is taken on the plateau, after the climb.
- Selectivity `Sel = RR_W / RR_ox` and NU are first-level parameters. Default
  Sel = 50 (W slurry barely touches oxide, flat tail); low Sel is the
  exception that produces interference fringes.
- Per-revolution aggregation: **Average** (mean), **Early** (minimum — fastest
  radius), **Late** (maximum — slowest radius), then a causal 5/10-point
  moving average, as on the tool.
- Ground truth `t_edge` = clearance time of the slowest radius. The
  algorithm's job is to predict `t_edge`, not to fit the midpoint t50 —
  stopping at t50 leaves the slow radius still covered in W.
- Scope: blanket (unpatterned) wafer, fixed-pressure recipe, global
  Average-trace window — no RTPC radial closed-loop control. Pattern
  density, dishing/erosion and zone-pressure feedback are out of scope
  (see `docs/physics.md`).

## Roadmap

- Radial-partition judgment (per-radius clearance estimate vs global
  Average window) and a hybrid arm/fire criterion (slope validation arms,
  tail-sensitive criterion fires) — the two candidates the Monte Carlo
  timing asymmetry points to.
- Monte Carlo axes not yet swept: midpoint RR, SNR/noise structure
  (per-revolution clustered), drift; threshold-on-Late with per-case box
  placement; clearance-fraction fitting.
- Hand-drawn curve entry (sketch → physical parameters, with reachability
  checks).
- Literature trace digitization for external validation.
- Sliding slope window (Luxtron-style) in the visualization, side by side
  with the fixed logic window.

## Run

```
node benchmark/smoke.js       # 18 checks, ~0.5 s, no dependencies
node benchmark/montecarlo.js  # NU × width heatmap + slope comparison, ~10 s
# visualization: open visualization/cmp-endpoint-visual.html in a browser
```

## License

MIT
