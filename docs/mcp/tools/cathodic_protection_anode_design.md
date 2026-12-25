# `cathodic_protection_anode_design`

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
