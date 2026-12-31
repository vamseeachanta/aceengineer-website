# `write_report`

`write_report` turns earlier Deckhand results into a one-page report in Markdown and print-ready HTML. **Answer** shows the governing check and the highest reported utilisation, source verdicts, withheld decisions and selected adverse results. It includes Boolean checks such as N+k, rating and specification checks.

The governing check is the highest reported utilisation, except for a `pipeline_wall_check` step: there it is that workflow's own `governing_check`, the check that needs the thickest wall, printed with its `governing_required_wall_thickness_m` unrounded, and the highest utilisation is listed separately because the two can name different checks. With two such steps, or one beside utilisations from other steps, each step's own check is listed and `governing` is null, because a workflow's check compares only its own checks on its own inputs. `governing` is either `{step, tool, field, utilisation}` for a highest utilisation or `{step, tool, field: "governing_check", check, required_wall_thickness_m}` for a workflow's check; `highest_utilisation` is always the highest utilisation, or null.

“Demand within capacity” applies only to the reported utilisations. It appears only if at least one utilisation is reported, all are at or below 1.0, and Answer lists no failed or unresolved check or workflow verdict. A workflow such as `pipeline_wall_check` gives its own `overall` verdict. Review the warnings and limits in each step before drawing wider conclusions.

The following results appear in Answer and suppress the passing statement even when another step passes.

- `fatigue_margin_screen` flags a negative `margin_of_safety` at the requested cycle count. When yield strength is supplied, it also flags each first-cycle or elastic peak yield factor below one. Comparisons use the unrounded values.
- `jtube_pull_in` leaves bending unresolved if an allowable was supplied and `peak_bending_stress_mpa` is null. The source omits `bending_pass_fail` in that case.
- `semisub_stability` flags zero or negative intact transverse or longitudinal metacentric height (GM) independently of ballast reserve. It also lists each flooded compartment with a null `equilibrium_heel_deg` by index.
- `slack_tank_free_surface` reports `gm_effective_positive`. Zero or negative effective GM blocks the passing statement. Positive GM alone establishes no stability verdict.
- An empty `equipment_support_load_screen` shortlist means no compact W-shape in the searched catalogue carries the governing moment. The result says nothing about sections outside that catalogue.
- `mudmat_vhm_capacity` flags overturning (B − 2e ≤ 0 or L − 2e ≤ 0) or a null bearing utilisation, with or without resistance factors.
- `cad_feature_feasibility_check` lists features in `not_checked`. The `feasible` verdict covers only the checked features.
- `spudcan_clay_crust_punch_through` and `spudcan_punch_through` report `punch_through_flag`. A true flag blocks the passing statement. A false flag alone cannot establish installation acceptance.

Give one to eight unchanged results from this server, with an optional title (up to 120 characters) and project label (up to 80 characters). The complete request must fit the server’s size and nesting limits. The tool checks each `input_hash` and any review digest, then reruns each step on its inputs. It refuses a mismatch in the hash, digest, results or warnings.

The report includes an input table with units, each step’s method, references, edition basis, results, method spread where available and warnings, followed by assumptions, validity limits and a blank review block. It also includes the screening notice and a continual-improvement footer. The HTML loads no external assets. The report takes one call and stores nothing.

Prompt:

> Write a one-page report of the hole stress concentration result you just gave me, titled Plate hole screen.

Arguments:

```json
{
  "title": "Plate hole screen",
  "results": [
    {
      "notice": "Screening result. Verify with a qualified engineer before use.",
      "tool": "hole_stress_concentration",
      "result": {
        "kt": 4.999999999999999,
        "kt_min": -1,
        "peak_stress_mpa": 499.9999999999999,
        "max_tensile_stress_mpa": 499.9999999999999,
        "max_compressive_stress_mpa": -100,
        "peak_eccentric_angle_deg": 0,
        "peak_point_x_mm": 20,
        "peak_point_y_mm": 0,
        "peak_polar_angle_deg": 0,
        "hole_width_across_load_mm": 40,
        "width_ratio": 10,
        "kt_finite_width": null,
        "kt_net_finite_width": null,
        "peak_stress_finite_width_mpa": null
      },
      "warnings": [],
      "method": {
        "description": "Tangential edge stress of a traction-free elliptical hole (semi-axes a along x, b along y) in an infinite linear-elastic plate under remote uniaxial stress S at angle β from the a-axis, with the edge point (a cos t, b sin t) and m = (a - b)/(a + b): σt/S = (1 - m² + 2m cos 2β - 2 cos 2(t - β)) / (1 + m² - 2m cos 2t) (Inglis 1913, conformal-mapping form). Kt is the largest σt/S over the edge, found on a 3600-cell grid with golden-section refinement, referred to the remote (gross) stress. Limits: Kt = 1 + 2a/b for β = 90°; Kt = 3 for a circle (Kirsch 1898). For a circle of diameter d in a plate of width W, the Heywood (1952) fit Kt,net = 2 + (1 - d/W)³ on the net-section stress and kt_finite_width = Kt,net / (1 - d/W) on the remote stress are given beside the infinite-plate kt.",
        "limit_comparison": "Verdicts and inclusive range checks treat a value within 1e-9 (relative) of its limit as at the limit, so that rounding in the arithmetic cannot change the verdict. The numbers themselves are not adjusted.",
        "references": [
          "Inglis, C.E. (1913). Stresses in a plate due to the presence of cracks and sharp corners. Transactions of the Institution of Naval Architects 55, 219-241.",
          "Kirsch, G. (1898). Die Theorie der Elastizitaet und die Beduerfnisse der Festigkeitslehre. Zeitschrift des Vereines deutscher Ingenieure 42, 797-807.",
          "Heywood, R.B. (1952). Designing by Photoelasticity. Finite-width fit Kt,net = 2 + (1 - d/W)^3, as given by the Hong Kong Polytechnic University AAE Virtual Lab page 'Stress concentration' (section 'Why the edge works hardest', item 3), https://www.polyu.edu.hk/aae/AAEVirtualLab/modules/fatigue-crack-growth/stress-concentration.html, retrieved 25 Dec 2026."
        ],
        "citations": [
          {
            "code_id": "digitalmodel",
            "publisher": "digitalmodel",
            "revision": "ae027c439826e8e6f9d1b6ac1b45928f73906243",
            "section": "structural.stress.hole_stress_concentration.hole_stress_concentration",
            "note": "Closed forms of Inglis (1913) and Kirsch (1898) and the Heywood (1952) finite-width fit; no design code is cited. Equation numbers in the papers are not established; Heywood and Howland were not read from the source."
          }
        ]
      },
      "assumptions": [
        "Compare these values with the source: semi_axis_a_mm read as 20 mm; semi_axis_b_mm read as 10 mm; load_angle_deg read as 90 deg; remote_stress_mpa read as 100 MPa; plate_width_mm read as 400 mm. A wrong unit that still gives an ordinary size is not detected.",
        "Infinite, isotropic, linear-elastic plate; the hole edge is traction-free; plane stress.",
        "One remote in-plane uniaxial stress; a biaxial or shear state needs superposition by the caller.",
        "kt and kt_finite_width are referred to the remote gross stress; kt_net_finite_width to the net-section stress.",
        "kt_finite_width is for a central circular hole in a strip loaded along its length."
      ],
      "validity_range": [
        "This tool does not calculate the finite-width correction for elliptical holes. A separate analysis is required for that correction. The tool warns when the plate spans fewer than 5 hole widths across the load.",
        "The Heywood fit is stated to agree with Howland within about 2 % up to d/W = 0.7; above 0.7 it is warned. The comparison with Howland values is not established here.",
        "Elastic only: local yielding at the edge, notch sensitivity for fatigue and holes near other holes or edges are excluded.",
        "The result is a screen and approves no design. No pass or fail is given.",
        "Ordinary ranges, outside which the result carries a unit warning: remote_stress_mpa -1000 to 1000 MPa."
      ],
      "inputs": {
        "shape": "ellipse",
        "semi_axis_a_mm": 20,
        "semi_axis_b_mm": 10,
        "load_angle_deg": 90,
        "remote_stress_mpa": 100,
        "plate_width_mm": 400
      },
      "input_hash": "sha256:57d914ecbc2f48a6e911c085b89c7182936f7a3502955437bce3d97c8e66fe0e",
      "code": {
        "server": "aceengineer 1.0.0",
        "commit": null,
        "source": "https://github.com/vamseeachanta/aceengineer-website/blob/main/mcp-server/tools/hole-stress-concentration.js",
        "ported_from": {
          "package": "digitalmodel",
          "functions": [
            "digitalmodel.structural.stress.hole_stress_concentration.hole_stress_concentration"
          ]
        }
      },
      "links": {
        "server_page": "https://www.aceengineer.com/mcp/"
      },
      "review": {
        "status": "provisional",
        "digest": "sha256:7427387855e13166788f299cb7eb2f9c5981e0e7d85c56bc1fabb1327eaffba5",
        "tool_version": "1.0.0",
        "reviewer": null,
        "date": null,
        "decision": null,
        "change": null
      }
    }
  ]
}
```

Result:

```json
{
  "title": "Plate hole screen",
  "steps": 1,
  "tools": [
    "hole_stress_concentration"
  ],
  "governing": null,
  "highest_utilisation": null,
  "markdown": "# Plate hole screen\n\nSteps: 1. Built by write_report from Deckhand results checked against their input hashes and recomputed.\n\n**Screening result. Verify with a qualified engineer before use.**\n\n## Answer\n\n- No step reports a utilisation or a pass/fail verdict: the results are listed per step and no overall verdict is given.\n\n## Inputs\n\n| Step | Input | Value | Unit |\n| --- | --- | --- | --- |\n| 1 | shape | ellipse |  |\n| 1 | semi_axis_a_mm | 20 | mm |\n| 1 | semi_axis_b_mm | 10 | mm |\n| 1 | load_angle_deg | 90 | deg |\n| 1 | remote_stress_mpa | 100 | MPa |\n| 1 | plate_width_mm | 400 | mm |\n\nInputs as given to each tool. Units are those of the tool field.\n\n## Step 1: hole_stress_concentration\n\nStress concentration at a circular or elliptical hole\n\n### Method\n\nTangential edge stress of a traction-free elliptical hole (semi-axes a along x, b along y) in an infinite linear-elastic plate under remote uniaxial stress S at angle β from the a-axis, with the edge point (a cos t, b sin t) and m = (a - b)/(a + b): σt/S = (1 - m² + 2m cos 2β - 2 cos 2(t - β)) / (1 + m² - 2m cos 2t) (Inglis 1913, conformal-mapping form). Kt is the largest σt/S over the edge, found on a 3600-cell grid with golden-section refinement, referred to the remote (gross) stress. Limits: Kt = 1 + 2a/b for β = 90°; Kt = 3 for a circle (Kirsch 1898). For a circle of diameter d in a plate of width W, the Heywood (1952) fit Kt,net = 2 + (1 - d/W)³ on the net-section stress and kt_finite_width = Kt,net / (1 - d/W) on the remote stress are given beside the infinite-plate kt.\n\n### References\n\n- Inglis, C.E. (1913). Stresses in a plate due to the presence of cracks and sharp corners. Transactions of the Institution of Naval Architects 55, 219-241.\n- Kirsch, G. (1898). Die Theorie der Elastizitaet und die Beduerfnisse der Festigkeitslehre. Zeitschrift des Vereines deutscher Ingenieure 42, 797-807.\n- Heywood, R.B. (1952). Designing by Photoelasticity. Finite-width fit Kt,net = 2 + (1 - d/W)^3, as given by the Hong Kong Polytechnic University AAE Virtual Lab page 'Stress concentration' (section 'Why the edge works hardest', item 3), https://www.polyu.edu.hk/aae/AAEVirtualLab/modules/fatigue-crack-growth/stress-concentration.html, retrieved 25 Dec 2026.\n\n### Results\n\n| Result | Value |\n| --- | --- |\n| kt | 5 |\n| kt_min | -1 |\n| peak_stress_mpa | 500 |\n| max_tensile_stress_mpa | 500 |\n| max_compressive_stress_mpa | -100 |\n| peak_eccentric_angle_deg | 0 |\n| peak_point_x_mm | 20 |\n| peak_point_y_mm | 0 |\n| peak_polar_angle_deg | 0 |\n| hole_width_across_load_mm | 40 |\n| width_ratio | 10 |\n| kt_finite_width | null |\n| kt_net_finite_width | null |\n| peak_stress_finite_width_mpa | null |\n\n### Warnings\n\n- None.\n\ninput_hash sha256:57d914ecbc2f48a6e911c085b89c7182936f7a3502955437bce3d97c8e66fe0e; code aceengineer 1.0.0, https://github.com/vamseeachanta/aceengineer-website/blob/main/mcp-server/tools/hole-stress-concentration.js\n\n## Assumptions and validity range\n\n### Step 1: hole_stress_concentration\n\n- Compare these values with the source: semi_axis_a_mm read as 20 mm; semi_axis_b_mm read as 10 mm; load_angle_deg read as 90 deg; remote_stress_mpa read as 100 MPa; plate_width_mm read as 400 mm. A wrong unit that still gives an ordinary size is not detected.\n- Infinite, isotropic, linear-elastic plate; the hole edge is traction-free; plane stress.\n- One remote in-plane uniaxial stress; a biaxial or shear state needs superposition by the caller.\n- kt and kt_finite_width are referred to the remote gross stress; kt_net_finite_width to the net-section stress.\n- kt_finite_width is for a central circular hole in a strip loaded along its length.\n- This tool does not calculate the finite-width correction for elliptical holes. A separate analysis is required for that correction. The tool warns when the plate spans fewer than 5 hole widths across the load.\n- The Heywood fit is stated to agree with Howland within about 2 % up to d/W = 0.7; above 0.7 it is warned. The comparison with Howland values is not established here.\n- Elastic only: local yielding at the edge, notch sensitivity for fatigue and holes near other holes or edges are excluded.\n- The result is a screen and approves no design. No pass or fail is given.\n- Ordinary ranges, outside which the result carries a unit warning: remote_stress_mpa -1000 to 1000 MPa.\n\n## Review\n\nFor the engineer who reviews this report. Deckhand never fills it in.\n\n| Field | Entry |\n| --- | --- |\n| Reviewer |  |\n| Date |  |\n| Decision |  |\n\nScreening result. Verify with a qualified engineer before use.\n\n## Continual improvement\n\nSend feedback or ideas for Deckhand through the idea form on https://www.aceengineer.com/mcp/ or as an issue at https://github.com/vamseeachanta/aceengineer-website/issues. Every idea gets a reply.\n",
  "html": "<!DOCTYPE html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><title>Plate hole screen</title><style>body{font-family:Georgia,serif;max-width:46rem;margin:1.5rem auto;padding:0 1rem;color:#111;line-height:1.4;font-size:11pt}h1{font-size:1.5rem}h2{font-size:1.15rem;border-bottom:1px solid #999;margin-top:1.4rem}h3{font-size:1rem;margin-bottom:.2rem}table{border-collapse:collapse;width:100%;margin:.4rem 0}th,td{border:1px solid #999;padding:.2rem .4rem;text-align:left;vertical-align:top}td:nth-child(3){font-variant-numeric:tabular-nums}@media print{body{margin:0;max-width:none}h2{break-after:avoid}}</style></head><body>\n<h1>Plate hole screen</h1>\n<p>Steps: 1. Built by write_report from Deckhand results checked against their input hashes and recomputed.</p>\n<p><strong>Screening result. Verify with a qualified engineer before use.</strong></p>\n<h2>Answer</h2>\n<ul><li>No step reports a utilisation or a pass/fail verdict: the results are listed per step and no overall verdict is given.</li></ul>\n<h2>Inputs</h2>\n<table><thead><tr><th>Step</th><th>Input</th><th>Value</th><th>Unit</th></tr></thead><tbody><tr><td>1</td><td>shape</td><td>ellipse</td><td></td></tr><tr><td>1</td><td>semi_axis_a_mm</td><td>20</td><td>mm</td></tr><tr><td>1</td><td>semi_axis_b_mm</td><td>10</td><td>mm</td></tr><tr><td>1</td><td>load_angle_deg</td><td>90</td><td>deg</td></tr><tr><td>1</td><td>remote_stress_mpa</td><td>100</td><td>MPa</td></tr><tr><td>1</td><td>plate_width_mm</td><td>400</td><td>mm</td></tr></tbody></table>\n<p>Inputs as given to each tool. Units are those of the tool field.</p>\n<h2>Step 1: hole_stress_concentration</h2>\n<p>Stress concentration at a circular or elliptical hole</p>\n<h3>Method</h3>\n<p>Tangential edge stress of a traction-free elliptical hole (semi-axes a along x, b along y) in an infinite linear-elastic plate under remote uniaxial stress S at angle β from the a-axis, with the edge point (a cos t, b sin t) and m = (a - b)/(a + b): σt/S = (1 - m² + 2m cos 2β - 2 cos 2(t - β)) / (1 + m² - 2m cos 2t) (Inglis 1913, conformal-mapping form). Kt is the largest σt/S over the edge, found on a 3600-cell grid with golden-section refinement, referred to the remote (gross) stress. Limits: Kt = 1 + 2a/b for β = 90°; Kt = 3 for a circle (Kirsch 1898). For a circle of diameter d in a plate of width W, the Heywood (1952) fit Kt,net = 2 + (1 - d/W)³ on the net-section stress and kt_finite_width = Kt,net / (1 - d/W) on the remote stress are given beside the infinite-plate kt.</p>\n<h3>References</h3>\n<ul><li>Inglis, C.E. (1913). Stresses in a plate due to the presence of cracks and sharp corners. Transactions of the Institution of Naval Architects 55, 219-241.</li><li>Kirsch, G. (1898). Die Theorie der Elastizitaet und die Beduerfnisse der Festigkeitslehre. Zeitschrift des Vereines deutscher Ingenieure 42, 797-807.</li><li>Heywood, R.B. (1952). Designing by Photoelasticity. Finite-width fit Kt,net = 2 + (1 - d/W)^3, as given by the Hong Kong Polytechnic University AAE Virtual Lab page 'Stress concentration' (section 'Why the edge works hardest', item 3), https://www.polyu.edu.hk/aae/AAEVirtualLab/modules/fatigue-crack-growth/stress-concentration.html, retrieved 25 Dec 2026.</li></ul>\n<h3>Results</h3>\n<table><thead><tr><th>Result</th><th>Value</th></tr></thead><tbody><tr><td>kt</td><td>5</td></tr><tr><td>kt_min</td><td>-1</td></tr><tr><td>peak_stress_mpa</td><td>500</td></tr><tr><td>max_tensile_stress_mpa</td><td>500</td></tr><tr><td>max_compressive_stress_mpa</td><td>-100</td></tr><tr><td>peak_eccentric_angle_deg</td><td>0</td></tr><tr><td>peak_point_x_mm</td><td>20</td></tr><tr><td>peak_point_y_mm</td><td>0</td></tr><tr><td>peak_polar_angle_deg</td><td>0</td></tr><tr><td>hole_width_across_load_mm</td><td>40</td></tr><tr><td>width_ratio</td><td>10</td></tr><tr><td>kt_finite_width</td><td>null</td></tr><tr><td>kt_net_finite_width</td><td>null</td></tr><tr><td>peak_stress_finite_width_mpa</td><td>null</td></tr></tbody></table>\n<h3>Warnings</h3>\n<ul><li>None.</li></ul>\n<p>input_hash sha256:57d914ecbc2f48a6e911c085b89c7182936f7a3502955437bce3d97c8e66fe0e; code aceengineer 1.0.0, https://github.com/vamseeachanta/aceengineer-website/blob/main/mcp-server/tools/hole-stress-concentration.js</p>\n<h2>Assumptions and validity range</h2>\n<h3>Step 1: hole_stress_concentration</h3>\n<ul><li>Compare these values with the source: semi_axis_a_mm read as 20 mm; semi_axis_b_mm read as 10 mm; load_angle_deg read as 90 deg; remote_stress_mpa read as 100 MPa; plate_width_mm read as 400 mm. A wrong unit that still gives an ordinary size is not detected.</li><li>Infinite, isotropic, linear-elastic plate; the hole edge is traction-free; plane stress.</li><li>One remote in-plane uniaxial stress; a biaxial or shear state needs superposition by the caller.</li><li>kt and kt_finite_width are referred to the remote gross stress; kt_net_finite_width to the net-section stress.</li><li>kt_finite_width is for a central circular hole in a strip loaded along its length.</li><li>This tool does not calculate the finite-width correction for elliptical holes. A separate analysis is required for that correction. The tool warns when the plate spans fewer than 5 hole widths across the load.</li><li>The Heywood fit is stated to agree with Howland within about 2 % up to d/W = 0.7; above 0.7 it is warned. The comparison with Howland values is not established here.</li><li>Elastic only: local yielding at the edge, notch sensitivity for fatigue and holes near other holes or edges are excluded.</li><li>The result is a screen and approves no design. No pass or fail is given.</li><li>Ordinary ranges, outside which the result carries a unit warning: remote_stress_mpa -1000 to 1000 MPa.</li></ul>\n<h2>Review</h2>\n<p>For the engineer who reviews this report. Deckhand never fills it in.</p>\n<table><thead><tr><th>Field</th><th>Entry</th></tr></thead><tbody><tr><td>Reviewer</td><td></td></tr><tr><td>Date</td><td></td></tr><tr><td>Decision</td><td></td></tr></tbody></table>\n<p>Screening result. Verify with a qualified engineer before use.</p>\n<h2>Continual improvement</h2>\n<p>Send feedback or ideas for Deckhand through the idea form on https://www.aceengineer.com/mcp/ or as an issue at https://github.com/vamseeachanta/aceengineer-website/issues. Every idea gets a reply.</p>\n</body></html>\n"
}
```

## Continual improvement

Keep the report examples in step with source tools as their checks, warning messages and validity limits evolve.
