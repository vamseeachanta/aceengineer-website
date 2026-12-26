# `liquid_cooling_loop_screen`

`liquid_cooling_loop_screen` is a hand check of a direct-to-chip technology cooling loop before CFD. The coolant flow for the heat load comes from the energy balance Q = m cp dT, with water properties from the NIST Chemistry WebBook (SRD 69, water at 0.101325 MPa, 15 to 60 degC, linear between 1 degC rows) at the mean of supply and return temperature, or the caller's stated properties and their source. Each segment loses (f L/D + K) rho V^2/2 with the Darcy friction factor from Colebrook-White (64/Re below Re 2300; 2300 to 4000 is flagged as transitional). Parallel branches between one supply and one return header share one pressure drop, found by nested bisection so that the branch flows sum to the total. A tabulated pump curve gives the operating point against the system curve of the same branches. The junction temperature is the return temperature plus the cold-plate resistance times the chip power, and the ASHRAE TC9.9 liquid-cooling class (W17 to W45, W+) is named for the facility supply, or the loop supply. Not established: glycol mixture properties, header, CDU and quick-disconnect losses, pump efficiency and power. It is a port of digitalmodel `thermal.liquid_cooling_loop.liquid_cooling_loop_screen`, part of digitalmodel issue 8058.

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
  "loop_pressure_drop_kpa": 37.5494957584947,
  "flow_imbalance_ratio": 1,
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
