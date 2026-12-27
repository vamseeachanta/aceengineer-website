# `cad_feature_feasibility_check`

`cad_feature_feasibility_check` screens part features for design for manufacture against the published Protolabs design-guideline limits for one process, and returns each breach with its rule, value, limit, severity and source. Sheet metal: hole diameter at least the stock thickness t, hole edge distance at least 1.574 mm for stock up to 0.914 mm and 3.175 mm above, flange length at least 4 t (must), notch width at least max(t, 1.016 mm) and tab width at least max(2 t, 3.2 mm), each at most 5 widths long (must). Injection moulding: wall thickness within the Protolabs chart range of the material (13 plastics, inches converted at 25.4 mm/in), draft at least 0.5, 3, 5 or 3 degrees for no texture, light, heavy or shutoff, rib and boss at most 0.6 of the wall. Machining: hole depth at most 6 diameters, wall at least 0.5 mm, pocket depth at most 51 mm. Protolabs requires at least 3° for light texture and 5° for heavy texture. A smaller angle makes the part infeasible. The untextured and shutoff draft checks give warnings. The wall chart accepts both Long-fiber reinforced plastics and Long-fiber reinforced, with a minimum of 1.905 mm. Wall range breaches give warnings. A value on a limit meets it. The part is feasible when no error remains. It is a port of digitalmodel `specialized.manufacturing.dfm_check.cad_feature_feasibility_check`, part of digitalmodel issue 8063. Not checked: the draft-by-depth table, hole-to-bend distance, corner radii and other fabricators' rules; a material outside the chart is listed under not_checked. The inputs below are a synthetic bracket.

Prompt:

> A sheet-metal bracket 1.5 mm thick has a 1.0 mm hole 4.0 mm from the edge, a 5.0 mm flange and a tab 4.0 mm wide and 12.0 mm long. Which features breach the fabricator's design-guideline limits?

Arguments:

```json
{
  "process": "sheet_metal",
  "features": [
    {
      "type": "hole",
      "diameter": 1,
      "thickness": 1.5,
      "edge_distance": 4
    },
    {
      "type": "flange",
      "length": 5,
      "thickness": 1.5
    },
    {
      "type": "tab",
      "width": 4,
      "length": 12,
      "thickness": 1.5
    }
  ]
}
```

Result:

```json
{
  "process": "sheet_metal",
  "feasible": false,
  "violations": [
    {
      "feature": 0,
      "rule": "hole_diameter_min",
      "value": 1,
      "limit": 1.5,
      "severity": "warning",
      "source": "Protolabs, Sheet Metal Fabrication Design Guidelines, https://www.protolabs.com/services/sheet-metal-fabrication/design-guidelines/"
    },
    {
      "feature": 1,
      "rule": "flange_length_min",
      "value": 5,
      "limit": 6,
      "severity": "error",
      "source": "Protolabs, Sheet Metal Fabrication Design Guidelines, https://www.protolabs.com/services/sheet-metal-fabrication/design-guidelines/"
    }
  ],
  "violation_count": 2,
  "not_checked": []
}
```

The 1.0 mm hole is below the 1.5 mm stock (warning), and the 5.0 mm flange is below 4 x 1.5 = 6.0 mm (error), so the part is not feasible. The tab passes: 4.0 mm is at least max(3.0, 3.2) = 3.2 mm and 12.0 mm is at most 5 x 4.0 = 20 mm.
