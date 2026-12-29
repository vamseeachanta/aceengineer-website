# `landing_string_screen`

`landing_string_screen` returns the static axial force ledger of a landing string hanging inside a marine riser. Sections are listed from the top down. From the payload at the bottom (an effective force, the weight in fluid of the hanger and completion) plus any overpull, it marches the effective tension up each section by its effective weight per metre, then gives the wall tension at both ends of every section from `Te = Tw - p_i A_i + p_o A_o`, with hydrostatic bore and annulus pressure and a bore pressure at the string top. Effective tension is continuous at a section boundary. Wall tension can change by `p_i ΔA_i - p_o ΔA_o`, which is zero when the pressure forces balance. It returns the axial wall stress at both ends, the axial-force stretch of each section and of the string, and the hook load `Tw(0) - p_s A_i(0)`. The stretch does not include the Poisson strain from pressure, and the result says so. Slip-crush, dynamic heave, bending, buckling and yield are not checked. Gravity and every density are inputs; the tool assumes none. The inputs below are those of the digitalmodel test case and describe no real string.

Prompt:

> An invented landing string has an upper section of 1,200 m of 0.168275 m pipe with a 0.0127 m wall over a lower section of 800 m of 0.1397 m pipe with a 0.0092 m wall, both steel at 7,850 kg per cubic metre with a modulus of 207,000,000,000 Pa. The bore fluid is 1,100 kg per cubic metre at a bore pressure of 20,000,000 Pa at the top, the annulus fluid 1,300 kg per cubic metre. The payload is 120,000 N in fluid, the overpull 0 N and gravity 9.80665 m per second squared. Give the hook load, the stretch and the wall tension at each end of both sections.

Arguments:

```json
{
  "sections": [
    {
      "od_m": 0.168275,
      "wall_m": 0.0127,
      "length_m": 1200,
      "steel_kg_m3": 7850,
      "modulus_pa": 207000000000.0
    },
    {
      "od_m": 0.1397,
      "wall_m": 0.0092,
      "length_m": 800,
      "steel_kg_m3": 7850,
      "modulus_pa": 207000000000.0
    }
  ],
  "payload_n": 120000,
  "g_m_s2": 9.80665,
  "bore_kg_m3": 1100,
  "annulus_kg_m3": 1300,
  "bore_pressure_pa": 20000000.0,
  "overpull_n": 0
}
```

Result:

```json
{
  "sections": [
    {
      "name": "S1",
      "depth_top_m": 0.0,
      "depth_bottom_m": 1200.0,
      "wall_area_m2": 0.006207166618944351,
      "effective_weight_n_per_m": 367.26328964166686,
      "effective_tension_top_n": 736404.3864574123,
      "effective_tension_bottom_n": 295688.43888741196,
      "wall_tension_top_n": 1057055.2130737975,
      "wall_tension_bottom_n": 483645.5839408203,
      "axial_stress_top_pa": 170295930.16685772,
      "axial_stress_bottom_pa": 77917287.16685772,
      "stretch_m": 0.7194586009672911
    },
    {
      "name": "S2",
      "depth_top_m": 1200.0,
      "depth_bottom_m": 2000.0,
      "wall_area_m2": 0.0037717961398999033,
      "effective_weight_n_per_m": 219.61054860926495,
      "effective_tension_top_n": 295688.43888741196,
      "effective_tension_bottom_n": 120000.0,
      "wall_tension_top_n": 441909.7901979267,
      "wall_tension_bottom_n": 209620.85081353254,
      "axial_stress_top_pa": 117161631.70198646,
      "axial_stress_bottom_pa": 55575869.70198646,
      "stretch_m": 0.33379227324439215
    }
  ],
  "hook_load_n": 736404.3864574123,
  "axial_stretch_m": 1.0532508742116833
}
```

The effective tension rises from 120,000 N at the bottom to 295,688.439 N at the section change and 736,404.386 N at the top. At 1,200 m the wall tension steps from 441,909.790 N in the lower section to 483,645.584 N in the upper one: the annulus pressure lifts the downward-facing shoulder and the bore pressure pushes the bore step down. The bore pressure at the top lifts the top cap, so the hook load is the top wall tension less 20 MPa on the upper bore area, 736,404.386 N. The axial-force stretch is 1.0533 m.
