# `seabed_penetration_resistance`

`seabed_penetration_resistance` returns the clay resistance per metre under a catenary pipe or riser at one penetration, from the initial-penetration mode of the Randolph and Quiggin (2009) non-linear hysteretic seabed model (OMAE2009-79259, Eqs (1), (3) and (4), p. 4). It is a port of digitalmodel `geotechnical.seabed_nonlinear_soil`. The paper is not a design code, so the tool gives no pass or fail.

Supply `pipe_penetration_m` (z), `contact_diameter_m` (D), `su_mudline_kpa` and `su_gradient_kpa_per_m` (su = su0 + ρ z, not both 0), and the model parameters `bearing_a`, `bearing_b` and `k_max`. The paper gives typical values; this tool assumes none: (a, b) from (5, 0.2) to (6.5, 0.3) and Kmax 150 to 250 for soft clay (pp. 4-5).

- Nc = a (z/D)^b for z/D ≥ 0.1, and Nc(0.1) (10 z/D)^0.5 below.
- Pu = Nc su(z) D, the ultimate penetration resistance.
- P = ζ / (1 + ζ) Pu with ζ = z Kmax / D, the initial-penetration resistance; the secant stiffness is P / z (0 at z = 0).

Uplift, suction decay, repenetration and the soil extra buoyancy are not included.

Prompt:

> A pipe with a 0.5 m contact diameter is pressed 0.05 m into soft clay with 1 kPa at the mudline rising 1.5 kPa/m. With a = 6, b = 0.25 and Kmax = 200, what are the penetration resistance and the secant stiffness?

Arguments:

```json
{
  "pipe_penetration_m": 0.05,
  "contact_diameter_m": 0.5,
  "su_mudline_kpa": 1,
  "su_gradient_kpa_per_m": 1.5,
  "bearing_a": 6,
  "bearing_b": 0.25,
  "k_max": 200
}
```

Result:

```json
{
  "bearing_factor": 3.3740479511420944,
  "ultimate_resistance_kn_per_m": 1.8135507737388756,
  "resistance_kn_per_m": 1.7271912130846434,
  "secant_stiffness_kpa": 34.54382426169287
}
```
