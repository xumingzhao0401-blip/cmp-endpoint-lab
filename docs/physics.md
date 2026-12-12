# Signal forward model — physics

One kernel, three consumers: the visualization
(`visualization/cmp-endpoint-visual.html`), `sim/signal.js` +
`sim/window.js`, and the benchmark. (Until 2026-12-12 the sim library held a
simplified two-stage model while the visualization ran the four-stage one;
they are now unified, with the two-stage model kept as an ablation.)

## Scope and assumptions (read first)

- **Blanket wafer.** No pattern density, no dishing/erosion. On a patterned
  wafer the mm-scale laser spot averages W plugs and oxide, and the tail
  level shifts with pattern density — out of scope here.
- **Fixed-pressure recipe, global Average-trace window.** No RTPC-style
  radial closed-loop zone-pressure control flattening NU during the polish.
  The failure studied here is the traditional global-window scenario
  (older low-k/W tools); tools with radial-zone traces (e.g. the radial
  sorting of US6632124B2) or RTPC feedback attack the same NU differently
  and are a comparison direction, not the modelled baseline.
- Reflectance levels are arbitrary units until a real log file calibrates
  the scale; step *shape*, timing and fringe *period* are the robust
  outputs.

## Geometry (ported, not modelled)

Laser window fixed at pad radius `R_epd` (default 190 mm), rotating with the
platen at `ωp`; wafer centre offset `e_w(t)` sweeps at 0.1 Hz (sine in the
visualization kinematics, linear triangle in the old-repo preset). Sampled
radius:

```
r(t) = |R_epd · e^{iωp·t} − e_w(t)|,   hit iff r(t) ≤ R_wafer
```

`r(t)` is the signal model's input: the signal is **not** a whole-wafer area
average, it is the film stack sampled along this trajectory — closer to a
real ISRM tool. Only ~26% of samples hit the wafer, arriving in
per-revolution clusters. Kinematics defaults: `sim/signal.js` and the
visualization use platen 93 rpm + sine sweep (~16.5 hits/rev at 10 ms);
`sim/geometry.js` defaults remain the old-repo preset, 60/40 rpm + linear
sweep (~26 hits/rev). Same sweep centre/amplitude (190 ± 30 mm) either way.

## Removal and clearance

Quadratic radial removal-rate profile (flat at centre), parameterised by
centre/edge rates:

```
RR(r) = RR_e + (RR_c − RR_e)·(1 − (r/R_wafer)²)
NU = (RR_c − RR_e) / RR_mid,   RR_mid = (RR_c + RR_e)/2
t_cW(r) = h0W / RR(r)                       (W gone)
t_cB(r) = t_cW(r) + h_B / (f_B · RR(r))     (barrier gone, oxide exposed)
```

`RR_mid` is the centre–edge **midpoint mean**, used only to define NU; it is
not the area-weighted wafer-mean removal rate (for a linear profile that
would be `RR_c/3 + 2·RR_e/3`). Do not use `RR_mid` for total-removal
accounting.

## Signal (four-stage, unified 2026-12-12)

Per sample `(t, r)`, remaining thicknesses `h_W, h_B, h_ox` from the rates
above (oxide thins at the **local** rate `RR(r)/Sel` after `t_cB`):

```
h_W ≥ 50 nm:        S = R_W = 0.72, reduced by initiation scatter (below)
0 < h_W < 50 nm:    S = R_B + (R_W − R_B)·h_W/50        (translucent W)
h_W = 0, h_B > 0:   S = R_ox + (R_B − R_ox)·h_B/h_B0    (barrier, R_B = 0.50)
h_B = 0:            S = R_ox = 0.42 + 0.22·cos(4π·n·h_ox/λ)
λ = 670 nm,  n = 1.456 (SiO2, Malitson)  ⇒  one fringe per 230.1 nm oxide
Sel = RR_W / RR_ox
```

- **Initiation climb.** Rough W grains scatter the laser; specular
  reflectance is multiplied by the Bennett–Porteus factor
  `exp(−(4πσ/λ)²)`, with roughness `σ` decaying exponentially in removed
  thickness (grain presets: σ0 = 20/30/45 nm, D = 100/150/250 nm). The trace
  climbs from ~0.52 to the ~0.71 plateau before any clearance
  (Xu et al. 2016). Baseline must be taken on the plateau, after the climb.
- **50 nm translucent width** is an *equivalent* optical transition
  thickness (local height/grain variation included); the W skin depth at
  670 nm itself is ~15–20 nm.
- **Barrier plateau** (Ti/TiN, 30 nm, RR = 0.5·RR_W — both assumptions
  awaiting calibration) splits the fall into two stages. This is
  load-bearing: the two-stage ablation (hard jump 0.60 → oxide) does **not**
  reproduce the window miss (smoke check 6), the four-stage model does.
  Non-uniform W/barrier clearance is documented in Cui et al. 2017.
- The step is smeared because `t_cW(r)` spans the centre–edge clearance
  interval; peak slope collapses as NU widens it. That is the whole failure
  mechanism of fixed-window methods, in one line.

## Tool-side processing (`sim/window.js`)

Per platen revolution: **Average** (mean), **Early** (min), **Late** (max)
of that rev's samples, then a causal moving average (previous 5/10 points).
The recipe's fixed logic window (box + chosen entry/exit edges,
US20230415302 style) is judged on one of these curves, default Average,
left-in/bottom-out. Large NU ⇒ Average exits right ⇒ miss ⇒ maxTime.

## Ground truth

```
t_edge = max(t_cW(0), t_cW(R_wafer))   # slowest radius clears last
```

(RR(r) is monotonic, so the slowest radius is an end: edge when
centre-fast, centre when edge-fast.) The algorithm's job is to predict
`t_edge`, not fit the midpoint t50 — stopping at t50 leaves the slow radius
still covered in W. Estimator family: `t_edge ≈ t50 + k·w`, `k` calibrated
by Monte Carlo against the clearance fraction.

## Falsifiable predictions (for the paper)

1. **Default selectivity ⇒ flat tail.** Sel = 50 at RR_W ≈ 400 nm/min gives
   RR_ox ≈ 8 nm/min and a fringe period ≈ 1,726 s — no oscillation inside a
   real polish; the tail must be a plateau. A clearly oscillating tail at
   nominal Sel = 50 would falsify the selectivity or the model.
2. **Visible fringes need low Sel.** RR_ox = 100–200 nm/min ⇒ period
   69–138 s ⇒ 1+ full fringes in the tail; at RR_W ≈ 400 nm/min that means
   Sel ≈ 2–4. An oscillating tail therefore *measures* a near-non-selective
   slurry.
3. **Fringe onset is an independent "W is gone" witness.** Detecting the
   onset (detrended zero-crossing / envelope jump) is a last-resort trigger
   when the window misses — but it must report the over-polish time already
   incurred, never pretend to equal the main trigger.
4. **dt-insensitivity.** With the transition tens of seconds wide, 5/10/20 ms
   sampling puts hundreds of points in the transition; benchmark conclusions
   must not depend on dt.

## Parameters (defaults in sim/signal.js = README case)

| Param | Default | Meaning / source |
|---|---|---|
| model | full | four-stage; `two-stage` = ablation |
| h0W | 500 nm | initial W thickness |
| RR_c / RR_e | 500 / 300 nm/min | centre/edge W removal rate (NU = 0.50) |
| h_B / R_B / f_B | 30 nm / 0.50 / 0.5 | barrier thickness / reflectance / RR fraction (assumptions) |
| R_W | 0.72 | W plateau reflectance |
| Sel | 50 | RR_W/RR_ox; flat tail (prediction 1) |
| grain | medium | σ0 = 30 nm, D = 150 nm initiation climb |
| λ / n | 670 nm / 1.456 | ISRM laser / SiO2 index (Malitson) |
| dt | 10 ms | suspected real interval (5/10/20 switchable) |
| noise σ | 0.006 | white-noise placeholder — real noise is per-revolution clustered; remodel from a real log file |
| platen | 93 rpm, sine sweep | visualization kinematics; old-repo preset 60/40 rpm, linear |

## Known limits (honest list)

- No real machine data yet: reflectance levels are arbitrary units; the
  absolute tail level depends on oxide phase (h_ox0).
- Barrier thickness/reflectance/rate and grain presets are uncalibrated
  assumptions; the window-miss verdict is robust to them within reason,
  exact exit values are not.
- Noise is white; samples cluster per revolution, so the noise model is the
  first thing a real log file fixes.
- Window finite size (sampling-radius smearing across the plug) not modelled;
  sampling is at the window-centre radius.
