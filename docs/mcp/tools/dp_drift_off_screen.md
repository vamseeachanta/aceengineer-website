# `dp_drift_off_screen`

`dp_drift_off_screen` estimates when a DP drilling vessel will reach the watch circle after losing position. It gives the time **from loss of position**, the remaining margin for the emergency disconnect sequence (EDS) and the signed offset at the EDS start deadline when a start window exists.

Supply the watch-circle radius from the riser envelope and the steady environmental force along the drift axis. Use the same set point for the radius and the initial offset. In Weingarth’s Figure 5, enter the 113.2 m disconnect limit as `r_watch_m`. The 78.9 m red circle marks where the EDS must start. The screen refuses trajectories that reach the negative side of the circle first.

## Inputs

Direct calls to `crossCheck` and `compute` require finite JSON numbers within the schema limits. The server also reads plain numeric text. It refuses malformed text, booleans, nulls, arrays and objects in any numeric field.

- `r_watch_m` (0 to 10,000 m), `f_env_n` (above 0, at most 1e9 N), `m_eff_kg` (above 0, at most 1e10 kg) and `t_eds_s` (above 0, at most 3,600 s) are required. No default stands in for them.
- `surviving_thrust_n` (0 to 1e9 N) and `thrust_efficiency_frac` (0 to 1) default to 0, giving no thrust credit.
- `x0_m` (−10,000 to 10,000 m) and `v0_mps` (−100 to 100 m/s) are signed initial offset and velocity. Positive points along the environmental force. Both default to 0.
- `t_now_s` (0 to 86,400 s) is the time elapsed since loss of position. It defaults to 0.

## Method

The screen uses [digitalmodel drift_off_kinematics](https://github.com/vamseeachanta/digitalmodel/blob/4c616d7bc3210dfb9db782d19bcb7baeefb430dc/src/digitalmodel/drilling_riser/drift_off.py) with `F_net = F_env − ηT`. For positive net force it uses constant acceleration `a = F_net / m_eff` and solves `x(t) = x0 + v0 t + a t² / 2 = +R`.

- At or beyond +R, the screen returns `escalate` with zero time to limit. A negative offset at or beyond −R requires escalation and the screen refuses it. For an interior start with negative velocity, the vessel moves `v0² / (2a)` toward −R before turning. If that distance reaches `R + x0`, even at a tangent, the positive root would miss the first contact. The screen refuses the trajectory by name.
- The screen compares environmental force with credited thrust before subtracting. Forces equal within the shared relative tolerance of `1e-9` give zero net force. With zero or negative net force, `station_held` requires zero initial velocity and `|x0| < R`. This assumes the surviving thrust can be regulated to balance the force. Both times are `null` and `point_of_disconnect_m` holds the radius. No EDS start offset is available.
- For positive initial speed, the screen evaluates the crossing time as `2(R − x0) / (√(v0² + 2a(R − x0)) + v0)` to avoid subtracting nearly equal speeds.
- Time comparisons use the same relative tolerance. A crossing at or before `t_eds + t_now` gives `escalate`. A later crossing gives `drift_off`. The result retains the calculated margin `t − t_eds − t_now`. The report summary shows 0 s when the times agree within tolerance.
- If `t` exceeds `t_eds` beyond rounding, `point_of_disconnect_m` is `x(t − t_eds)` even after the deadline passes. Otherwise the screen returns the initial offset and marks the EDS start offset unavailable. For parity cases the adapter gets the deadline offset from the engine at zero elapsed time and the margin and status at the supplied elapsed time. The decimal boundary cases are checked independently in Jest.

For a 20 m limit, 200,000 N on 50,000,000 kg from rest gives `x(t) = 0.002 t²`. The crossing is 100 s after loss. At 30 s elapsed, 70 s remain. At 110 s, the crossing was 10 s ago. With a 60 s EDS the deadline is 40 s, at 3.2 m. At 50 s the vessel is at 5 m and the margin is −10 s. The deadline offset remains 3.2 m.

## Hand calculation

The [constructed W2006 benchmark](https://github.com/vamseeachanta/digitalmodel/blob/4c616d7bc3210dfb9db782d19bcb7baeefb430dc/tests/drilling_riser/fixtures/drift_off_constructed_benchmark.json) uses the 113.2 m distance from the DP set point and the 45 s EDS in [Weingarth, Figure 5, page 8](https://dynamic-positioning.com/wp-content/uploads/2025/12/op_procedures_weingarth.pdf). Initial rest, force and effective mass are assumed. The acceleration was calibrated to the printed 249 s drift time. The figure gives a 78.9 m red watch-circle radius. The constant-acceleration calculation gives 75.98 m, so this example checks the arithmetic only.

> A drilling vessel of 10000000 kg effective mass loses position under a 36520 N environmental force. The watch circle is 113.2 m and the EDS takes 45 s. How long until it reaches the limit, and what margin is left?

The call uses these inputs.

```json
{
  "r_watch_m": 113.2,
  "f_env_n": 36520,
  "m_eff_kg": 10000000,
  "t_eds_s": 45
}
```

The screen returns the following values.

```json
{
  "f_net_n": 36520,
  "time_to_limit_s": 248.98479523554948,
  "point_of_disconnect_m": 75.97948875098982,
  "lead_time_margin_s": 203.98479523554948,
  "status": "drift_off"
}
```

Dividing 36,520 N by 10,000,000 kg gives 0.003652 m/s². The crossing time is `t = √(2 × 113.2 / 0.003652)` or 248.98 s. The margin is `t − 45` or 203.98 s. Using the unrounded time gives `0.5 × 0.003652 × (t − 45)²` or 75.98 m.

Warning: The screen omits hull drag, riser restoring force and thruster ramp-down. Time is a lower bound only if motion stays toward the positive limit and actual acceleration never exceeds the model value. Restoring force can assist motion from a negative offset.

## Continual improvement

Compare the screen with an independent published trajectory that specifies the force, effective mass and initial velocity.
