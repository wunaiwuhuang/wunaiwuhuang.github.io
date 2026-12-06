---
title: "Gibson Assembly Calculator"
date: 2026-12-06
description: "Calculate vector and insert volumes for a 20 µL Gibson Assembly reaction, with 0.1 µL-safe rounding and molar-ratio checks."
tool: "gibson-assembly"
tool_type: "Cloning"
tags: ["Gibson Assembly", "Molecular Biology", "Calculator"]
---

## Method & assumptions

The calculator fills one reaction tube. It first reserves the GA master mix volume
and distributes what remains between vector, inserts and water.

```text
V_avail = V_rxn - V_mix

k_i     = r_i × L_i / L_v × C_v / C_i
V_v     = min( V_avail / (1 + Σk_i), M_cap / C_v )
V_i     = k_i × V_v
V_water = V_avail - V_v - ΣV_i
```

Volumes are then rounded to 0.1 µL without ever exceeding `V_avail`:

- If at least 0.05 µL of water remains, each DNA volume is rounded to the nearest
  0.1 µL independently. When their sum fits, water takes the difference.
- Otherwise (the reaction is full, or the vector is capped by mass), the largest
  remainder method is used: each DNA volume is floored to 0.1 µL units, the
  remaining units are given to the largest fractional parts, and water is 0.0 µL.
  The DNA volumes therefore add up to exactly `V_avail`.

All reported masses, femtomoles and ratios are recalculated from the rounded
volumes, so they describe what is actually pipetted:

```text
mass  = V × C
fmol  = mass × 10^6 / (length × 650)
ratio = fmol_insert / fmol_vector
```

Assumptions and limits:

- Double-stranded DNA is taken as 650 Da per base pair.
- Concentrations are the values measured by NanoDrop (ng/µL).
- The A260/A230 checks are empirical guanidine-salt warnings, not a purity assay.
- Pipetting thresholds, molar-ratio advice and the 0.02–0.5 pmol total-DNA window
  are practical defaults; they do not replace an experimental protocol.
