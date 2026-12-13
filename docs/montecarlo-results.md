# Monte Carlo results — NU × box-width heatmap + sliding-slope-window comparison

Formalizes and supersedes the preliminary sweep
(`docs/montecarlo-preliminary-20261213.md`). Regenerate everything with
`node benchmark/montecarlo.js` (~10 s, no dependencies); figures in
`benchmark/montecarlo-figures.html`, data in `benchmark/montecarlo-data.json`
and `benchmark/montecarlo-*.csv`.

## Setup

| Parameter | Value |
|---|---|
| Kernel | unified four-stage (`sim/signal.js`), blanket wafer, no RTPC |
| Midpoint RR | 400 nm/min held fixed; NU = (RRc − RRe)/400, centre-fast |
| Sel | 50 (flat oxide tail) |
| Noise | σ = 0.006 per sample, white (placeholder — see caveats) |
| Judged curve | per-revolution Average, maN = 5 trailing |
| Fixed window | t0 = 55 s, top 0.78, height 0.44 (bottom 0.34), left-in/bottom-out; width swept 20–60 s |
| Slope window | Δt = 1.5 s, h/2 = 5% of amplitude, validate 3 consecutive Down, endpoint = validated + 15 s, stabilise 30 s (`sim/slope-window.js`) |
| Grid | NU 0.00–0.80 (step 0.05; 0.01 across 0.20–0.35) × 14 widths × 20 seeds, same seed set in every cell (paired) |
| Ground truth | t_edge = slowest-radius W clearance (75.0 s at NU = 0 → 125.0 s at NU = 0.8) |
| Timing error | endpoint time − t_edge, median over detected seeds |

**Anchor reconciliation with the preliminary sweep — exact.** Width 30 s:
NU = 0.26 → 100% (prelim 10/10), NU = 0.28 → 0% (prelim 0/10). NU = 0.50:
width 36 s → 0% (prelim 0/10), width 37 s → 100% (prelim 10/10). The cliff
centre at 30 s width is NU ≈ 0.27 (NU = 0.27 itself: 45% of seeds).

## Result 1 — the cliff moves with box width; detection is near-binary

Only **4 of 406 cells** have an intermediate detection rate (0.27/30 s: 45%;
0.35/32 s: 90%; 0.65/45 s: 35%; 0.75/55 s: 35%). Everywhere else detection
is 0% or 100% across 20 seeds: at σ = 0.006 the miss is deterministic, and
noise only matters in a razor-thin band at the cliff edge. "Miss rate vs
NU" is therefore a cliff location, not a gradient — the heatmap's job is to
map where the cliff sits as a function of width.

Cliff NU (largest NU with ≥ 50% detection) vs width:

| width (s) | 20 | 25 | 30 | 32–34 | 35 | 36 | 37–38 | 40 | 45 | 50 | 55 | 60 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| cliff NU | — | — | 0.26 | 0.35 | 0.40 | 0.45 | 0.50 | 0.55 | 0.60 | 0.65 | 0.70 | ≥0.80 |

Minimum width for 100% detection: 30 s up to NU = 0.26; 32 s (0.27–0.34);
34 s (0.35); 35 s (0.40); 36 s (0.45); 37 s (0.50); 40 s (0.55); 45 s
(0.60); 50 s (0.65); 55 s (0.70); 60 s (0.75–0.80). Required width grows
slowly at first (~2 s per +0.1 NU below NU = 0.5) then accelerates
(~9 s per +0.1 NU above 0.5), because t_edge grows hyperbolically with NU
while the box left edge stays at 55 s.

Two boundary facts worth stating plainly:

- **Width ≤ 25 s never fires at any NU, including uniform** (0% at NU = 0):
  the box closes at 75–80 s before the Average trace reaches the 0.34
  bottom — the Ti/TiN barrier plateau stretches the fall. A too-narrow box
  is dead on arrival, not merely NU-sensitive.
- **Width 60 s fires at every NU in the sweep** (100% at NU = 0.8). Widening
  does rescue detection across the whole range — at the price of timing
  (Result 3) and of knowing NU in advance to pick the width.

## Result 2 — sliding slope window: detection survives far past the cliff, timing does not

With half-height scaled to the W→oxide step (amplitude 0.30, h/2 = 0.015),
the slope window validates Down at **100% of seeds for NU = 0–0.75 and 85%
at NU = 0.80** — it detects across the entire range where the fixed 30 s
window is blind (NU ≥ 0.28). The mechanism: the steepest part of the
Average fall (fast radii clearing through the translucent gradient) barely
degrades with NU — max 1.5 s drop is 0.042 uniform vs 0.034 at NU = 0.8 —
because NU stretches the fall's tail, not its initial slope. The fixed
window fails on the tail (must reach the box bottom in time); the slope
window only needs the initial slope.

It is not immune: at NU = 0.8 the fall slope hovers near the
h/2/Δt = 0.01 /s threshold, Down windows alternate with Side windows, and
the 3-consecutive validation run is interrupted in 15% of seeds. The slope
window moves the cliff from NU ≈ 0.27 to NU ≳ 0.8; it does not abolish it.

**Amplitude scaling is decisive** (the patent does not define "full signal
amplitude" — see `sim/slope-window.js` header):

- amplitude 1.00 (sensor full scale, h/2 = 0.050): **0% at every NU** —
  the steepest Average drop (0.042) never crosses the half-height. Literal
  parameter transplant from the friction-signal patent is a dead detector
  on this optical trace.
- amplitude 0.60 (h/2 = 0.030): erratic, non-monotonic (20% at NU = 0,
  95% at NU = 0.20, 0% beyond NU = 0.25) — the marginal regime where the
  threshold sits inside the slope distribution and window chaining phase
  decides. Do not operate here.
- amplitude 0.30 (step-scaled, h/2 = 0.015): the robust regime above.

**Timing is the slope window's failure.** Median Down-validation time
*decreases* with NU (71.0 s at NU = 0 → 56.7 s at NU = 0.8) while t_edge
increases (75 → 125 s): validation tracks the fast radii. Median timing
error (endpoint = validated + 15 s patent wait): +11.0 s (NU = 0),
−3.5 s (0.25), −19.3 s (0.50), −53.3 s (0.80). The slope-end definition
(validated Down run followed by 3 Side windows) is no better: +14.8 / −1.1 /
−23.6 / −55.1 s — the Average fall's slope drops below threshold long
before the slowest radius clears, because the tail is exactly what NU
smears. A fixed dt wait cannot fix a bias that grows ~65 s across the NU
range; compensating it requires knowing NU, which is the quantity the
endpoint call is supposed to be robust against.

## Result 3 — detection ≠ timing, for every method

Median timing error (s) at selected NU, detected seeds only:

| NU | fixed 30 s | fixed best width (oracle) | slope, validated + 15 s | slope-end |
|---|---|---|---|---|
| 0.00 | +8.4 (100%) | +8.4 (30 s) | +11.0 (100%) | +14.8 |
| 0.25 | −1.1 (100%) | −1.1 (30 s) | −3.5 (100%) | −1.1 |
| 0.50 | miss (0%) | −8.3 (37 s) | −19.3 (100%) | −23.6 |
| 0.80 | miss (0%) | −11.6 (60 s) | −53.3 (85%) | −55.1 |

Even the oracle-width fixed window (width chosen per NU with knowledge of
NU — not available to a recipe) times early at high NU, because bottom-out
fires when the Average crosses 0.34, before the slowest radius clears.
Ranking by detection alone inverts the timing ranking. Any algorithm
claim for this failure mode must report both, against t_edge.

## Conclusions, graded

- **Established (in-model):** fixed-window miss is a deterministic cliff
  (4/406 intermediate cells); cliff NU moves monotonically with width
  (0.26 @ 30 s → ≥0.80 @ 60 s); width ≤ 25 s is dead even uniform;
  step-scaled slope window detects to NU = 0.75 at 100% but its endpoint
  bias grows to −53 s at NU = 0.8 under both timing definitions;
  full-scale amplitude scaling never fires.
- **Inference:** the slope window's detection robustness comes from keying
  on the initial fall slope (fast radii), which NU barely degrades, while
  the fixed window keys on fall completion (slow radii), which NU destroys
  — the same asymmetry makes slope timing track the wrong radius. A hybrid
  (slope validation to arm, tail-sensitive criterion to fire) is the
  natural next candidate, as is radial-partition judgment.
- **Unverified:** everything here is one kernel, one Sel (50), one grain
  preset, white noise, midpoint RR fixed. No real tool trace has been fit.

## Caveats (preliminary-sweep caveats re-examined)

- **Midpoint RR fixed at 400 nm/min** — still applies. Cliff NU will move
  with absolute RR, h0W and box t0; the heatmap is a slice, not a surface.
  Sweeping midpoint RR is the obvious next axis.
- **White per-sample noise** — still a placeholder; real noise is likely
  per-revolution clustered. Given detection is near-binary at σ = 0.006,
  clustered noise mainly threatens the cliff-edge band and slope-window
  validation runs; quantify before claiming seed-level rates.
- **Late-curve comparison** — still not done fairly (preliminary used a
  fixed t0 = 85 s box across NU). Not part of this run; do not claim Late
  superiority or inferiority from existing numbers.
- **Slope-window amplitude** — primary config assumes h scaled to the
  transition step. If the real OptiView scaled to full scale, the
  historical detector would behave like the amplitude-1.00 row (dead on
  this trace) unless its friction signal's step was a larger fraction of
  full scale than our reflectance step is.
- **Best-width line is an oracle** (uses NU). It bounds what width tuning
  can do; it is not a recipe.
- dt wait (15 s), stabilise (30 s), maN (5), duration cap (180 s) are
  patent/recipe defaults, not optimised; slope timing numbers are
  conditional on them.
