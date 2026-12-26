# `fire_water_demand_screen`

`fire_water_demand_screen` gives the fire-protection water demand of one sprinklered data-center hall or plant room by the area/density method. The design density and area come from NFPA 13-2019 Figure 19.3.3.1.1 (the design point, or a point on the curve by linear interpolation between its ends) or from UFC 3-600-01 Table 9-3 by ceiling height up to 60 ft; the hose allowance and duration from NFPA 13-2019 Table 19.3.3.1.2 or UFC 3-600-01 Table 9-4, values and table locators only. A dry or double-interlock system raises the NFPA 13 area by 30 %. The sprinkler flow is density x area x overage, or the flow of the user's own hydraulic calculation; the total adds the hose allowance, and the tank holds the total for the duration, or the sprinkler flow alone where the tank serves sprinklers only. With a remote sprinkler K-factor and coverage it gives the end-sprinkler pressure (q/K)^2, and with a feed path the base-of-riser pressure with Hazen-Williams friction, the whole design-area flow carried over the full path (an upper bound). Each table value carries a confirmed or assumed status from free public sources. The hazard class of a data hall is an input: NFPA 75 or the insurer sets it. Not established: a sprinkler-by-sprinkler hydraulic calculation, quick-response and high-temperature area adjustments, storage and in-rack protection, pump curves and the supply test curve. It is a port of digitalmodel `thermal.fire_water_demand_screen.fire_water_demand_screen`, part of digitalmodel issue 8046.

Prompt:

> A wet-pipe data hall is classed Ordinary Hazard Group 1 and sized at the design point of the sprinkler standard. What fire water flow, duration and tank volume does it need?

Arguments:

```json
{
  "hazard_class": "ordinary_1"
}
```

Result:

```json
{
  "criteria": "nfpa13_2019",
  "hazard_class": "ordinary_1",
  "system_type": "wet",
  "density_gpm_ft2": 0.15,
  "design_area_ft2": 1500,
  "sprinkler_flow_gpm": 225,
  "hose_allowance_gpm": 250,
  "total_flow_gpm": 475,
  "duration_min": 90,
  "tank_volume_gal": 42750,
  "tank_volume_m3": 161.826353766,
  "total_flow_m3_h": 107.884235844,
  "end_sprinkler_flow_gpm": null,
  "end_sprinkler_pressure_psi": null,
  "friction_loss_psi": null,
  "elevation_psi": null,
  "base_of_riser_pressure_psi": null
}
```

Warning: Sprinkler flow is density x area with no hydraulic overage; a full calculation gives a higher flow (not established here)

At the Ordinary Hazard Group 1 design point NFPA 13-2019 gives 0.15 gpm/ft² over 1,500 ft², a sprinkler flow of 225 gpm. The 250 gpm hose allowance brings the total to 475 gpm (107.884 m³/h), and the 90 min duration of Table 19.3.3.1.2 gives a tank of 42,750 gal (161.826 m³). Where waterflow and supervisory alarms are monitored at a constantly attended location, the lower 60 min duration gives 28,500 gal.
