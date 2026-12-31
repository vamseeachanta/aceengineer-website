# `cad_feature_feasibility_check`

`cad_feature_feasibility_check` screens part features for design for manufacture against the published Protolabs design-guideline limits for one process, and returns each breach with its rule, value, limit, severity and source.

- Sheet metal requires uniform stock from 0.609 to 6.35 mm. For thickness t, the recommended hole diameter is at least t. Edge clearance is at least 1.5748 mm through 0.9144 mm stock and 3.175 mm above that thickness. A flange must be at least 4 t long. The minimum notch width is max(t, 1.016 mm) and the minimum tab width is max(2 t, 3.2 mm). Both lengths are limited to 5 widths.
- Injection moulding requires at least 3° of draft for light texture and 5° for heavy texture. The screen advises 0.5° for an untextured surface and 3° for a shutoff. It checks walls against the material chart for 13 plastics at 25.4 mm/in and recommends 40–60% of the wall thickness for ribs and bosses. The wall chart accepts both Long-fiber reinforced plastics and Long-fiber reinforced, with a minimum of 1.905 mm.
- Machining checks hole depth against both 6 diameters and the [factory milling reach](https://www.protolabs.com/services/cnc-machining/cnc-milling/design-guidelines/) of 50.8 mm per side. A deeper hole needs confirmation of two-sided access or another process. The wall and pocket checks use a minimum thickness of 0.5 mm and a maximum depth of 51 mm.

Mandatory limits produce errors. Recommendations and practical limits produce warnings. A part is feasible when no error remains. A value on a limit meets it. This screen extends digitalmodel `specialized.manufacturing.dfm_check.cad_feature_feasibility_check` (issue 8063) with the stock, texture, clearance, ratio and reach checks above. It omits draft by depth, hole-to-bend distance, corner radii and other fabricators' rules. Materials outside the chart appear under `not_checked`.

The inputs below are a synthetic bracket.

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
