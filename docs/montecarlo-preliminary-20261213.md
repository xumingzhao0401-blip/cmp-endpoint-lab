# Monte Carlo preliminary sweep — miss rate vs NU (2026-12-13, local draft, not pushed)

> **Superseded** by `docs/montecarlo-results.md` (NU × width heatmap +
> sliding-slope-window comparison, `benchmark/montecarlo.js`). Kept for
> provenance: its two anchor results are reproduced exactly by the formal
> benchmark. Do not cite numbers from this draft.

Setup: unified four-stage kernel (`sim/signal.js`) + fixed logic window
(`sim/window.js`, DEFAULT_BOX: t0=55 s, width=30 s, bottom=0.34,
left-in/bottom-out on Average). Midpoint RR held at 400 nm/min,
NU=(RRc−RRe)/400, Sel=50, default noise sigma=0.006, 10–20 seeds per point.

## Result 1 — sharp cliff, not a gradual miss rate
| NU | RRc/RRe (nm/min) | Average window |
|---|---|---|
| 0.00–0.26 | 400/400 … 452/348 | bottom-out, 10/10 seeds |
| 0.28 | 456/344 | right-out, 0/10 (exit v≈0.34, borderline) |
| 0.30–0.80 | 460/340 … 560/240 | right-out, 0/20 |

The fixed 30 s box tolerates NU up to ≈0.26; beyond that the miss is
deterministic (seed/noise does not rescue it). Noise only matters at the
cliff: at NU=0.25, sigma 0.006→20/20 ok, 0.02→18/20, 0.05→9/20.

## Result 2 — width rescue threshold at NU=0.5 (500/300)
Box width 30/35/36 s → 0/10; width ≥37 s → bottom-out 10/10 at ≈91.8 s.
So the rescue width is ≈37 s, not just "wider is better" — a falsifiable
number: required width ≈ transition width set by NU.

## Caveats
- Midpoint RR fixed; cliff position will move with absolute RR, h0W and box t0.
- Noise is white per-sample placeholder (real noise likely per-rev clustered).
- Late-curve comparison used a fixed t0=85 s box, unfair across NU — redo
  with per-case box placement before claiming Late superiority.
- Next: sweep (NU × width) heatmap + sliding-slope window comparison;
  that is the paper's main figure candidate.
