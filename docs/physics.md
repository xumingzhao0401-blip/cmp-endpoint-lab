# Signal forward model — physics

## Geometry (ported, not modelled)

Laser window fixed at pad radius `R_epd` (default 190 mm), rotating with the
platen at `ωp`; wafer centre offset `e_w(t)` sweeps at 0.1 Hz (linear
triangle or sine). Sampled radius:

```
r(t) = |R_epd · e^{iωp·t} − e_w(t)|,   hit iff r(t) ≤ R_wafer
```

`r(t)` is the signal model's input: the signal is **not** a whole-wafer area
average, it is the film stack sampled along this trajectory — closer to a
real ISRM tool. Consequence (smoke test): only ~26% of samples hit the wafer,
arriving in per-revolution clusters.

## Removal and clearance

Linear radial removal-rate profile, parameterised by non-uniformity:

```
NU = (RR_center − RR_edge) / RR_mean,   RR(r) = RR_c + (RR_e − RR_c)·r/R_wafer
h(r,t) = h0 − RR(r)·t,                  t_c(r) = h0 / RR(r)
```

## Signal (hybrid two-stage, settled 2026-12-06)

Per sample `(t, r)`, with `t_c = t_c(r)`:

```
t < t_c:   S = R_W                                  (opaque W, constant)
t ≥ t_c:   h_ox = h_ox0 − RR_ox·(t − t_c),
           S = R̄ + A·cos(4π·n·h_ox/λ + φ)          (oxide interference)
Sel = RR_W / RR_ox,   λ = 670 nm,   one fringe per 243.7 nm oxide removed
```

The step is smeared because `t_c(r)` spans `[t_center, t_edge]`; total step
height `ΔS` is unchanged, peak slope `≈ ΔS/w` collapses as `w` grows. That
is the whole failure mechanism of derivative/window methods, in one line.

## Ground truth (proposed, pending confirmation)

```
t_edge = t_c(R_wafer)   # slowest radius clears last
```

Estimator: `t_edge ≈ t50 + k·w`, with `k` fixed by the clearance fraction
(95% → k ≈ 1.645 for normal t_c) and calibrated by Monte Carlo.

## Falsifiable predictions (for the paper)

1. **High selectivity ⇒ flat tail.** Sel ≥ 100 (RR_ox ≤ ~2.5 nm/min at
   RR_W = 250) gives a fringe period ≥ ~5,850 s — no oscillation is visible
   inside a real polish; the tail must be a plateau. If a high-Sel slurry
   shows tail oscillation, the model is wrong.
2. **Visible fringes need low Sel.** RR_ox = 100–200 nm/min ⇒ period
   73–146 s ⇒ 1+ full fringes in the tail; that means Sel of single digits
   to teens at RR_W ≈ 250 nm/min. A clearly oscillating tail therefore
   *measures* a near-non-selective slurry.
3. **Fringe onset is an independent "W is gone" witness.** Detecting the
   onset (detrended zero-crossing / envelope jump) is a last-resort trigger
   when the step fit misses — but it must report the over-polish time
   already incurred, never pretend to equal the main trigger.
4. **dt-insensitivity.** With the transition 10–20 s wide, 5/10/20 ms
   sampling puts 500–4,000 points in the transition; benchmark conclusions
   must not depend on dt.

## Parameters (defaults in sim/signal.js)

| Param | Default | Meaning / source |
|---|---|---|
| h0W | 500 nm | initial W thickness |
| RR_W mean | 250 nm/min | mean W removal rate |
| NU | 0.30 | centre–edge non-uniformity (benchmark 0–0.40) |
| Sel | 50 | RR_W/RR_ox; ≥100 ⇒ flat tail |
| λ | 670 nm | ISRM laser (US6429130B1) |
| dt | 10 ms | suspected real interval (5/10/20 switchable) |
| noise σ | 0.005 | white-noise placeholder — real noise is per-revolution clustered; remodel from a real log file |
| drift | 0 | linear baseline drift / min |

## Known limits (honest list)

- No real machine data yet: reflectance levels (R_W, R̄, A) are arbitrary
  units; the step *shape* and fringe *period* are the robust outputs, the
  absolute tail level depends on oxide phase (h_ox0).
- Pattern-density correction to R_W is a placeholder (0); real patterned
  wafers need it.
- Noise is white in v0.1; the smoke test shows samples cluster per
  revolution, so the noise model is the first thing a real log file fixes.
