# Riser analysis, part 1: code

Code that ships with the article "Riser analysis capability by riser type" (Riser analysis series, part 1). MIT licence (see `LICENSE`).

## Run

Python 3.8 or later, standard library only. Nothing needs to be installed.

```
python scr_slwr_rebuild.py
python closed_form_checks.py
```

Each script prints one row per check: `id | quantity | article or library value | recomputed | verdict`. Both run in under a second.

## What each script checks

| Script | Reproduces | Inputs |
|---|---|---|
| `scr_slwr_rebuild.py` | Steel catenary and steel lazy-wave cases in full: top tension, bend radii, spans, suspended and buoyed lengths, hog bend height, von Mises utilisation over the four vessel offsets, and the hang-off angle, weight and depth sensitivities of Table 2 (rows S1 to S8, W1 to W11) | The published inputs of the open-source library's worked configurations (digitalmodel, commit 2119fb4, `docs/domains/risers/worked-configurations/scr-slwr-worked-configurations.md`), listed at the top of the script |
| `closed_form_checks.py` | Unit conversions, percentages of limit (Figure 2), the hybrid base tension and its sensitivity, the drilling riser table ratios (Appendix D), the top-tensioned riser's pipe weight, the lazy-S bend radius sensitivity, and the lower bound of the drilling riser's working range | Numbers printed in the article and its public sources [3] and [5] |

## What is not here yet

The standalone solvers for the top-tensioned, flexible lazy-S, hybrid and drilling risers are not in this folder. Their numbers are marked in the article as "method shown, code to follow": the method is described, and the solver and its inputs (current drag, buoyancy, foam, can, arch and jumper data) are to be published with tests before they are presented as checkable.
