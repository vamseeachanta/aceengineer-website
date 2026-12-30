# `padeye_check`

`padeye_check` returns the nominal pin bearing stress, the geometric two-plane pull-out shear area and the net area across the hole of a lifting padeye built up from a main plate and up to four pairs of cheek plates, and the load each plate takes in proportion to its thickness. It is ported from digitalmodel `lifting_lug.padeye_checks` (`padeye_bearing_stress`, `padeye_pullout_shear_area`, `padeye_net_tension_area`, `cheek_plate_load`). Supply the pin load in N, the pin and hole diameters in mm, and each plate's outer radius, effective thickness and count (1 for the main plate, 2 for a pair of cheek plates). The areas are geometric, not the design areas a code permits, and no allowable stress or verdict is applied. Shear and net-tension stresses and the weld checks are not engine outputs of this family, so they are left out, and the base section is not in this tool. Contact peaks, pin bending and hole ovalisation are not included.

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
