# `padeye_check`

`padeye_check` returns nominal pin bearing stress, two-plane pull-out shear area, net area across the hole and the load on each plate of a lifting padeye. Each plate takes load in proportion to its effective thickness.

Both areas use the full plate width outside the hole. [AISC ASD (1989), D3.2, p. 5-41](https://www.aisc.org/globalassets/aisc/manual/15th-ed-ref-list/specification-for-structural-steel-buildings-allowable-stress-design-and-plastic-design.pdf#page=31) is assumed to limit the transverse width that can count for a pin-connected plate (clause text not confirmed: the publisher PDF refused access). The tool applies no width limits or allowable stresses and gives no verdict. Use the design area and allowable stress from the governing code.

## Inputs

Supply finite numbers within the following schema limits. Through the server, a text that is exactly a plain number (for example "90") is read as that number; any other text is refused. A direct call to `compute` takes JSON numbers only. The server allows for rounding at inclusive bounds.

- `load_n` is the pin load from 0 to 1,000,000,000 N.
- Dimensions are positive and at most 10,000 mm. The hole diameter must be at least the pin diameter.
- Supply 1 to 5 entries in `plates`. Each entry gives the outer radius from the hole centre and the effective thickness. Each radius must exceed half the hole diameter.
- `count` is an integer from 1 to 4 per entry and defaults to 1. A main plate and a pair of identical cheek plates can be entered as two entries with counts 1 and 2. The tool does not require plates to come in pairs.

## Method

The tool ports `padeye_bearing_stress`, `padeye_pullout_shear_area`, `padeye_net_tension_area` and `cheek_plate_load` from digitalmodel `lifting_lug.padeye_checks`. It omits shear and net-tension stresses, weld and base checks, contact peaks, pin bending and hole ovalisation.

## Hand calculation

Prompt:

> A padeye carries a pin load of 500000 N on a 90 mm pin in a 94 mm hole. The main plate has a 180 mm radius and is 40 mm thick, with two 20 mm cheek plates of 150 mm radius. Find the pin bearing stress and the pull-out area.

Arguments:

```json
{
  "load_n": 500000,
  "pin_mm": 90,
  "hole_mm": 94,
  "plates": [
    {
      "radius_mm": 180,
      "thickness_mm": 40,
      "count": 1
    },
    {
      "radius_mm": 150,
      "thickness_mm": 20,
      "count": 2
    }
  ]
}
```

Result:

```json
{
  "total_thickness_mm": 80,
  "bearing_stress_mpa": 69.44444444444444,
  "pullout_shear_area_mm2": 18880,
  "net_tension_area_mm2": 18880,
  "plates": [
    {
      "radius_mm": 180,
      "thickness_mm": 40,
      "count": 1,
      "load_n": 250000
    },
    {
      "radius_mm": 150,
      "thickness_mm": 20,
      "count": 2,
      "load_n": 125000
    }
  ]
}
```

Hand check: total thickness 40 + 2 x 20 = 80 mm; bearing 500,000 / (90 x 80) = 69.444 MPa; pull-out area 2 x ((180 - 47) x 40 + 2 x (150 - 47) x 20) = 18,880 mm2; net area (360 - 94) x 40 + 2 x (300 - 94) x 20 = 18,880 mm2; one cheek plate 500,000 x 20 / 80 = 125,000 N.

Warning: nominal stresses and geometric areas only: contact peaks, pin bending, hole ovalisation, the design area a code permits beyond the hole and every allowable stress are not covered

## Continual improvement

Check the hand calculation against an independent published worked example when one is available.
