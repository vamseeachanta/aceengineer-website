# Calculator parity · 20 December 2026

PRO-100 (#429) runs the same case through three things: each calculator page's engine, its MCP tool, and the digitalmodel function that the tool ports. The cases come from a fixed seed. The digitalmodel values were generated from digitalmodel main.

- Cases: `scripts/calculator-parity/cases.js`, written to `cases.json` (seed 20261220).
- digitalmodel values: `scripts/calculator-parity/generate.py`, written to `tests/parity/calculator-parity.json`.
- Test: `tests/js/calculator-parity.test.js` (Jest project `calculator-parity`; about 1 s).

It compares the full value first, then the value as the page displays it. Where a difference is intended, the test asserts that difference, and the page states it.

## Pages, tools and engine functions

| Calculator page | MCP tool | digitalmodel function | Method and edition named | Cases | Result |
|---|---|---|---|---:|---|
| `wall-thickness.html`, minimum wall | `pipe_wall_thickness` (ASME B31.4 block) | `process_piping.b31_wall_thickness.compare_b31_wall_thickness` | Page: ASME B31.4 S403.2.1. Tool and digitalmodel: B31.4 equation, edition not checked | 24 | Same with zero external pressure. The page subtracts P<sub>e</sub>; the tool and engine do not. Stated on the page. |
| `wall-thickness.html`, collapse | `pipe_collapse` | `subsea.pipeline.pipeline_pressure.api_elastic_collapse_pressure` and `api_collapse_pressure` | Page: elastic (Timoshenko) value, labelled not the code resistance. Tool and digitalmodel: API RP 1111 (2009) Eq. 10 | 24 | Elastic pressure is the same in all three. The tool's API RP 1111 value is lower in every case. Stated on the page since 19 December 2026. |
| `on-bottom-stability.html` | `stability_weight` (γ = 1) | `subsea.on_bottom_stability.dnv_rp_f109.absolute_stability_margin` | Page: DNV-RP-F109. Tool and digitalmodel: 2010 as amended 2011, Eqs. 3.38 and 3.39 | 24 | Corrected (see below). Same now. |
| `fatigue-life-calculator.html` | `sn_fatigue_life` | `fatigue.weld_fatigue_quickcheck.weld_fatigue_quickcheck` | DNV-RP-C203, October 2011, Tables 2-1 to 2-3 (all three) | 32 | Same below the knee and above 10<sup>5</sup> cycles. Four documented differences are stated on the page. |
| `decline-curve.html` | `decline_and_eur` | `production_engineering.marginal_well_economics.monthly_rate` | Arps (1945) | 24 | Rate is the same. Corrected days per year (see below). EUR methods differ (closed-form integral against monthly sums of a fitted history); stated on the page. |
| `fatigue-sn-curve.html` (API RP 2A, BS 7608, EN 1993-1-9) | none | `fatigue.sn_library` (curve data) | as named on the page | none | No MCP tool. Already tested against the standards in `fatigue-sn-curve.test.js`. |
| `mooring-fatigue.html` | none | none as a function; studless a<sub>D</sub> = 6.0 × 10<sup>10</sup>, m = 3 in `structural/fatigue/worked_examples.py` | DNV-OS-E301 T-N curve | none | No MCP tool and no digitalmodel function to compare. The studless curve constants match the digitalmodel worked example. |
| `npv-field-development.html` | none | none | page's own cash flow model | none | No MCP tool or digitalmodel port. The page and its engine are compared in `npv-parity.test.js`. |
| `dynacard-diagnostics.html` | none | `marine_ops.artificial_lift.dynacard` (different scope) | signature screen | none | No numeric counterpart: the page draws and classifies card shapes. |
| `drilling-rig-selector.html` | none | none | data lookup | none | No calculation. |

## Differences corrected

1. **On-bottom stability utilisation (unsafe side below 1.0).** The page reported F<sub>H</sub> / (μ (W<sub>s</sub> − F<sub>L</sub>)). The tool and digitalmodel report γ (F<sub>H</sub> + μ F<sub>L</sub>) / (μ W<sub>s</sub>).
   - Both pass and fail at 1.0.
   - Below 1.0 the page's value was lower in every case, by up to 0.30 (0.264 against 0.567).
   - The page now uses the engine's form, adds the uplift check F<sub>L</sub> / W<sub>s</sub>, and shows the lateral resistance as μ W<sub>s</sub>.
   - Default case: 32.7 % before, 36.5 % now.
2. **Decline days per year.** The page converted per-day rates with 365 days a year; the tool and digitalmodel use 365.25. Every per-day EUR on the page rises by 0.068 %. This is a constant mismatch, not a safety direction.

## Differences kept and stated on the pages

- **Wall thickness:** the page credits external pressure in the minimum wall and burst check. With an external pressure P<sub>e</sub>, its pressure design thickness is smaller by the fraction P<sub>e</sub> / P<sub>internal</sub> than the tool's and digitalmodel's. That is the unsafe side of their result.
- **Collapse:** the page shows the elastic pressure, labelled as not the code resistance (corrected 19 December 2026).
- **Fatigue:**
  - Above the knee the page uses the rounded table log a<sub>2</sub>. The tool and digitalmodel start the second slope at the knee of the first.
    - The page's life is 0.15 % shorter for C1, D, F, F3 and W1, and 0.06 % shorter for B1 and B2.
    - It is equal for C, C2, E, G and W2.
    - It is 0.08 % longer for F1 and W3, which is the unsafe side by 0.08 %.
  - Below 10<sup>5</sup> cycles the page caps the life at B1; the tool does not cap.
  - Below 10<sup>4</sup> cycles the tool refuses; the page gives a number.
  - The tool has no T curve.

For review: the table form is the literal standard, and the knee form is digitalmodel's choice. Bringing all three into line needs a decision in digitalmodel, so this pull request makes no change there.

**Update, 20 December 2026 (PRO-131, #437):** digitalmodel #5456 moved digitalmodel to the table form, and the tool follows it. The first fatigue item above no longer applies: the page, the tool and digitalmodel give the same allowable cycles on both segments (within 1e-12 in `tests/js/calculator-parity.test.js`).

## Regenerating

```bash
node scripts/calculator-parity/cases.js
uv run --project ../digitalmodel --python 3.12 python scripts/calculator-parity/generate.py --digitalmodel ../digitalmodel
npx jest --selectProjects calculator-parity
```
