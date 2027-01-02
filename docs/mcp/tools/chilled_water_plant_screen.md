# `chilled_water_plant_screen`

`chilled_water_plant_screen` is a reviewer's hand check of a data-center chilled-water plant and loop. From the heat load and the supply and return temperatures it gives the mass and volume flow, m = Q / (cp dT), with water density, cp and viscosity linear between the NIST Chemistry WebBook rows (SRD 69, water, isobar 0.101325 MPa, 5 to 15 degC) at the mean temperature. Chillers are counted on heat load and pumps on flow: n = ceil(load / unit capacity), and N installs n, N+1 installs n + 1, 2N installs 2n, with the spare capacity also given with one unit out. The main, and an optional index branch at its share of the flow, take the smallest candidate bore whose mean velocity 4Q / (pi D^2) is at or below the velocity limit; the head loss is Darcy-Weisbach (f L / D + K) V^2 / (2g), with f from Colebrook-White (64 / Re below Re 2300) for a roughness, or a fixed f. The pump head is the main loss, the branch loss and the fixed equipment head; the hydraulic power is rho g Q H and the shaft power that over the efficiency. It is a port of digitalmodel `thermal.chilled_water_plant.chilled_water_plant_screen`, part of digitalmodel issue 8043. The velocity limit, bores, roughness, fitting coefficients, equipment head, pump efficiency are the caller's values; no ASHRAE, pipe-schedule or vendor value is built in. Not established: glycol mixture properties (the screen covers water only), the basis of the velocity limit, equipment pressure drops, and a published comparison for plant counts, loop hydraulics and pump power. Each leg needs minor_loss_k (zero for no fittings), as in the engine. A pipe that cannot be sized within the limit is reported with pump head and power not established. The inputs below are the synthetic hall of the digitalmodel hand-check test. The tool takes the whole loop load (IT plus other heat loads) in it_load_kw, the pumps take the chiller redundancy, and the optional branch and `branch_flow_fraction` must be supplied together. The tool omits digitalmodel's separate non-IT load, pump redundancy and dT-range warning to fit its individual `tools/list` limit.

The report groups the main and branch pipe inputs and losses separately. It shows required and installed counts for each type of equipment. Installed and spare capacities are in kW for chillers and m³/s for pumps.

Prompt:

> A data hall rejects 1000 kW of IT and other heat load to chilled water at 7 degC supply and 13 degC return, on 350 kW chillers with N+1 redundancy and 0.025 m³/s pumps. The 200 m main has f = 0.02 and fittings K = 10, bores 0.15, 0.2 or 0.25 m within 2 m/s, and 15 m of equipment head at a pump efficiency of 0.75. What flow, unit counts, bore, pump head and pump power result?

Arguments:

```json
{
  "it_load_kw": 1000,
  "supply_c": 7,
  "return_c": 13,
  "chiller_capacity_kw": 350,
  "redundancy": "N+1",
  "pump_capacity_m3_s": 0.025,
  "velocity_limit_m_s": 2,
  "candidate_bores_m": [
    0.15,
    0.2,
    0.25
  ],
  "main": {
    "length_m": 200,
    "friction_factor": 0.02,
    "minor_loss_k": 10
  },
  "fixed_head_m": 15,
  "pump_efficiency": 0.75
}
```

Result:

```json
{
  "load_kw": 1000,
  "water": {
    "temperature_c": 10,
    "density_kg_m3": 999.702,
    "cp_j_kgk": 4195.16,
    "dynamic_viscosity_pa_s": 0.0013059,
    "kinematic_viscosity_m2_s": 0.0000013062892742037126
  },
  "flow": {
    "delta_t_k": 6,
    "mass_flow_kg_s": 39.728321843902656,
    "volume_flow_l_s": 39.7401644128977,
    "volume_flow_gpm": 629.8944476403262
  },
  "chillers": {
    "redundancy": "N+1",
    "required": 3,
    "installed": 4,
    "installed_capacity": 1400,
    "spare_capacity": 400,
    "spare_capacity_one_unit_out": 50
  },
  "pumps": {
    "redundancy": "N+1",
    "required": 2,
    "installed": 3,
    "installed_capacity": 0.075,
    "spare_capacity": 0.0352598355871023,
    "spare_capacity_one_unit_out": 0.010259835587102306
  },
  "main": {
    "status": "sized",
    "bore_m": 0.2,
    "velocity_m_s": 1.2649687211194593,
    "flow_m3_s": 0.0397401644128977,
    "reynolds": 193673.598352181,
    "friction_factor": 0.02,
    "friction_head_m": 1.6316946820887872,
    "minor_head_m": 0.8158473410443936,
    "head_loss_m": 2.447542023133181
  },
  "branch": null,
  "pump_head_m": 17.44754202313318,
  "pump_power": {
    "status": "evaluated",
    "hydraulic_power_w": 6797.592860230956,
    "shaft_power_w": 9063.457146974608
  },
  "not_established": [
    "glycol mixture properties",
    "velocity limit basis (caller value)",
    "equipment pressure drops (caller fixed head)",
    "published comparison for plant counts, loop hydraulics and pump power"
  ]
}
```

The loop carries 39.740 L/s (629.9 US gpm) for the 6 K rise. Three 350 kW chillers carry the 1000 kW; N+1 installs four, with 400 kW spare and 50 kW spare with one out. Two 0.025 m3/s pumps carry the flow and N+1 installs three. The 0.15 m bore would run at 2.249 m/s, above the 2 m/s limit, so the main is 0.2 m at 1.265 m/s with 2.448 m of loss; the pump head is 17.448 m and the shaft power 9.06 kW at 0.75 efficiency.
