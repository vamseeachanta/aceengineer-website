# `towline_load`

`towline_load` returns the minimum breaking load of a towline in tonnes-force from the tug bollard pull (DNV-ST-N001, December 2023, 11.13.3, Table 11-18), with the bridle leg capacity (11.13.3.5). Supply `continuous_bollard_pull_t` and `towing_area` (`benign` or `other`). `selected_mbl_t` is optional and adds the utilisation of that line. Towage in ice, towline length and tug class rules are not covered.

Prompt:

> What minimum breaking load does the towline need for a tug with a continuous bollard pull of 60 tonnes, towing outside a benign area, and is a 200 tonne line strong enough?

Arguments:

```json
{
  "continuous_bollard_pull_t": 60,
  "towing_area": "other",
  "selected_mbl_t": 200
}
```

Result:

```json
{
  "required_towline_mbl_t": 160,
  "bollard_pull_factor": 2.6666666666666665,
  "required_bridle_leg_ulc_t": 200,
  "towline_utilisation": 0.8,
  "towline_strong_enough": true
}
```
