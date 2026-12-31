# `dp_drift_off_screen`

`dp_drift_off_screen` returns the time for a DP drilling vessel to drift from its offset at loss of position to the riser watch circle, the lead-time margin over the emergency disconnect sequence (EDS), and the offset at which the EDS must start. The status is `drift_off`, `station_held` (the credited thrust balances the force) or `escalate` (at or beyond the limit, or the EDS cannot finish before it).

The watch-circle radius and the environmental force are inputs. The full digitalmodel `drift_off_screen` derives them from a riser envelope scan and a mooring force model, about 1,270 lines of engine, which this tool does not port.

## Inputs

Supply finite numbers within the schema limits. Through the server, a text that is exactly a plain number is read as that number; any other text is refused. A direct call to `compute` takes JSON numbers only.

- `r_watch_m` (0 to 10,000 m), `f_env_n` (above 0, at most 1e9 N), `m_eff_kg` (above 0, at most 1e10 kg) and `t_eds_s` (above 0, at most 3,600 s) are required. No default stands in for them.
- `surviving_thrust_n` (0 to 1e9 N) and `thrust_efficiency_frac` (0 to 1) default to 0: no thrust credit.
- `x0_m` (-10,000 to 10,000 m) and `v0_mps` (-100 to 100 m/s) are the offset and speed at loss of position, along the drift direction; both default to 0.
- `t_now_s` (0 to 86,400 s) is the time already elapsed; it defaults to 0.
- When the credited thrust holds station (`f_env_n - thrust_efficiency_frac x surviving_thrust_n <= 0`), the tool refuses an offset `x0_m` at or beyond the watch circle and an outward speed `v0_mps` above 0. The engine reports `station_held` for both, but neither state is held.

## Method

The tool ports `drift_off_kinematics` from digitalmodel `drilling_riser.drift_off` (digitalmodel #9655): `f_net = f_env - eta T`, `a = f_net / m_eff`, `r_watch - x0 = v0 t + a t^2 / 2`, margin `t - t_eds - t_now`, and the offset at `t - t_eds`. The engine returns infinite times when the station is held; JSON carries no infinity, so the tool returns `null` for both. Hull drag, riser restoring force and thruster ramp-down are left out, so the time to limit is a lower bound.

## Hand calculation

Prompt:

> A drilling vessel of 10000000 kg effective mass loses position under a 36520 N environmental force. The watch circle is 113.2 m and the EDS takes 45 s. How long until it reaches the limit, and what margin is left?

Arguments:

```json
{
  "r_watch_m": 113.2,
  "f_env_n": 36520,
  "m_eff_kg": 10000000,
  "t_eds_s": 45
}
```

Result:

```json
{
  "f_net_n": 36520,
  "time_to_limit_s": 248.98479523554948,
  "point_of_disconnect_m": 75.97948875098982,
  "lead_time_margin_s": 203.98479523554948,
  "status": "drift_off"
}
```

Hand check (constructed benchmark W2006 of digitalmodel #9655): a = 36,520 / 1.0e7 = 0.003652 m/s2; t = sqrt(2 x 113.2 / 0.003652) = 248.98 s; margin 248.98 - 45 = 203.98 s; disconnect offset 0.5 x 0.003652 x 203.98^2 = 75.98 m.

Warning: a lower bound on the time to limit: hull drag, riser restoring force and thruster ramp-down are left out; the watch-circle radius and the environmental force are inputs, not computed

## Continual improvement

Check the hand calculation against an independent published worked example when one is available; none is pinned (the W2006 case is constructed).
