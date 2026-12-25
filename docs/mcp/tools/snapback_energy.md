# `snapback_energy`

`snapback_energy` returns the elastic energy in kJ stored in a loaded towline or mooring line, with the line as a linear spring. Supply `line_load_t`, `line_length_m`, `line_mbl_t` and `elongation_at_break_percent`. A load above the breaking load is refused. It gives no snap-back zone, recoil speed or safe distance.

Prompt:

> A towline parts at a load of 100 t. It is 50 m long, has a minimum breaking load of 200 t and stretches 20 percent at break. How much elastic energy does it release?

Arguments:

```json
{
  "line_load_t": 100,
  "line_length_m": 50,
  "line_mbl_t": 200,
  "elongation_at_break_percent": 20
}
```

Result:

```json
{
  "stored_energy_kj": 2451.6625,
  "line_stretch_m": 5.0,
  "load_to_mbl_ratio": 0.5
}
```

Warning: A low value does not mean that a line is safe to stand near. Treat every loaded line as a snap-back hazard.
