# `nonstructural_seismic_force`

`nonstructural_seismic_force` gives the horizontal seismic design force Fp on a nonstructural component supported by a structure: equipment, a skid, a CDU, a generator or a pipe-rack item. It follows ASCE 7-16 Eq. 13.3-1, Fp = 0.4 ap SDS Wp / (Rp / Ip) (1 + 2 z / h), with z taken as 0 at or below the base and z / h not above 1 (13.3.1). Fp is not taken greater than 1.6 SDS Ip Wp (Eq. 13.3-2) or less than 0.3 SDS Ip Wp (Eq. 13.3-3). The result names the governing equation. `fv_kn` is the magnitude of the concurrent vertical force ±0.2 SDS Wp (13.3.1.2). The caller supplies ap (1 to 2.5) and Rp (1 to 12). ASCE 7 Tables 13.5-1 and 13.6-1 are not held. Ip is 1.0 or 1.5 (13.1.3). It is a port of digitalmodel `structural.equipment_support.nonstructural_seismic_force`, part of digitalmodel issue 8061. Not checked: ASCE 7-22, which revised Eq. 13.3-1, the anchorage rules of 13.4 and the component capacity. The inputs below are a synthetic component chosen for hand arithmetic.

Prompt:

> A 100 kN flexible component (ap 2.5, Rp 6.0, Ip 1.5) is attached at 5 m in a building with a 10 m roof where SDS is 1.0 g. What seismic design force Fp acts on it, and which equation governs?

Arguments:

```json
{
  "wp_kn": 100,
  "sds": 1,
  "ap": 2.5,
  "rp": 6,
  "ip": 1.5,
  "z_m": 5,
  "h_m": 10
}
```

Result:

```json
{
  "fp_kn": 50,
  "fp_equation_kn": 50,
  "fp_min_kn": 44.99999999999999,
  "fp_max_kn": 240.00000000000003,
  "governing": "Eq. 13.3-1",
  "z_over_h": 0.5,
  "fv_kn": 20
}
```

Warning: ap and Rp are user inputs: ASCE 7 Tables 13.5-1 and 13.6-1 are not held here

Eq. 13.3-1 governs: Fp = 0.4 x 2.5 x 1.0 x 100 / (6 / 1.5) x (1 + 2 x 0.5) = 50 kN, between the lower bound of 45 kN and the upper bound of 240 kN. The vertical force magnitude is 0.2 x 1.0 x 100 = 20 kN. Check Fp with 20 kN upward and again with 20 kN downward.
