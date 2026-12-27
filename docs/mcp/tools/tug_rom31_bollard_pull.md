# `tug_rom31_bollard_pull`

`tug_rom31_bollard_pull` gives the bollard pull range of a harbour tug from its brake power and propeller system by Puertos del Estado ROM 3.1-99 (Spanish edition, free from puertos.es), 5.4.4, p. 159, values and section numbers only. The form is T_PF = K_PF W_R / 1000, with T_PF in t, W_R the brake power in CV (1 CV = 75 kgf m/s = 735.49875 W) and K_PF printed as a range for six propeller systems in two bands, 500-2000 CV and 2000-4000 CV. The pull is returned at both range ends and the mid value. The toolkit bollard-pull factor (t/kW) of the matching propulsion type (fixed pitch to conventional, with nozzle to conventional_nozzle, Schottel to asd, Voith-Schneider to tractor_vsp) is set against the ROM row as a ratio to the mid value; the toolkit factors are typical industry values without a cited source, and the two controllable-pitch rows have no toolkit counterpart. Outside 500 to 4000 CV the pull is not established. Not established: the pull at speed (figure 5.5 curves) and push or pull in directions other than ahead. It is a port of digitalmodel `tug.rom31_bollard_pull.bollard_pull_from_brake_power`, part of digitalmodel issue 7718. The example is the digitalmodel test tug.

Prompt:

> A fixed-pitch harbour tug has 1103.248125 kW of brake power. What bollard pull do the Spanish port recommendations (ROM) give for it, and how does the toolkit factor compare?

Arguments:

```json
{
  "brake_power_kw": 1103.248125,
  "propeller": "fixed_pitch"
}
```

Result:

```json
{
  "brake_power_kw": 1103.248125,
  "brake_power_cv": 1500,
  "propeller": "fixed_pitch",
  "rom_row": "Hélices de paso fijo",
  "band_cv": "500-2000",
  "kpf_min": 10,
  "kpf_mid": 10.5,
  "kpf_max": 11,
  "kpf_t_per_kw_min": 0.013596216173039043,
  "kpf_t_per_kw_mid": 0.014276026981690995,
  "kpf_t_per_kw_max": 0.014955837790342947,
  "bollard_pull_t_min": 15,
  "bollard_pull_t_mid": 15.75,
  "bollard_pull_t_max": 16.5,
  "toolkit_propulsion": "conventional",
  "toolkit_factor_t_per_kw": 0.011,
  "toolkit_bollard_pull_t": 12.135729375,
  "toolkit_ratio_to_rom_mid": 0.7705225,
  "toolkit_inside_rom_range": false,
  "status": "cited"
}
```

Warning: Pull at speed (figure 5.5 curves) and push or pull in directions other than ahead are not tabulated in 5.4.4: not established.

The tug has 1500 CV of brake power, in the 500-2000 CV band, where ROM 3.1-99 5.4.4 gives K_PF 10 to 11 t per 1000 CV for fixed-pitch propellers: a bollard pull of 15 to 16.5 t, 15.75 t at the mid value. The toolkit conventional factor 0.011 t/kW gives 12.136 t, 0.771 of the ROM mid value and below the ROM range.
