# CMP “Endpoint Window” Method — Rectangular Software Window on the Signal-vs-Time Trace

## Summary

**There are two distinct, documented versions of this method — do not conflate them:**

1. **The sliding slope window (Luxtron OptiView 9300, documented 2001–2004, US6780086B2).** A small rectangle *slides along* the trace. The signal always **enters at the midpoint of the left edge**; which edge it **exits** through classifies the local slope: **top = Up/rising, bottom = Down/falling, right = Side/flat**. A run of consecutive Up (or Down) windows validates a slope; an Up→(Side)→Down sequence is a peak/inflection. This is the classic “window in / window out” logic, and it is the only source found giving concrete numeric parameters (Δt = 1.5 s, half-height = 5% of full amplitude).
2. **The fixed “logic window” / boundary-crossing window (Applied Materials, US20230415302 / WO2023/249678, filed 2023).** The operator draws a **fixed box at a chosen position in time** on overlaid test traces (time range × signal-value range) and selects **one entry edge and one exit edge** from a preset set (e.g. left-in/bottom-out, left-in/right-out, top-in/right-out, bottom-in/right-out). The endpoint is called when the live trace satisfies that entry→exit pair, typically as a **sequence of 2–3 windows** in order. This matches the mission's description most literally (“a rectangular box placed on the trace; endpoint judged by entering and exiting”).

**Confidence:** High for (1) and (2) — both are verbatim from the patents cited. **No official Applied Materials Reflexion/ISRM operator manual or Ebara manual was found in the public web** describing this software window, and no W-CMP- or oxide-specific window dimensions were found; those gaps are listed under “Could not verify”. The method is signal-agnostic (friction/motor current, acoustic, optical, eddy current) — the same box logic is applied to whatever trace the sensor produces.

---

## 1. How the method works / in-out logic

### 1A. Sliding slope window — Luxtron OptiView 9300 (US6780086B2)

- The trace is a signal vs. time, e.g. friction FR (motor current) vs. time. At any time *t* the slope is analysed with a rectangular window 410 whose sides are parallel to the Time and signal axes.
- **Entry (fixed):** the signal enters the window at a point P **in the middle of the window's left boundary**.
- **Exit (the classifier):**
  - **Exits through the top boundary → “Up window”** — signal rising, slope positive.
  - **Exits through the bottom boundary → “Down window”** — signal falling, slope negative.
  - **Exits through the right boundary → “Side window”** — signal neither rising nor falling (flat / slope ≈ 0; small positive/negative slopes are treated as zero).
- **Chaining:** each subsequent window begins where the signal left the previous one — the midpoint of its left boundary is placed at the previous exit point (P1, P2, …). So the box is *not* fixed in time; it walks along the trace.
- **How this captures the inflection/step:** a single exit is noisy, so a slope is only *validated* after a predetermined, programmable number of consecutive same-type windows (e.g. three Up windows after a Side window). Higher-level shapes are built from the sequence:
  - **Slope Start mode:** slope detected immediately on N Up (or Down) windows.
  - **Slope End mode:** slope detected on N Up windows immediately followed by N Side windows.
  - **Peak:** Up window, immediately followed by 0–2 Side windows, immediately followed by a Down window.
  - **Valley:** Down window, 0–2 Side windows, Up window.
- **Endpoint sequence in the patent's W-plug example:** (1) detect rising friction, (2) detect falling friction, (3) wait a predetermined time *dt*, (4) declare endpoint. Stopping at the fall (rather than waiting for the signal to level off on oxide) removed 25–30 nm less SiO₂ than the prior-art level-off stop.

> Source: US6780086B2, Fortin & Wu, “Determining an endpoint in a polishing process”, granted 24 Aug 2004, esp. description of Figs. 7A–7C, 8–10. https://patents.google.com/patent/US6780086B2/en — read 2026-12-11 (index/open).

### 1B. Fixed logic window — Applied Materials “window logic” (US20230415302)

- The “logic window” is “a selection of two respective ranges along two respective axes: an axis representative of time and an axis of the parameter being monitored, e.g. signal strength”, displayed graphically as a rectangle/box.
- **Entry/exit (freely selectable pair, not fixed to the left edge):** a “boundary crossing logic function” is “a selection of two boundaries of the logic window, i.e. two sides of the rectangular box: one each for entry and exit of the signal.” Examples given in the patent:
  - entry top / exit right
  - entry left / exit top
  - entry left / exit bottom
  - entry left / exit right
  - entry bottom / exit right
  - Fig. 4 shows seven examples, including entry bottom / exit top.
- **Worked examples (Fig. 2, acoustic PSD vs. time, 0–120 s trace):**
  - Window 200 (asperity planarisation, signal falling): **enters from the left, exits from the bottom**.
  - Window 210 (bulk removal, signal ~constant): **enters from the left, exits from the right**.
  - Window 220 (underlying layer exposed): **enters from the bottom, exits from the right**. “Determining when the signal enters the third region, or alternatively exits the second region, can provide a determination as to when the monitored polishing process has reached an end point.”
- **How this captures the inflection/step:** the box is placed *around the expected transition* in the overlaid test traces; the entry→exit pair encodes the *shape* of the transition (falling through the floor = bottom exit; rising through the ceiling = top exit; passing through unchanged = right exit; entering from below = bottom entry). A trace that merely drifts inside the box without the prescribed exit does **not** trigger. The controller evaluates the windows **in sequence**; endpoint is based on satisfying the selected function(s), and in one embodiment only after the first criterion is met in a first time window *and* the second in a second time window, for a plurality of consecutive substrates.
- **Setup workflow:** polish several test substrates, overlay their traces on one graph, draw the box(es) where the transition sits, pick the entry/exit pair per box (or let the controller recommend the pair satisfied by the largest number of test signals), optionally let the controller shrink the box while the same number/percentage of test traces still satisfy the logic.

> Source: US20230415302 (Geissler & Cherian, Applied Materials), “Window logic for control of polishing process”, publ. 28 Dec 2023. https://patents.justia.com/patent/20230415302 ; WO2023/249678 https://patentscope.wipo.int/search/en/WO2023249678 — read 2026-12-11.

### 1C. Related use — deflection-point / exit-mode window (Applied, US11850699)

- A “window logic” analyses a sequence of characterising values (e.g. eddy-current-derived polishing rate) in a **running time window**; the **exit mode** is chosen from the layer stack: if the underlying layer polishes faster (r2 > r1) there will be a slope *increase* at the transition, so a **bottom exit mode** is chosen; if r2 ≤ r1 there will be a slope *decrease*, so a **right exit mode** is chosen. One criterion may be “a window logic having a bottom exit mode” and another “a window logic having a right side exit mode”. Parameters mentioned: “a time window and a height window”.
- This is a *running* (sliding) window on a derived rate trace, used to switch control algorithms when an underlying conductive layer is exposed — related but not identical to the fixed-box endpoint logic above.

> Source: US11850699, “Switching control algorithms on detection of exposure of underlying layer during polishing”, granted 26 Dec 2023, Applied Materials. https://patents.justia.com/patent/11850699 — read 2026-12-11 (index).

---

## 2. Settable parameters

### Parameter table

| Parameter | Luxtron OptiView 9300 sliding window (US6780086B2) | Applied fixed logic window (US20230415302) |
|---|---|---|
| **Rectangle height (signal-value range)** | Half-height **h/2** (full height h). Example: **h/2 = 5% of full signal amplitude**; full amplitude ≈ 200 (units of the friction signal), so h/2 ≈ 10 | Signal-value range, e.g. range **304** in Fig. 3; user-entered; controller may shrink it by optimisation |
| **Rectangle width (time)** | Width **Δt**. Example: **Δt = 1.5 s** | Time range, e.g. range **306** in Fig. 3; user-entered; may be elapsed time, platen rotations, or % of process. Fig. 2 trace spans 0–120 s (illustrative only) |
| **Number of windows** | Not a fixed count — windows chain indefinitely along the trace; validation count is settable (see below) | **Three windows in the Fig. 2 example** (200, 210, 220); Fig. 3 shows user-defined windows 302, 308, 310. No maximum stated; “one or more logic windows”, evaluated in sequence |
| **Position in time** | Not preset — window position follows the signal (each new window starts at the previous exit point) | **User-placed** by drawing the box over the relevant region of overlaid test traces; windows are “non-overlapping ranges” in the Fig. 2 example, at different polishing phases |
| **Entry/exit rule** | Entry always at **midpoint of left edge**; exit edge classifies slope (top = Up, bottom = Down, right = Side) | **One entry boundary + one exit boundary selected per window** from a preset group (left/top/bottom/right combinations listed in §1B) |
| **Validation / count** | Predetermined programmable **number of consecutive Up (or Down) windows** before slope is declared; example: **3 windows** for each of Step 1 (rising) and Step 2 (falling) | Controller counts **how many / what % of test signals satisfy** the logic (thresholds mentioned: same number, or 99% / 95% / 90%); endpoint may require criteria met in successive windows for a plurality of consecutive substrates |
| **Modes** | **Slope Start** (detect on N Up windows) vs **Slope End** (N Up followed by N Side); Peak / Valley detection | Boundary-crossing logic function per window; controller can **recommend** the function satisfied by the most test signals |
| **Post-detection delay** | Wait **dt = 15 s** (in one embodiment; can be zero) after falling detected, then declare endpoint; initial signal-stabilisation period e.g. **30 s** | Not specified as a parameter in this patent; endpoint declared when logic satisfied, then polishing terminated |
| **Signal the window is applied to** | Friction FR (motor current); patent notes FR may be inverse of friction | Any in-situ signal: acoustic (summed PSD), optical/spectrograph, eddy current, motor current/torque |

**Concrete values found (only ones in the sources):** Δt = 1.5 s; h/2 = 5% of full amplitude (~200); 3 validating windows per slope; dt = 15 s; ~30 s stabilisation. **No numeric height/width values were found for the Applied fixed logic window** — the patent gives no example numbers, only the 0–120 s illustrative trace. Do not invent values for a Reflexion/ISRM recipe; those are fab-recipe-specific and not published.

---

## 3. Vendors / tools

| Vendor / tool | What the sources actually say | Relation to the software window |
|---|---|---|
| **Luxtron (Santa Clara) — OptiView 9300 controller / 2350/2450 Endpoint Controllers** | US6780086B2: “the rising and falling slopes are detected using a software system of type OptiView 9300 available from LUXTRON Corporation”; “Suitable controllers 240 and sensors 230 are available from LUXTRON”. US8277281B2 lists Luxtron 2350/2450 as known CMP EPD tools. | **Primary home of the sliding rectangular window.** Used here on a SpeedFam-IPEC CMP tool for W-plug CMP. |
| **Applied Materials — Mirra / Mirra Mesa / Reflexion, ISRM (In-Situ Rate Monitor)** | Applied press release 14 Apr 2003 (US6537133 granted): optical endpoint “available on its Mirra(R), Mirra Mesa(TM) and Reflexion(R) CMP systems”, laser through a transparent pad window. ISRM = laser interferometry / reflectometry, 6700 Å laser in the Mirra description (US6429130B1 background). | **Physical-window + interferometry/reflectometry endpoint, not the software box per se.** The *software* box logic is Applied's later patent US20230415302 / US11850699 (window logic / exit-mode logic), described as implementable by a software update to existing CMP systems “without change to machine hardware”. No public Reflexion operator manual confirming the box UI on ISRM was found. |
| **Ebara — F-REX200/300, F-REX300X/XA** | F-REX300X lists “polishing endpoint detection monitor (option)”; sources describe optical or eddy-current endpoint and motor-current (torque) EPD, e.g. F-REX300X used with motor-current EPD (Fuji Press IJAT 2026 paper). Fraunhofer F-REX200M2: eddy-current for metals, optical spectral for poly/oxide, motor-current sensors. | **No evidence found** of Ebara using a rectangular software endpoint-window / boundary-crossing logic. Do not attribute the method to Ebara. |
| **Lam Research — Teres** | Multiple-wavelength spectrometry endpoint (Wolf, *Silicon Processing for the VLSI Era* Vol. IV); US6399501 (Applied) also describes optical monitoring. | Spectrometry/thickness endpoint; no rectangular-window logic found. |
| **SpeedFam-IPEC (now part of Novellus/Lam lineage)** | US6780086B2 Fig. 3 tool example. | Tool on which the Luxtron-window W example was run. |

**Key patents (software window):**
- **US6780086B2** — Fortin & Wu, “Determining an endpoint in a polishing process”, filed 12 Oct 2001, granted 24 Aug 2004, assignee Mosel Vitelic / ProMOS Technologies. https://patents.google.com/patent/US6780086B2/en
- **US20230415302** (application; WO2023/249678) — Geissler & Cherian, “Window logic for control of polishing process”, filed 27 Mar 2023, publ. 28 Dec 2023, assignee Applied Materials. https://patents.justia.com/patent/20230415302
- **US11850699** — “Switching control algorithms on detection of exposure of underlying layer during polishing”, granted 26 Dec 2023, Applied Materials. https://patents.justia.com/patent/11850699
- **US12594646** — listed on a Justia inventor page as the granted form of the window-logic patent (Geissler, filed 27 Mar 2023, patented 7 Apr 2026, Applied Materials). **Not independently verified on Google Patents in this run — treat as unconfirmed.**

**Key patents (physical window / optical endpoint — for contrast, §5):**
- **US6537133** — Birang et al., “Method for in-situ endpoint detection for CMP operations”, granted 25 Mar 2003, Applied Materials. Press release: https://ir.appliedmaterials.com/news-releases/news-release-details/applied-materials-awarded-key-patent-cmp-endpoint-detection
- **US6652355 / US6280289** — Wiswesser & Pan, endpoint detection in CMP of metal layers (optical, through pad window, radial ranges).
- **US6399501** — optical monitoring endpoint, metal-layer reflectivity drop.
- **US6146242; US6599765** — optical view port / signal port in polishing pad (Lam).
- Pad-window materials: US6984163, US8257545, US9446497, US10569383 (polyurethane / flanged transparent plug windows) — all *physical* windows.

**Peer-reviewed / textbook sources:** No peer-reviewed paper dedicated to the rectangular software window was found. The closest textbook treatment is Wolf, *Silicon Processing for the VLSI Era*, Vol. IV, Ch. 8 (CMP endpoint: ISRM reflectivity, W→oxide transition) — excerpt via https://s3-us-west-1.amazonaws.com/ptab-filings%2FIPR2026-00487%2F1012 (index). A comprehensive review of CMP endpoint detection is *Int. J. Materials and Product Technology* 2003 (InderScience, doi 10.1504/IJMPT.2003.002503) — https://www.inderscienceonline.com/doi/abs/10.1504/IJMPT.2003.002503 — but it was not confirmed to discuss the box method specifically.

---

## 4. Practice: tungsten (W) CMP vs. oxide CMP

**What the sources support:**

- **Tungsten CMP — a step/reflectivity (or friction) transition.** In W-plug CMP the blanket W (+ Ti/TiN liner) is polished until the underlying oxide is exposed. The monitored signal changes abruptly at that transition:
  - *Optical/reflectivity:* “In W-CMP polishing, the ISRM system measures the reflectivity of the metal film and signals the transition from metal film to oxide. An over-polish time is specified to ensure complete removal of the liner film.” (Wolf Vol. IV.) “Endpoint in W CMP is determined from an intensity change in the reflected-light as the exposed surface changes from tungsten to oxide.” (Speedfam Auriga description, ibid.) For Cu/Ta the analogue is a sharp reflectance drop at breakthrough.
  - *Friction/motor current:* US6780086B2's W example — FR falls while W/TiN is polished, rises when TiN is reached (t2), falls again when TiN is cleared (t3), then levels off on oxide (t1). The window method detects the **rise then fall = peak**, and stops *dt* after the fall begins, *before* the level-off, to avoid over-polishing the oxide.
  - *Window-logic encoding for metals:* in US11850699, for stacked conductive layers the exit mode is chosen from the relative polishing rates (bottom exit if the underlying layer polishes faster → slope increase; right exit if slower/equal → slope decrease). Eddy-current monitoring is the sensor named there.
- **Oxide (dielectric) CMP — a thickness / interference-fringe signal, often no abrupt step.** Oxide is typically planarised to a *target remaining thickness*, not to expose a layer:
  - *Optical interferometry (ISRM):* a laser (6700 Å in the Mirra description) produces a periodic interference waveform as oxide thins (~2437 Å per cycle); endpoint is a chosen cycle/thickness, which is ambiguous for thick films (US6429130B1: for IMD oxide ≥4000 Å the detector “cannot distinguish which one of the waveform cycles the endpoint falls on” — the operator must set the correct “window” of the process, here meaning the cycle/thickness window, not the software box).
  - *Spectrometry:* broadband reflectance tracks film thickness continuously; the endpoint is a target thickness / spectral match, or the abrupt spectral change when oxide clears to Si/SiN (e.g. STI CMP, where motor-current friction change oxide→nitride is a secondary signal).
  - *Window-logic encoding for dielectrics:* US20230415302 explicitly notes “Different signal forms can be generated depending on the process, e.g., metal or dielectric polishing” — the same box machinery applies, but the box position and entry/exit pair differ because the dielectric trace is a gradual fringe/thickness trace rather than a sharp step. Its Fig. 2 example is acoustic, with three phases (planarisation → bulk removal → underlying-layer exposure).

**Differences, summarised (as supported, not invented):**
| Aspect | Tungsten / metal CMP | Oxide / dielectric CMP |
|---|---|---|
| Signal shape at endpoint | Abrupt step: reflectivity drop (metal→oxide), or friction rise-then-fall peak (W/TiN→oxide) | Gradual: periodic interference fringes as thickness falls; endpoint = target thickness, or abrupt change only if clearing to a stop layer (SiN/Si) |
| What the window captures | The step / peak (Up→Down; or left-in/bottom-out for a falling trace) | A fringe/thickness crossing or a slope change in a running window; cycle ambiguity is a known failure mode |
| Sensor most cited | Optical reflectometry/ISRM, eddy current, friction/motor current | Optical interferometry / broadband spectrometry, motor current as secondary (STI) |
| Over-polish | Specified over-polish time after endpoint to clear liner (W) | Over-polish / blind-stop risk; endpoint is thickness-based, so “window” placement must select the right interference cycle |

**Not found:** any source giving different numeric box dimensions (height/width, number of windows) for W vs. oxide recipes. Recipe values are fab-specific and unpublished.

---

## 5. Software window vs. physical pad window — do not confuse

| | **Software endpoint window (this report)** | **Physical transparent window / plug in the pad** |
|---|---|---|
| What it is | A rectangle drawn on a **graph** of signal vs. time, in controller software (Luxtron OptiView; Applied window-logic UI) | A **transparent insert (polyurethane, quartz, glass) set into an aperture in the polishing pad** (and a hole in the platen), flush with the pad surface |
| Purpose | Classify the *shape* of the endpoint trace (slope / step / inflection) by entry/exit edges | Provide an **optical path** for the laser/broadband light to reach the wafer and return to the detector |
| Units | Time (s / rotations) × signal value (reflectivity, friction/current, PSD, eddy-current units) | Millimetres / inches of physical size; optical transmission (e.g. UV cut-off ≤325 nm, spectrum loss ≤60% in pad patents) |
| Set by | Recipe / operator in endpoint software; can be multiple boxes, repositioned per process | Pad manufacturing; replaced with the pad; material chosen for light transmission and durability |
| Example sources | US6780086B2 (window 410); US20230415302 (logic window 200/210/220) | US6537133 (laser “through a transparent window in the polishing pad”); US6984163, US8257545, US10569383 (pad window materials); US6146242 (optical view port) |

The two are complementary: the physical window *creates* the optical signal; the software window *interprets* that signal's trace. US6429130B1's phrase “set a ‘window’ of the polishing process” is a third, loose usage (a thickness/process window), not either of the above.

---

## 6. Related named variants

| Name | Where it appears | Meaning |
|---|---|---|
| **Rectangular window 410 / Up / Down / Side window** | US6780086B2 (Luxtron OptiView 9300) | Sliding slope-classification window; exit edge names the slope sign |
| **Logic window / boundary-crossing window logic / boundary crossing logic function** | US20230415302; WO2023/249678 (Applied) | Fixed box + selected entry/exit edge pair; also called “a box” in the patent |
| **Window logic (exit mode)** | US11850699 (Applied) | Running-window logic with a **bottom exit mode** or **right side exit mode**, chosen by relative polishing rates |
| **Slope Start / Slope End mode** | US6780086B2 | When a validated slope is declared (immediately vs. after following Side windows) |
| **Peak / valley detection** | US6780086B2 | Up→Side→Down (peak) / Down→Side→Up (valley) window sequences |
| **Endpoint window (physical)** | US6537133; US6984163; US20230166380 etc. | Transparent pad window — *not* the software method; listed here only to disambiguate |
| **Detection window / window method / slope window / box method** | — | **Not found as standalone established terms** in the sources retrieved. “Detection window” and “window method” appear only as generic paraphrases; no source was found using “slope window” or “box method” as a formal name. Do not treat them as standard terms. |
| **ISRM (In-Situ Rate Monitor)** | Applied Mirra/Reflexion | The optical (laser interferometry/reflectometry) endpoint *system*, not a window method |

---

## Could not verify / open questions

1. **No official Applied Materials Reflexion/ISRM operator manual or application note** was found in the public web describing a rectangular endpoint-window UI, its parameter names, ranges, or example W/oxide recipe values. The Applied evidence is patent filings only.
2. **No Ebara use** of the software window method was found (only optical/eddy-current/motor-current endpoint in general). Ebara should not be listed as a user without further (non-public) evidence.
3. **No numeric box parameters for the Applied fixed logic window** (height, width, count limits) and **no W-vs-oxide-specific values** were found in any source.
4. **US12594646 grant status** (granted form of US20230415302) is reported only by a Justia inventor page; not verified on Google Patents/USPTO in this run.
5. **No peer-reviewed paper** dedicated to the rectangular software window was found; the method's primary documentation is patents (Luxtron/Applied) plus a textbook chapter on ISRM endpoint.
6. The mission's phrasing “enter at the near/left edge and exit at the far/opposite edge” matches the **Applied fixed box** (left-in/right-out = flat pass-through) and the **Luxtron Side window** (left-in/right-out = flat), but the *endpoint-capturing* exits are generally **top or bottom** (a rise/fall through the box), not the far edge. If the requester meant a specific tool's UI, the exact edge pair depends on which of the two variants (§1A vs §1B) that tool implements — this distinction should be confirmed with the tool vendor/manual.

## Sources

- US6780086B2 — https://patents.google.com/patent/US6780086B2/en (read 2026-12-11)
- US20230415302 — https://patents.justia.com/patent/20230415302 (read 2026-12-11)
- WO2023/249678 — https://patentscope.wipo.int/search/en/WO2023249678
- US11850699 — https://patents.justia.com/patent/11850699
- US6537133 / Applied press release — https://ir.appliedmaterials.com/news-releases/news-release-details/applied-materials-awarded-key-patent-cmp-endpoint-detection
- US6429130B1 — https://patents.google.com/patent/US6429130B1/en
- US8277281B2 — https://patents.google.com/patent/US8277281B2/en
- US6399501 — https://patents.justia.com/patent/6399501 ; US6652355 — https://patentimages.storage.googleapis.com/0c/06/d6/7e4a0d55bea2c6/US6652355.pdf
- Wolf, *Silicon Processing for the VLSI Era* Vol. IV, Ch. 8 (ISRM / W-CMP excerpt) — https://s3-us-west-1.amazonaws.com/ptab-filings%2FIPR2026-00487%2F1012
- Ebara F-REX300X endpoint (option) — https://semimap.ai/en/semiconductor-equipment/metal-cmp/ebara-f-rex300x/ ; F-REX300X motor-current EPD — https://www.fujipress.jp/ijat/au/ijate002000030217/?full=1
- Physical pad windows: US6984163 https://patents.justia.com/patent/6984163 ; US6146242 https://patents.google.com/patent/US6146242A/en
- Detailed per-source notes: notes/source-01-luxtron-optiview.md, notes/source-02-applied-window-logic.md, notes/source-03-applied-isrm-physical-window.md
