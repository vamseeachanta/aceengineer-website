# `tug_rom31_beam_coefficients`

`tug_rom31_beam_coefficients` gives the beam (90 deg) wind and current force coefficients and yaw moment coefficients of a ship from Puertos del Estado ROM 3.1-99 (Spanish edition, free from puertos.es), values and table numbers only. The wind coefficient is the Table 4.1 simplified-form factor C_VF (1.0 to 1.3, 1.3 without model tests) on the lateral wind area A_LV, and the wind yaw coefficient about the centre of gravity is K_ev C_VF with the Table 4.1 K_ev at 90 deg by superstructure position and loading, yaw arm the overall length. The current coefficient is C_CT (Table 4.2, 1.00 in deep water to 6.00 at depth/draft 1.00) plus the Table 4.3 friction part C_r (Lpp + 2D) B / (Lpp D), on A_LC = Lpp D; K_ec is 0 at 90 deg. Given the centre of gravity forward of midships x_g, both yaw coefficients move to midships by (x_g / L) C_y. The outputs `wind_area_m2`, `wind_cy`, `wind_cn`, `cur_area_m2`, `cur_cy`, `cur_cn` and `length_m` are the drag-form inputs of `tug_push_alongside`. The spread is C_VF 1.0 to 1.3 with the general-form C_VT 1.25 inside it, the ballast and full-load K_ev rows, and C_r 0.001 (new) to 0.004 (in service). The 5.7.3 a) holding factor 1.25 and the ROM densities (air 1.225, salt water 1030 kg/m3) are reported, not applied. Give either `c_ct` or `water_depth_m`. With `water_depth_m`, C_CT is interpolated linearly in the Table 4.2 graph readings (p. 134) from depth/draft 1.2 (5.46) to 7.0 (1.06), and the deep-water 1.00 is assumed beyond 7.0; `c_ct_uncertainty` is the reading uncertainty, and the readings are assumed pending verification against the printed ROM 3.1-99. Below depth/draft 1.2 the value is not established and the depth is refused. `tug_rom31_current_factor` reads the same shared curve and returns C_CT with its uncertainty on its own. It is a port of digitalmodel `tug.rom31_beam_coefficients.beam_coefficients` and `current_transverse_factor`, part of digitalmodel issue 7718. Not established: C_CT below depth/draft 1.2; the Table 4.1 general form as printed; the tug push fractions in waves and with speed (Figure 5.05). The digitalmodel example combines destroyer windage from UFC 4-159-03 (2020) Figure 4-5 with the FFG-7 hull from Figure 4-11 and a generic overall length of 135.6 m. Figure 4-11 gives a 124.36 m waterline length (LwL). For this example, we assume Lpp = LwL.

Prompt:

> A ship 135.6 m overall with an 11.58 m beam and 4.389 m draft shows 2239 square metres to the wind. Assume the length between perpendiculars equals the 124.36 m waterline length. Its superstructure is centred, it is at full load, and in deep water the current pressure factor C_CT is 1. What are its beam wind and current force and yaw coefficients for a tug push screen by the Spanish port recommendations ROM?

Arguments:

```json
{
  "wind_area_m2": 2239,
  "loa_m": 135.6,
  "superstructure": "centred",
  "loading": "full_load",
  "c_ct": 1,
  "lpp_m": 124.36,
  "beam_m": 11.58,
  "draft_m": 4.389
}
```

Result:

```json
{
  "wind_area_m2": 2239,
  "wind_cy": 1.3,
  "wind_cn": 0.026000000000000002,
  "wind_cy_cvf_1_0": 1,
  "wind_cy_cvf_1_3": 1.3,
  "wind_cn_low": -0.026000000000000002,
  "wind_cn_high": 0.026000000000000002,
  "wind_kev": 0.02,
  "cur_area_m2": 545.81604,
  "cur_cy": 1.011298590931846,
  "cur_cn": 0,
  "cur_cy_new_hull": 1.0028246477329614,
  "cur_cy_in_service": 1.011298590931846,
  "cur_friction_part": 0.01129859093184583,
  "c_ct": 1,
  "c_ct_status": "given",
  "c_ct_uncertainty": null,
  "depth_draft_ratio": null,
  "length_m": 135.6,
  "yaw_about": "centre_of_gravity",
  "holding_load_factor": 1.25,
  "air_density_kg_m3": 1.2249999999999999,
  "water_density_kg_m3": 1030
}
```

Warning: The yaw coefficients are about the centre of gravity (Tables 4.1 and 4.2); the transfer to midships, which tug_push_alongside uses, needs cg_fwd_m, which was not given.

Warning: C_CT = 1 is a caller input; the C_CT curve against depth/draft (Table 4.2 graph, p. 134) is used only when water_depth_m is given instead.

Warning: The Table 4.1 general form as printed repeats C_VL cos^2 in its second term; its beam value rests on the C_VT definition (1.25 at 90 deg) only.

Warning: The tug push-mode loss with speed (ROM 3.1-99 Figure 5.05) is a curve, not transcribed; push fractions in waves and with speed are not established.

Warning: ROM densities are air 1.225 kg/m3 and salt water 1030 kg/m3; tug_push_alongside uses its own defaults (1.222 and 1025), so its forces differ from ROM forces by those ratios.

The beam wind force coefficient is 1.3 on 2239 square metres (1.0 to 1.3 over C_VF), and the wind yaw coefficient is 0.026 about the centre of gravity (K_ev 0.02, centred superstructure, full load; -0.026 in ballast). The beam current force coefficient is 1.011 on 545.816 square metres in deep water (C_CT 1.00 plus friction 0.0113; 1.003 for a new hull), with no current yaw at 90 deg. These feed `tug_push_alongside` as `wind_cy`, `cur_cy` and the other drag-form inputs; give `cg_fwd_m` to move the yaw to midships.
