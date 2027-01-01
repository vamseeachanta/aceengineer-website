# `mattress_restraint_spacing`

`mattress_restraint_spacing` returns the load on a pipeline or cable that its own seabed friction does not hold, the sliding restraint of one concrete mattress and the largest centre spacing of mattresses at the safety factor the user gives. It is a static force balance with Coulomb friction, ported from digitalmodel `subsea.pipeline.mattress_restraint`. Supply the line's horizontal load, lift and submerged weight in N/m and its friction factor; the mattress's submerged weight, horizontal load and lift in kN and its friction factor; and the safety factor. Optional `spacing_m` adds the utilisation and the mattress normal force at that spacing; optional `line_type` (`pipeline` or `cable`, default `pipeline`) adds the cable note. When the line's lift exceeds its weight, the net uplift (L_l - W_l) x spacing is carried by each mattress and lowers its normal force. No code factor or load coefficient is built in. Bending of the line between mattresses, pull-out, edge lift and roll-up, embedment, scour and the storm time history are not covered.

Prompt:

> A line of 500 N/m submerged weight carries 400 N/m horizontal load and 200 N/m lift; friction 0.5. Mattresses weigh 50 kN submerged, friction 0.5, and carry 0 kN horizontal load and 0 kN lift of their own. How far apart may they be at a safety factor of 1.5?

Arguments:

```json
{
  "line_h_n_per_m": 400,
  "line_lift_n_per_m": 200,
  "line_w_n_per_m": 500,
  "line_mu": 0.5,
  "mat_w_kn": 50,
  "mat_h_kn": 0,
  "mat_lift_kn": 0,
  "mat_mu": 0.5,
  "safety_factor": 1.5
}
```

Result:

```json
{
  "line_friction_n_per_m": 150,
  "unrestrained_line_load_n_per_m": 250,
  "mattress_restraint_kn": 25,
  "transferred_line_uplift_n_per_m": 0,
  "mattress_normal_force_kn": null,
  "uplift_spacing_limit_m": null,
  "max_spacing_m": 66.66666666666667,
  "spacing_m": null,
  "utilisation": null,
  "mattress_sliding_margin": null,
  "mattress_uplift_margin": null,
  "pass_fail": "PASS",
  "line_type": "pipeline"
}
```

Hand check: 400 - 0.5 x (500 - 200) = 250 N/m left on the line; 0.5 x 50 = 25 kN per mattress; 25,000 / (1.5 x 250) = 66.7 m.

Warning: static check with peak loads: bending of the line between mattresses, pull-out from under the mattress, edge lift and roll-up, embedment, scour and the time history of the storm are not covered
