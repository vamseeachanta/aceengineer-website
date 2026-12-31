# `write_report`

`write_report` checks earlier Deckhand replies and produces Markdown and self-contained HTML. Both answers show each step’s verdict and governing criterion. They list the largest utilisation separately. A failed check inside a result can decide the answer even when another check passes. For example, a buried pipe can pass water stability and fail download.

Both answers and compact print keep each spudcan’s `punch_through_flag`, preload, governing peak and screening warnings. The clay crust screen also supplies the margin (peak minus preload). The sand over clay screen supplies the preload utilisation. When resistance drops after the peak, the source flags possible punch-through as soon as preload reaches the peak, even at a utilisation of 1. A false flag does not establish installation acceptance.

The report reads `within limit` as a pass and `exceeds limit` as a failure for both `package_warpage_screen` (`limit.status`) and `package_thermal_resistance_stack` (`status`). Without a caller-supplied warpage limit, the source reports `not established` and the report gives no warpage verdict. Compact print keeps the failed check, the supplied limit and the source warnings alongside the governing substrate warpage or the junction temperature and its margin.

A false value fails the following checks and stays in the printed summary. A null rating decision means the source did not assess it.

- Generation capacity uses `n_plus_k.passes`, fault current uses `rating_satisfied` and power path uses `meets_n_plus_k`.
- Tolerance stack-up uses `worst_case.within_spec` and the CAD feature check uses `feasible`.
- Semi-submersible ballast uses `ballast.sufficient_with_one_unavailable` and the slack tank check uses `gm_effective_positive`.
- Critical power and cooling redundancy use the top-level `concurrently_maintainable`. A failed power check prints with the lost unit and its shortfall (`worst_single_failure`). A failed cooling check prints with the header type and each supplied subsystem. Comparison alternatives (`subsystems[i].comparison`) stay out of the answer.

In a code comparison the supplied values decide the verdict. The report labels alternative riser cut-offs as sensitivity cases and excludes them from the overall decision. A pass withheld for a unit check stays withheld.

Supply one to eight replies in order, with an optional title (up to 120 characters) and project label (up to 80). Both labels appear as single lines of plain text. Each tool validates its inputs again. The report checks the input hash, any review digest and the recomputed results and warnings, including workflow steps. A mismatch stops the report.

The full report contains the inputs and units, methods, references, edition basis, results, comparisons, warnings, assumptions and validity limits. For laminar line flow the report identifies Hagen-Poiseuille and states that there was no independent friction factor comparison. The Swamee-Jain and Colebrook-White comparison applies only when the source ran both methods.

Long reports print as a one-page summary with the complete answer and a blank review block. Each step’s printed results keep failed checks first. For spudcan steps the summary prints the load comparison and screening warnings in full. When unit advice is too long to fit, the summary says to check units and counts the omitted messages. The full report contains every warning, the resistance curve and the soil inputs. Read it before review. The call counts once and stores nothing.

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
  "markdown": "# Plate hole screen\n\nSteps: 1. Built by write_report from Deckhand results checked against their input hashes and recomputed.\n\n**Screening result. Verify with a qualified engineer before use.**\n\n## Answer\n\n- No step reports a utilisation or a pass/fail verdict: the results are listed per step and no overall verdict is given.\n\n## Inputs\n\n| Step | Input | Value | Unit |\n| --- | --- | --- | --- |\n| 1 | shape | ellipse |  |\n| 1 | semi_axis_a_mm | 20 | mm |\n| 1 | semi_axis_b_mm | 10 | mm |\n| 1 | load_angle_deg | 90 | deg |\n| 1 | remote_stress_mpa | 100 | MPa |\n| 1 | plate_width_mm | 400 | mm |\n\nInputs as given to each tool. Units are those of the tool field.\n\n## Step 1: hole_stress_concentration\n\nStress concentration at a circular or elliptical hole\n\n### Method\n\nTangential edge stress of a traction-free elliptical hole (semi-axes a along x, b along y) in an infinite linear-elastic plate under remote uniaxial stress S at angle β from the a-axis, with the edge point (a cos t, b sin t) and m = (a - b)/(a + b): σt/S = (1 - m² + 2m cos 2β - 2 cos 2(t - β)) / (1 + m² - 2m cos 2t) (Inglis 1913, conformal-mapping form). Kt is the largest σt/S over the edge, found on a 3600-cell grid with golden-section refinement, referred to the remote (gross) stress. Limits: Kt = 1 + 2a/b for β = 90°; Kt = 3 for a circle (Kirsch 1898). For a circle of diameter d in a plate of width W, the Heywood (1952) fit Kt,net = 2 + (1 - d/W)³ on the net-section stress and kt_finite_width = Kt,net / (1 - d/W) on the remote stress are given beside the infinite-plate kt.\n\n### References\n\n- Inglis, C.E. (1913). Stresses in a plate due to the presence of cracks and sharp corners. Transactions of the Institution of Naval Architects 55, 219-241.\n- Kirsch, G. (1898). Die Theorie der Elastizitaet und die Beduerfnisse der Festigkeitslehre. Zeitschrift des Vereines deutscher Ingenieure 42, 797-807.\n- Heywood, R.B. (1952). Designing by Photoelasticity. Finite-width fit Kt,net = 2 + (1 - d/W)^3, as given by the Hong Kong Polytechnic University AAE Virtual Lab page 'Stress concentration' (section 'Why the edge works hardest', item 3), https://www.polyu.edu.hk/aae/AAEVirtualLab/modules/fatigue-crack-growth/stress-concentration.html, retrieved 25 Dec 2026.\n\n### Results\n\n| Result | Value |\n| --- | --- |\n| kt | 5 |\n| kt_min | -1 |\n| peak_stress_mpa | 500 |\n| max_tensile_stress_mpa | 500 |\n| max_compressive_stress_mpa | -100 |\n| peak_eccentric_angle_deg | 0 |\n| peak_point_x_mm | 20 |\n| peak_point_y_mm | 0 |\n| peak_polar_angle_deg | 0 |\n| hole_width_across_load_mm | 40 |\n| width_ratio | 10 |\n| kt_finite_width | null |\n| kt_net_finite_width | null |\n| peak_stress_finite_width_mpa | null |\n\n### Warnings\n\n- None.\n\ninput_hash sha256:57d914ecbc2f48a6e911c085b89c7182936f7a3502955437bce3d97c8e66fe0e; code aceengineer 1.0.0, https://github.com/vamseeachanta/aceengineer-website/blob/main/mcp-server/tools/hole-stress-concentration.js\n\n## Assumptions and validity range\n\n### Step 1: hole_stress_concentration\n\n- Compare these values with the source: semi_axis_a_mm read as 20 mm; semi_axis_b_mm read as 10 mm; load_angle_deg read as 90 deg; remote_stress_mpa read as 100 MPa; plate_width_mm read as 400 mm. A wrong unit that still gives an ordinary size is not detected.\n- Infinite, isotropic, linear-elastic plate; the hole edge is traction-free; plane stress.\n- One remote in-plane uniaxial stress; a biaxial or shear state needs superposition by the caller.\n- kt and kt_finite_width are referred to the remote gross stress; kt_net_finite_width to the net-section stress.\n- kt_finite_width is for a central circular hole in a strip loaded along its length.\n- This tool does not calculate the finite-width correction for elliptical holes. A separate analysis is required for that correction. The tool warns when the plate spans fewer than 5 hole widths across the load.\n- The Heywood fit is stated to agree with Howland within about 2 % up to d/W = 0.7; above 0.7 it is warned. The comparison with Howland values is not established here.\n- Elastic only: local yielding at the edge, notch sensitivity for fatigue and holes near other holes or edges are excluded.\n- The result is a screen and approves no design. No pass or fail is given.\n- Ordinary ranges, outside which the result carries a unit warning: remote_stress_mpa -1000 to 1000 MPa.\n\n## Review\n\nFor the engineer who reviews this report. Deckhand never fills it in.\n\n| Field | Entry |\n| --- | --- |\n| Reviewer |  |\n| Date |  |\n| Decision |  |\n\nScreening result. Verify with a qualified engineer before use.\n\n## Continual improvement\n\nSend feedback or ideas for Deckhand through the idea form on https://www.aceengineer.com/mcp/ or as an issue at https://github.com/vamseeachanta/aceengineer-website/issues. Every idea gets a reply.\n",
  "html": "<!DOCTYPE html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><title>Plate hole screen</title><style>body{font-family:Georgia,serif;max-width:46rem;margin:1.5rem auto;padding:0 1rem;color:#111;line-height:1.4;font-size:11pt}h1{font-size:1.5rem}h2{font-size:1.15rem;border-bottom:1px solid #999;margin-top:1.4rem}h3{font-size:1rem;margin-bottom:.2rem}table{border-collapse:collapse;width:100%;margin:.4rem 0}th,td{border:1px solid #999;padding:.2rem .4rem;text-align:left;vertical-align:top}td:nth-child(3){font-variant-numeric:tabular-nums}.print{display:none}body{overflow-wrap:anywhere}@page{margin:8mm}@media print{.screen{display:none}.print{display:block}body{margin:0;padding:0;max-width:none;columns:2;column-gap:5mm;font:7.5pt/1.08 \"Liberation Serif\",\"Times New Roman\",serif}h1{font:bold 13pt Arial,sans-serif;margin:0 0 2pt;column-span:all}h2{font:bold 9pt Arial,sans-serif;margin:4pt 0 2pt}h3{font:bold 7.5pt Arial,sans-serif;margin:2pt 0 1pt}h2,h3{break-after:avoid}ul{padding-left:10pt;margin:1pt 0}p,table{margin:1.5pt 0}th,td{padding:.25pt 1.8pt}td:first-child:nth-last-child(2){width:40%}.print th{width:12%}tr,footer{break-inside:avoid}footer td{height:12pt}footer td:first-child{width:27%}}</style></head><body>\n<h1>Plate hole screen</h1>\n<p>Steps: 1. Built by write_report from Deckhand results checked against their input hashes and recomputed.</p>\n<p><strong>Screening result. Verify with a qualified engineer before use.</strong></p>\n<h2>Answer</h2>\n<ul><li>No step reports a utilisation or a pass/fail verdict: the results are listed per step and no overall verdict is given.</li></ul>\n<h2>Inputs</h2>\n<table><thead><tr><th>Step</th><th>Input</th><th>Value</th><th>Unit</th></tr></thead><tbody><tr><td>1</td><td>shape</td><td>ellipse</td><td></td></tr><tr><td>1</td><td>semi_axis_a_mm</td><td>20</td><td>mm</td></tr><tr><td>1</td><td>semi_axis_b_mm</td><td>10</td><td>mm</td></tr><tr><td>1</td><td>load_angle_deg</td><td>90</td><td>deg</td></tr><tr><td>1</td><td>remote_stress_mpa</td><td>100</td><td>MPa</td></tr><tr><td>1</td><td>plate_width_mm</td><td>400</td><td>mm</td></tr></tbody></table>\n<p>Inputs as given to each tool. Units are those of the tool field.</p>\n<h2>Step 1: hole_stress_concentration</h2>\n<p>Stress concentration at a circular or elliptical hole</p>\n<h3>Method</h3>\n<p>Tangential edge stress of a traction-free elliptical hole (semi-axes a along x, b along y) in an infinite linear-elastic plate under remote uniaxial stress S at angle β from the a-axis, with the edge point (a cos t, b sin t) and m = (a - b)/(a + b): σt/S = (1 - m² + 2m cos 2β - 2 cos 2(t - β)) / (1 + m² - 2m cos 2t) (Inglis 1913, conformal-mapping form). Kt is the largest σt/S over the edge, found on a 3600-cell grid with golden-section refinement, referred to the remote (gross) stress. Limits: Kt = 1 + 2a/b for β = 90°; Kt = 3 for a circle (Kirsch 1898). For a circle of diameter d in a plate of width W, the Heywood (1952) fit Kt,net = 2 + (1 - d/W)³ on the net-section stress and kt_finite_width = Kt,net / (1 - d/W) on the remote stress are given beside the infinite-plate kt.</p>\n<h3>References</h3>\n<ul><li>Inglis, C.E. (1913). Stresses in a plate due to the presence of cracks and sharp corners. Transactions of the Institution of Naval Architects 55, 219-241.</li><li>Kirsch, G. (1898). Die Theorie der Elastizitaet und die Beduerfnisse der Festigkeitslehre. Zeitschrift des Vereines deutscher Ingenieure 42, 797-807.</li><li>Heywood, R.B. (1952). Designing by Photoelasticity. Finite-width fit Kt,net = 2 + (1 - d/W)^3, as given by the Hong Kong Polytechnic University AAE Virtual Lab page 'Stress concentration' (section 'Why the edge works hardest', item 3), https://www.polyu.edu.hk/aae/AAEVirtualLab/modules/fatigue-crack-growth/stress-concentration.html, retrieved 25 Dec 2026.</li></ul>\n<h3>Results</h3>\n<table><thead><tr><th>Result</th><th>Value</th></tr></thead><tbody><tr><td>kt</td><td>5</td></tr><tr><td>kt_min</td><td>-1</td></tr><tr><td>peak_stress_mpa</td><td>500</td></tr><tr><td>max_tensile_stress_mpa</td><td>500</td></tr><tr><td>max_compressive_stress_mpa</td><td>-100</td></tr><tr><td>peak_eccentric_angle_deg</td><td>0</td></tr><tr><td>peak_point_x_mm</td><td>20</td></tr><tr><td>peak_point_y_mm</td><td>0</td></tr><tr><td>peak_polar_angle_deg</td><td>0</td></tr><tr><td>hole_width_across_load_mm</td><td>40</td></tr><tr><td>width_ratio</td><td>10</td></tr><tr><td>kt_finite_width</td><td>null</td></tr><tr><td>kt_net_finite_width</td><td>null</td></tr><tr><td>peak_stress_finite_width_mpa</td><td>null</td></tr></tbody></table>\n<h3>Warnings</h3>\n<ul><li>None.</li></ul>\n<p class=\"screen\">input_hash sha256:57d914ecbc2f48a6e911c085b89c7182936f7a3502955437bce3d97c8e66fe0e; code aceengineer 1.0.0, https://github.com/vamseeachanta/aceengineer-website/blob/main/mcp-server/tools/hole-stress-concentration.js</p>\n<h2>Assumptions and validity range</h2>\n<h3>Step 1: hole_stress_concentration</h3>\n<ul><li class=\"screen\">Compare these values with the source: semi_axis_a_mm read as 20 mm; semi_axis_b_mm read as 10 mm; load_angle_deg read as 90 deg; remote_stress_mpa read as 100 MPa; plate_width_mm read as 400 mm. A wrong unit that still gives an ordinary size is not detected.</li><li>Infinite, isotropic, linear-elastic plate; the hole edge is traction-free; plane stress.</li><li>One remote in-plane uniaxial stress; a biaxial or shear state needs superposition by the caller.</li><li>kt and kt_finite_width are referred to the remote gross stress; kt_net_finite_width to the net-section stress.</li><li>kt_finite_width is for a central circular hole in a strip loaded along its length.</li><li>This tool does not calculate the finite-width correction for elliptical holes. A separate analysis is required for that correction. The tool warns when the plate spans fewer than 5 hole widths across the load.</li><li>The Heywood fit is stated to agree with Howland within about 2 % up to d/W = 0.7; above 0.7 it is warned. The comparison with Howland values is not established here.</li><li>Elastic only: local yielding at the edge, notch sensitivity for fatigue and holes near other holes or edges are excluded.</li><li>The result is a screen and approves no design. No pass or fail is given.</li><li>Ordinary ranges, outside which the result carries a unit warning: remote_stress_mpa -1000 to 1000 MPa.</li></ul>\n<footer><h2>Review</h2>\n<p>For the engineer who reviews this report. Deckhand never fills it in.</p>\n<table><thead><tr><th>Field</th><th>Entry</th></tr></thead><tbody><tr><td>Reviewer</td><td></td></tr><tr><td>Date</td><td></td></tr><tr><td>Decision</td><td></td></tr></tbody></table>\n<p>Screening result. Verify with a qualified engineer before use.</p>\n<h2>Continual improvement</h2>\n<p>Send feedback or ideas for Deckhand through the idea form on https://www.aceengineer.com/mcp/ or as an issue at https://github.com/vamseeachanta/aceengineer-website/issues. Every idea gets a reply.</p></footer>\n</body></html>\n"
}
```

## Continual improvement

When a source tool adds a verdict, check that both answers and an eight-step print summary preserve it with the evidence for any failure.
