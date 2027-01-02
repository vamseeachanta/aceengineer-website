# `liquid_cooling_loop_screen`

`liquid_cooling_loop_screen` is a hand check of a direct-to-chip technology cooling loop before CFD. The coolant flow for the heat load comes from the energy balance Q = m cp dT, with water properties from the NIST Chemistry WebBook (SRD 69, water at 0.101325 MPa, 15 to 60 degC, linear between 1 degC rows) at the mean of supply and return temperature; supply and return must both lie within the table. Each segment loses (f L/D + K) rho V^2/2 with the Darcy friction factor from Colebrook-White (64/Re below Re 2300; 2300 to 4000 is flagged as transitional). Parallel branches between one supply and one return header share one pressure drop, found by nested bisection so that the branch flows sum to the total. When a branch sits on the friction jump at Re 2300 and the branch drops differ by more than 1e-6 of the shared drop, the split, the loop drop and the pump point are not established. A tabulated pump curve gives the operating point against the system curve of the same branches, checked at both ends of the final bracket. For one branch the junction temperature is the return temperature plus the cold-plate resistance times the chip power; for parallel branches it is not established, because the mixed return does not give the hottest outlet. The ASHRAE TC9.9 liquid-cooling class (W17 to W45, W+) is named for the facility supply, or the loop supply, and is not established below 2 degC. Not established here: glycol (the engine's PG25 and PG50 are not inputs of this tool), header, CDU and quick-disconnect losses, pump efficiency and power. It is a port of digitalmodel `thermal.liquid_cooling_loop.liquid_cooling_loop_screen`, part of digitalmodel issue 8058.

Prompt:

> A 100 kW direct-to-chip rack loop runs water from 30 degC with a 10 K rise through two equal branches, each 10 m of 0.025 m smooth tube (roughness 0.0000015 m) with a minor-loss K of 5. What flow and pressure drop does it need?

Arguments:

```json
{
  "it_load_kw": 100,
  "supply_temp_c": 30,
  "target_dt_c": 10,
  "branches": [
    {
      "segments": [
        {
          "length_m": 10,
          "diameter_m": 0.025,
          "roughness_m": 0.0000015
        }
      ],
      "k_factor": 5
    },
    {
      "segments": [
        {
          "length_m": 10,
          "diameter_m": 0.025,
          "roughness_m": 0.0000015
        }
      ],
      "k_factor": 5
    }
  ]
}
```

Result:

```json
{
  "coolant": "water",
  "coolant_evaluated_at_c": 35,
  "density_kg_m3": 994.033,
  "cp_j_kgk": 4179.26,
  "dynamic_viscosity_pa_s": 0.000719126,
  "mass_flow_kg_s": 2.3927680977015067,
  "total_flow_lpm": 144.42788706420248,
  "total_flow_gpm": 38.153811343501246,
  "loop_pressure_drop_kpa": 37.549495758494714,
  "flow_imbalance_ratio": 1,
  "split_established": true,
  "split_max_residual_kpa": 0,
  "branches": [
    {
      "flow_lpm": 72.21394353210124,
      "flow_gpm": 19.076905671750623,
      "flow_fraction": 0.5,
      "pressure_drop_kpa": 37.549495758494714,
      "segments": [
        {
          "velocity_m_s": 2.451883962302489,
          "reynolds": 84729.71255035383,
          "friction_factor": 0.01891763467682168,
          "regime": "turbulent",
          "pressure_drop_kpa": 37.549495758494714
        }
      ]
    },
    {
      "flow_lpm": 72.21394353210124,
      "flow_gpm": 19.076905671750623,
      "flow_fraction": 0.5,
      "pressure_drop_kpa": 37.549495758494714,
      "segments": [
        {
          "velocity_m_s": 2.451883962302489,
          "reynolds": 84729.71255035383,
          "friction_factor": 0.01891763467682168,
          "regime": "turbulent",
          "pressure_drop_kpa": 37.549495758494714
        }
      ]
    }
  ],
  "pump_flow_lpm": null,
  "pump_flow_gpm": null,
  "pump_pressure_kpa": null,
  "pump_residual_kpa": null,
  "pump_flow_margin_pct": null,
  "pump_meets_required_flow": null,
  "return_temp_c": 40,
  "approach_temp_k": null,
  "junction_temp_c": null,
  "junction_headroom_k": null,
  "ashrae_class": "W32",
  "ashrae_temperature_c": 30,
  "ashrae_temperature_basis": "supply_temp_c",
  "not_established": [
    "header, CDU and quick-disconnect pressure losses (not modelled)",
    "pump operating point (no pump_curve given)",
    "junction temperature (needs coldplate_thermal_resistance_c_per_w and chip_power_w)",
    "CDU approach temperature (no facility_supply_temp_c given)"
  ]
}
```

Warning: not established: header, CDU and quick-disconnect pressure losses (not modelled)

Warning: not established: pump operating point (no pump_curve given)

Warning: not established: junction temperature (needs coldplate_thermal_resistance_c_per_w and chip_power_w)

Warning: not established: CDU approach temperature (no facility_supply_temp_c given)

Water at the 35 degC mean (994.033 kg/m³, 4,179.26 J/(kg K)) carries 100 kW with a 10 K rise at 2.393 kg/s, 144.4 L/min. The two equal branches take half each, at 2.452 m/s and Re 84730, so the loop drop is 37.549 kPa. The 30 degC supply falls in ASHRAE class W32. Header and CDU losses are not included.

Hand check of this example: m = 100000 / (4179.26 x 10) = 2.39277 kg/s and Q = 2.39277 / 994.033 = 2.40713e-3 m³/s. Each branch carries 1.20357e-3 m³/s through 4.90874e-4 m², so V = 2.45188 m/s and Re = 994.033 x 2.45188 x 0.025 / 0.000719126 = 84,730. Colebrook-White at ε/D = 6e-5 gives f = 0.0189176. With ρV²/2 = 2,987.93 Pa, friction is 0.0189176 x 400 x 2,987.93 = 22.610 kPa and the K of 5 adds 14.940 kPa, 37.549 kPa in all.

## Reading the reports

An equal pressure drop across the branches establishes the flow split. The pump and junction checks depend on separate inputs.

- With a pump curve, `write_report` shows whether the pump meets the required flow. A missing operating point leaves that check unresolved.
- With a junction limit, `write_report` flags negative or unknown headroom. Zero headroom means the temperature equals the limit. A junction within a relative 1e-9 of the limit counts as on it, so 28 + 0.07 × 1,100 = 105 °C against a 105 °C limit gives zero headroom and passes.
- The printable report compares pump flow with the required minimum and junction temperature with the supplied maximum. It plots only comparisons with both values available. The summary names each failed or unresolved check.

The printable report shows temperature readings in °C and headroom in K. It uses [absolute temperatures in kelvin](https://www.nist.gov/pml/owm/si-units-temperature) for the junction ratio and percentage. For example, a 60 °C junction against an 85 °C limit has 25 K of headroom. The ratio is 333.15 / 358.15 = 0.9302 and the headroom is 100 × 25 / 358.15 = 6.98%.

When both checks have results, the larger of the junction ratio and required flow divided by delivered flow governs. The pump bar shows delivered flow divided by required flow, so a bar below one falls short of the minimum.

Keep one branch of the 100 kW example and assume a pump curve of `[[0, 300], [300, 0]]` in L/min and kPa. The pump delivers 150.197140 L/min against 144.427887 L/min required. The bar reads 1.04 and the flow margin is +3.995%. The small-margin warning shows the share of delivered flow that the loop needs, 100 × 144.427887 / 150.197140 = 96.2%.

The printable report shows a failure even if another check is unresolved. Otherwise, an unresolved check gives “Verdict withheld”. Any measured margin remains visible. If every requested check is unresolved, the margin also reads “Unresolved”.

Omitting the pump curve or junction limit leaves that comparison out of both reports. Only omitting both gives “No limit checked”.

## Continual improvement

Extend the comparison tests if the tool adds branch heat loads or series losses.
