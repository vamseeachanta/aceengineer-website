# Worked examples for the AceEngineer MCP tools

One worked example for each tool: a prompt to type, the `tools/call` arguments the assistant should send, and the result the server returns. Install the server first with [INSTALL.md](INSTALL.md).

The numbers are the first reference case of each tool in `tests/js/fixtures/mcp-golden.json`, shown unrounded. `tests/js/mcp-examples.test.js` fails if a number here differs from that file or if a tool has no example. The reply also carries the method, references, assumptions and validity range, which are not repeated here.

Every reply shows this notice: "Screening result. Verify with a qualified engineer before use."

| Tool | Example |
|---|---|
| `sn_fatigue_life` | [reference case, F in air at 25 mm](#sn_fatigue_life) |
| `weather_window` | [reference case](#weather_window) |
| `cathodic_protection_anode_design` | [reference case, stand-off, 2010](#cathodic_protection_anode_design) |
| `decline_and_eur` | [reference case, exponential](#decline_and_eur) |
| `bsee_production_lookup` | [reference case, field GC478 2023 to 2024](#bsee_production_lookup) |
| `pipe_burst` | [X65, 12.75 in OD, 0.5 in wall](#pipe_burst) |
| `submerged_pipe_weight` | [empty, single coating](#submerged_pipe_weight) |
| `mooring_catenary` | [digitalmodel closed form A, 60 degree fairlead angle](#mooring_catenary) |
| `scatter_workability` | [unequal counts with Hs equal to the column limit](#scatter_workability) |
| `stability_weight` | [lateral shortfall without passive resistance](#stability_weight) |
| `pipe_collapse` | [X65 reference, 12.75 in OD, 0.5 in wall](#pipe_collapse) |
| `corrosion_capacity` | [X52 single defect, hand calculation](#corrosion_capacity) |
| `sling_tension` | [vertical legs share the load equally](#sling_tension) |
| `morison_pipe_loads` | [coated pipe from the on-bottom stability test](#morison_pipe_loads) |
| `propagating_buckle` | [X65, 12.75 in OD, 0.5 in wall, no depth](#propagating_buckle) |
| `current_drag` | [1.2 m member, roughness ratio 0.001](#current_drag) |
| `tank_sloshing_period` | [40 m tank filled to 20 m](#tank_sloshing_period) |
| `wind_lcoe` | [NREL 2024 fixed-bottom offshore reference project](#wind_lcoe) |
| `cost_escalation_factor` | [1,000,000 USD of 2010 in 2020 money](#cost_escalation_factor) |

## sn_fatigue_life

Prompt:

> Check the fatigue life of a DNV-RP-C203 class F weld in air on 25 mm plate. It sees 10,000 cycles at 90 MPa in every 1 year. Use a design life of 25 years and an allowable damage of 1.

Arguments:

```json
{
  "detail_class": "F",
  "environment": "air",
  "thickness_mm": 25,
  "stress_histogram": [{"stress_range_mpa": 90, "cycles": 10000}],
  "histogram_period_years": 1,
  "design_life_years": 25,
  "allowable_damage": 1
}
```

Result:

```json
{
  "pass_fail": "PASS",
  "miner_damage_over_design_life": 0.2544881338024444,
  "allowable_damage": 1,
  "fatigue_life_years": 98.23640743661215,
  "fatigue_life_basis": "time for Miner damage to reach allowable_damage",
  "sn_curve": {"m1": 3, "log10_a1": 11.855, "m2": 5, "log10_a2": 15.091, "slope_change_cycles": 10000000, "thickness_exponent_k": 0.25, "reference_thickness_mm": 25},
  "bins": [{"stress_range_mpa": 90, "thickness_corrected_stress_range_mpa": 90, "cycles": 10000, "allowable_cycles": 982364.0743661216, "damage_per_histogram_period": 0.010179525352097776}]
}
```

## weather_window

Prompt:

> Does a 12-hour lift fit in this 3-hourly Hs series with a limit of 1.5 m: 1, 1, 2.5, 1, 1.5, 1, 1 and 3 m?

Arguments:

```json
{
  "hs_series_m": [1, 1, 2.5, 1, 1.5, 1, 1, 3],
  "time_step_hours": 3,
  "hs_limit_m": 1.5,
  "required_duration_hours": 12
}
```

Result:

```json
{
  "pass_fail": "PASS",
  "operation_fits_a_window": true,
  "workability_pct": 50.0,
  "calm_hours_pct": 75.0,
  "workability_basis": "workability_pct = 100 x hours in continuous windows at least the required duration / record hours; calm_hours_pct = 100 x hours with Hs at or below the limit / record hours; required_workability_pct is judged on workability_pct",
  "record_hours": 24,
  "number_of_windows": 2,
  "number_of_windows_long_enough": 1,
  "longest_window_hours": 12,
  "mean_window_hours": 9,
  "p10_window_hours": 6.6,
  "p90_window_hours": 11.4
}
```

## cathodic_protection_anode_design

Prompt:

> Size stand-off aluminium anodes for 8,000 m² of bare surface on a steel structure using the 2010 edition of DNV-RP-B401. Use initial, mean and final current densities of 200, 100 and 130 mA/m², with all three coating breakdown factors equal to 1. Use a 25-year life, seawater resistivity of 0.3 Ω·m, 200 kg net mass per anode, length 2 m, equivalent radius 0.1076 m and a utilisation factor of 0.9.

Arguments:

```json
{
  "component": "structure",
  "b401_edition": "2010",
  "surface_area_m2": 8000,
  "initial_current_density_ma_m2": 200,
  "mean_current_density_ma_m2": 100,
  "final_current_density_ma_m2": 130,
  "initial_coating_breakdown_factor": 1,
  "mean_coating_breakdown_factor": 1,
  "final_coating_breakdown_factor": 1,
  "design_life_years": 25,
  "seawater_resistivity_ohm_m": 0.3,
  "anode_type": "stand_off",
  "anode_net_mass_kg": 200,
  "anode_length_m": 2,
  "anode_equivalent_radius_m": 0.1076,
  "anode_utilisation_factor": 0.9
}
```

Result:

```json
{
  "number_of_anodes": 506,
  "governing_case": "initial",
  "number_of_anodes_by_case": {"mass": 487, "initial_current": 506, "final_current": 475},
  "required_total_net_anode_mass_kg": 97333.33,
  "installed_net_anode_mass_kg": 101200,
  "current_demand_a": {"initial": 1600, "mean": 800, "final": 1040},
  "one_anode": {"initial_resistance_ohm": 0.078991, "initial_current_output_a": 3.1649, "final_resistance_ohm": 0.114118, "final_current_output_a": 2.1907},
  "anode_capacity_ah_per_kg": 2000,
  "design_driving_voltage_v": 0.25,
  "standard": "DNV-RP-B401 (October 2010, amended April 2011)"
}
```

## decline_and_eur

Prompt:

> Fit an exponential decline to the monthly average oil rates (bbl/day) listed below, starting in January 2020. Estimate the EUR to an economic limit of 50 bbl/day with a forecast cap of 600 months.

Arguments:

```json
{
  "first_month": "2020-01",
  "monthly_oil_rate_bopd": [1000, 970, 940.9, 912.673, 885.2928099999999, 858.7340256999998, 832.9720049289998, 807.9828447811298, 783.7433594376959, 760.2310586545651, 737.4241268949281, 715.3014030880802, 693.8423609954377, 673.0270901655746, 652.8362774606073, 633.2511891367891, 614.2536534626854, 595.8260438588048, 577.9512625430408, 560.6127246667495, 543.794342926747, 527.4805126389446, 511.65609725977623, 496.3064143419829],
  "model": "exponential",
  "economic_limit_bopd": 50,
  "max_forecast_months": 600
}
```

Result:

```json
{
  "model": "exponential",
  "initial_rate_qi_bopd": 999.8937358137962,
  "nominal_decline_di_per_year": 0.3655192529141515,
  "b_exponent": 0,
  "r_squared": 0.9999917346177362,
  "r_squared_basis": "on the rates (bbl/day) of the months used in the fit, against the fitted Arps rates",
  "eur_bbl": 964970.5120089991,
  "produced_in_history_bbl": 526332.6872355072,
  "remaining_bbl": 438637.82477349194,
  "economic_limit_reached": true,
  "months_to_economic_limit": 75,
  "forecast": [{"forecast_month": 12, "oil_rate_bopd": 344.3130209166117, "cumulative_forecast_oil_bbl": 149519.91894154914}, {"forecast_month": 24, "oil_rate_bopd": 238.89686586851715, "cumulative_forecast_oil_bbl": 253262.26340752194}, {"forecast_month": 36, "oil_rate_bopd": 165.75531291226514, "cumulative_forecast_oil_bbl": 325242.4658546881}, {"forecast_month": 48, "oil_rate_bopd": 115.0070498361598, "cumulative_forecast_oil_bbl": 375184.94181284803}, {"forecast_month": 60, "oil_rate_bopd": 79.79606372567883, "cumulative_forecast_oil_bbl": 409836.84358628624}, {"forecast_month": 72, "oil_rate_bopd": 55.36540407899932, "cumulative_forecast_oil_bbl": 433879.5902358908}, {"forecast_month": 75, "oil_rate_bopd": 50.530398736166696, "cumulative_forecast_oil_bbl": 438637.82477349194}]
}
```

## bsee_production_lookup

Prompt:

> How much oil, gas and water did Green Canyon 478 (field GC478) produce in 2023 and 2024 according to BSEE?

Arguments:

```json
{
  "lookup_by": "field",
  "code": "GC478",
  "first_year": 2023,
  "last_year": 2024
}
```

Result:

```json
{
  "lookup_by": "field",
  "code": "GC478",
  "annual_production": [{"year": 2023, "oil_bbl": 11513211, "gas_mcf": 7581768, "water_bbl": 451867, "months_covered": 12}, {"year": 2024, "oil_bbl": 10010908, "gas_mcf": 6516887, "water_bbl": 693499, "months_covered": 12}],
  "total": {"oil_bbl": 21524119, "gas_mcf": 14098655, "water_bbl": 1145366},
  "source": {"publisher": "Bureau of Safety and Environmental Enforcement (BSEE), US Department of the Interior", "licence": "US federal government public data", "files": [{"year": 2023, "source_url": "https://www.data.bsee.gov/Production/Files/ogora2023delimit.zip", "retrieved_utc": "2026-11-25T03:52:25Z", "sha256": "2fe009536793135af0d4f3122be4485ccc24ecf25c87562d97906557673edf51"}, {"year": 2024, "source_url": "https://www.data.bsee.gov/Production/Files/ogora2024delimit.zip", "retrieved_utc": "2026-11-25T03:52:26Z", "sha256": "7aa113ca35279aa24c10972d1f682fe0f08b875b37e243dd78eefd5121ce6ef7"}]}
}
```

## pipe_burst

Prompt:

> What is the unfactored burst pressure of a steel pipe with an outside diameter of 0.32385 m, a wall thickness of 0.0127 m, an SMYS of 448.16 MPa and an SMTS of 530.9 MPa?

Arguments:

```json
{
  "outside_diameter_m": 0.32384999999999997,
  "wall_thickness_m": 0.0127,
  "smys_mpa": 448.16,
  "smts_mpa": 530.9
}
```

Result:

```json
{
  "burst_pressure_mpa": 35.96546938775511,
  "d_over_t": 25.5,
  "form": "thin_wall"
}
```

## submerged_pipe_weight

Prompt:

> What does an empty pipe weigh in water? The steel outside diameter is 0.32385 m and the wall is 0.0127 m, with a 0.04 m coating. Use densities of 7850 kg/m³ for steel, 2400 kg/m³ for the coating, 0 kg/m³ for the contents and 1025 kg/m³ for seawater.

Arguments:

```json
{
  "outside_diameter_m": 0.32385,
  "wall_thickness_m": 0.0127,
  "steel_density_kg_m3": 7850,
  "coating_density_kg_m3": 2400,
  "coating_thickness_m": 0.04,
  "contents_density_kg_m3": 0,
  "water_density_kg_m3": 1025
}
```

Result:

```json
{
  "submerged_weight_n_per_m": 744.4844047975608,
  "coated_diameter_m": 0.40385000000000004,
  "steel_mass_kg_per_m": 97.45251591742627,
  "coating_mass_kg_per_m": 109.73457475283004,
  "contents_mass_kg_per_m": 0.0,
  "displaced_water_mass_kg_per_m": 131.29673340241118
}
```

## mooring_catenary

Prompt:

> A 500 m mooring line weighs 1000 kg/m in water. The fairlead is 100 m above touchdown and the horizontal tension is 981 kN. What are the horizontal reach, the fairlead tension and its angle above horizontal, and how much line rests on the seabed?

Arguments:

```json
{
  "H": 981,
  "height": 100,
  "length": 500,
  "weight": 1000
}
```

Result:

```json
{
  "horizontal_tension_kn": 981.0,
  "fairlead_tension_kn": 1962.0,
  "touchdown_tension_kn": 981.0,
  "arc_length_m": 173.20508075688772,
  "horizontal_distance_m": 131.69578969248167,
  "fairlead_angle_deg": 59.99999999999999,
  "catenary_parameter_m": 100.0,
  "grounded_length_m": 326.7949192431123,
  "vertical_height_m": 100.0
}
```

## scatter_workability

Prompt:

> What percentage of sea states are operable? For Tp columns of 6, 8 and 10 s, the counts are 12, 3 and 5 at Hs = 1 m and 1, 7 and 2 at Hs = 2 m. Use Hs limits of 1, 2 and 1.5 m in that order.

Arguments:

```json
{
  "Hs": [1, 2],
  "Tp": [6, 8, 10],
  "counts": [[12, 3, 5], [1, 7, 2]],
  "limits": [1, 2, 1.5]
}
```

Result:

```json
{
  "operability_pct": 90.0
}
```

## stability_weight

Prompt:

> A pipe weighs 600 N/m in water. In the extreme cycle the horizontal peak load is 200 N/m and the lift peak is 100 N/m. With a soil friction coefficient of 0.5, a safety factor of 1.25 and no passive resistance, is the pipe stable, and what submerged weight does it need?

Arguments:

```json
{
  "submerged_weight_n_per_m": 600,
  "horizontal_peak_n_per_m": 200,
  "lift_peak_n_per_m": 100,
  "mu_soil": 0.5,
  "gamma_sc": 1.25
}
```

Result:

```json
{
  "required_weight_n_per_m": 625.0,
  "supplied_weight_n_per_m": 600,
  "weight_margin_ratio": 0.96,
  "weight_margin_n_per_m": -25.0,
  "governing_check": "absolute_lateral",
  "is_stable": false,
  "lateral_utilisation": 1.0416666666666667,
  "vertical_utilisation": 0.20833333333333334,
  "required_lateral_weight_n_per_m": 625.0,
  "required_vertical_weight_n_per_m": 125.0
}
```

Warning: The supplied submerged weight fails the lateral slip check.

## pipe_collapse

Prompt:

> What is the unfactored collapse pressure of a circular steel pipe with an outside diameter of 0.32385 m and a wall thickness of 0.0127 m? Use an SMYS of 448.16 MPa, a Young's modulus of 207000 MPa and a Poisson's ratio of 0.3.

Arguments:

```json
{
  "outside_diameter_m": 0.32384999999999997,
  "wall_thickness_m": 0.0127,
  "smys_mpa": 448.16,
  "youngs_modulus_mpa": 207000,
  "poisson_ratio": 0.3
}
```

Result:

```json
{
  "collapse_pressure_mpa": 21.628178005671646,
  "yield_pressure_mpa": 35.149803921568626,
  "elastic_collapse_pressure_mpa": 27.437112721053285,
  "d_over_t": 25.5
}
```

## corrosion_capacity

Prompt:

> How much burst capacity remains in a steel pipe with a 30 in outside diameter and a 0.375 in wall? A single longitudinal corrosion defect is 0.15 in deep and 8 in long. Use an SMTS of 66,700 psi.

Arguments:

```json
{
  "outside_diameter_in": 30,
  "wall_thickness_in": 0.375,
  "defect_depth_in": 0.15,
  "defect_length_in": 8,
  "smts_psi": 66700
}
```

Result:

```json
{
  "capacity_pressure_psi": 1334.1940092246919,
  "intact_pressure_psi": 1688.607594936709,
  "d_over_t": 0.39999999999999997,
  "Q": 1.6623945246407532
}
```

## sling_tension

Prompt:

> Two identical sling legs carry a centered 100 kN load at rest. Each leg is at 0 degrees from vertical. What is the tension in each leg?

Arguments:

```json
{
  "load_kn": 100,
  "angle_from_vertical_deg": 0
}
```

Result:

```json
{
  "tension_per_leg_kn": 50.0,
  "vertical_force_per_leg_kn": 50.0,
  "left_horizontal_force_kn": -0.0,
  "right_horizontal_force_kn": 0.0
}
```

## morison_pipe_loads

Prompt:

> A fixed pipe has a coated diameter of 0.4239 m. At one instant the water velocity across it is 1 m/s and the acceleration is 0.5 m/s² in the same direction. Use a water density of 1025 kg/m³, Cd = 0.7, Cm = 3.29 and Cl = 0.9. What are the drag, inertia, total horizontal force and lift?

Arguments:

```json
{
  "coated_diameter_m": 0.4239,
  "water_velocity_m_s": 1,
  "water_acceleration_m_s2": 0.5,
  "water_density_kg_m3": 1025,
  "cd": 0.7,
  "cm": 3.29,
  "cl": 0.9
}
```

Result:

```json
{
  "drag_n_per_m": 152.074125,
  "inertia_n_per_m": 237.96138182644256,
  "total_horizontal_n_per_m": 390.03550682644254,
  "lift_n_per_m": 195.523875
}
```

Warning: The stability_weight tool requires extreme-cycle peaks. A single sample cannot establish them.

## propagating_buckle

Prompt:

> An empty steel pipe has an outside diameter of 0.32385 m, a wall thickness of 0.0127 m and an SMYS of 448.16 MPa. What is the unfactored propagating buckle pressure, and at what water depth does hydrostatic pressure reach it?

Arguments:

```json
{
  "outside_diameter_m": 0.32385,
  "wall_thickness_m": 0.0127,
  "smys_mpa": 448.16
}
```

Result:

```json
{
  "propagating_buckle_pressure_mpa": 4.528432516036693,
  "transition_water_depth_m": 450.35504000762717,
  "d_over_t": 25.500000000000004
}
```

## current_drag

Prompt:

> A steady current of 1.5 m/s flows across a circular member 1.2 m in diameter with a surface roughness ratio k/D of 0.001. What is the drag per metre, and which drag coefficient was used?

Arguments:

```json
{
  "current_speed_m_s": 1.5,
  "diameter_m": 1.2,
  "roughness_ratio": 0.001
}
```

Result:

```json
{
  "drag_n_per_m": 1176.1875,
  "drag_coefficient": 0.85,
  "drag_coefficient_source": "dnv_rp_c205_roughness",
  "reynolds_number": 1512605.0420168065,
  "water_density_kg_m3": 1025.0
}
```

## tank_sloshing_period

Prompt:

> A vertical cylindrical storage tank on the ground is 40 m in diameter and holds liquid to a height of 20 m. What is its first-mode sloshing period?

Arguments:

```json
{
  "tank_diameter_m": 40,
  "liquid_height_m": 20
}
```

Result:

```json
{
  "convective_period_s": 6.748183161984076,
  "sloshing_period_coefficient_ks": 0.5927674683296293,
  "liquid_height_to_diameter": 0.5
}
```

## wind_lcoe

Prompt:

> What is the levelised cost of energy of a wind project with a capital cost of 5411 USD/kW, an operating cost of 135 USD/kW per year, net energy of 4295 MWh/MW per year and a real fixed charge rate of 6.76 percent?

Arguments:

```json
{
  "capex_usd_per_kw": 5411,
  "opex_usd_per_kw_yr": 135,
  "net_energy_mwh_per_mw_yr": 4295,
  "fixed_charge_rate_percent": 6.76
}
```

Result:

```json
{
  "lcoe_usd_per_mwh": 116.59688009313155,
  "capital_part_usd_per_mwh": 85.16498253783469,
  "operating_part_usd_per_mwh": 31.431897555296857,
  "net_capacity_factor_percent": 49.0296803652968
}
```

## cost_escalation_factor

Prompt:

> What is 1,000,000 USD of 2010 worth in 2020 money, using the public oil and gas producer price indices?

Arguments:

```json
{
  "amount_usd": 1000000,
  "base_year": 2010,
  "target_year": 2020
}
```

Result:

```json
{
  "factor": 1.0264675002024046,
  "amount_usd": 1026467.5002024046,
  "amount_money_year": 2020,
  "reference_year": 2026,
  "index_path": "(0.5*index_ppi_machinery[2010:2026]+0.5*index_ppi_drilling[2010:2026]) / (0.5*index_ppi_machinery[2020:2026]+0.5*index_ppi_drilling[2020:2026])",
  "index_points": [
    {
      "component": "index_ppi_drilling",
      "year": 2010,
      "value": 325.9333
    },
    {
      "component": "index_ppi_drilling",
      "year": 2020,
      "value": 313.95
    },
    {
      "component": "index_ppi_drilling",
      "year": 2026,
      "value": 400.1825
    },
    {
      "component": "index_ppi_machinery",
      "year": 2010,
      "value": 247.05
    },
    {
      "component": "index_ppi_machinery",
      "year": 2020,
      "value": 269.5417
    },
    {
      "component": "index_ppi_machinery",
      "year": 2026,
      "value": 336.447
    }
  ],
  "provisional_years": [
    2026
  ],
  "source": {
    "licence": "US Government work, public domain",
    "csv_sha256": "f9304ec3c04d5352466f004cfe19978f51c4f13302815aaf846d852720e7b0bf",
    "series": [
      {
        "component": "index_ppi_machinery",
        "series_id": "PCU333132333132",
        "title": "PPI by Industry: Oil and Gas Field Machinery and Equipment (NAICS 333132) (PCU333132333132)",
        "publisher": "U.S. Bureau of Labor Statistics via FRED",
        "url": "https://fred.stlouisfed.org/series/PCU333132333132",
        "retrieval_dates": [
          "2026-12-18"
        ]
      },
      {
        "component": "index_ppi_drilling",
        "series_id": "PCU213111213111",
        "title": "PPI by Industry: Drilling Oil and Gas Wells (NAICS 213111) (PCU213111213111)",
        "publisher": "U.S. Bureau of Labor Statistics via FRED",
        "url": "https://fred.stlouisfed.org/series/PCU213111213111",
        "retrieval_dates": [
          "2026-12-18"
        ]
      }
    ]
  }
}
```

Warning: The 2026 index values are part-year means and provisional. They affect the factor between any two different years.
