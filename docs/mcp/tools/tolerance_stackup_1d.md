# `tolerance_stackup_1d`

`tolerance_stackup_1d` stacks a one-dimensional dimension chain and gives the gap by worst case and by root-sum-square (RSS). Each link is a nominal with a symmetric `tol` or with `plus` and `minus` deviations, a direction (+1 widens the gap, -1 narrows it) and a distribution (normal at +/- sigma_level sigma, uniform or symmetric triangular). The result gives the worst-case range, the RSS mean, half-band and range, the gap standard deviation, the percentage out of specification for a normal gap, Cp and Cpk (NIST/SEMATECH e-Handbook 6.1.6) and the share of gap variance per link. It is a port of digitalmodel `specialized.manufacturing.tolerance_stackup.tolerance_stackup_1d`, part of digitalmodel issue 8063. Not offered: the Monte Carlo method of the engine, whose NumPy random stream cannot be reproduced in the server. Not modelled: ASME Y14.5 geometric tolerances, datum shifts and bonus tolerance; give each link as its effective size tolerance. The inputs below are a synthetic chain chosen for hand arithmetic.

Prompt:

> A 10 ± 0.1 mm spacer and a 20 ± 0.2 mm shaft sit inside a 30.5 ± 0.2 mm housing; the gap shall be between 0 and 1 mm. What are the worst-case and RSS gap limits, and what are Cp and Cpk?

Arguments:

```json
{
  "dimension_chain": [
    {
      "name": "housing",
      "nominal": 30.5,
      "tol": 0.2
    },
    {
      "name": "spacer",
      "nominal": 10,
      "tol": 0.1,
      "direction": -1
    },
    {
      "name": "shaft",
      "nominal": 20,
      "tol": 0.2,
      "direction": -1
    }
  ],
  "method": "rss",
  "lower_spec": 0,
  "upper_spec": 1
}
```

Result:

```json
{
  "method": "rss",
  "gap_nominal": 0.5,
  "limits": {
    "min": 0.19999999999999996,
    "max": 0.8
  },
  "worst_case": {
    "min": 1.7763568394002505e-15,
    "max": 0.9999999999999982,
    "within_spec": true
  },
  "rss": {
    "mean": 0.5,
    "half_band": 0.30000000000000004,
    "min": 0.19999999999999996,
    "max": 0.8,
    "sigma": 0.1,
    "percent_out_of_spec": 0.00005733031437583913,
    "capability": {
      "cp": 1.6666666666666665,
      "cpk": 1.6666666666666665,
      "cpu": 1.6666666666666665,
      "cpl": 1.6666666666666665
    }
  },
  "variance_contribution": [
    {
      "name": "housing",
      "percent": 44.444444444444436
    },
    {
      "name": "spacer",
      "percent": 11.111111111111109
    },
    {
      "name": "shaft",
      "percent": 44.444444444444436
    }
  ],
  "links": [
    {
      "name": "housing",
      "nominal": 30.5,
      "plus": 0.2,
      "minus": 0.2,
      "direction": 1,
      "distribution": "normal",
      "mean": 30.5,
      "half_band": 0.2,
      "sigma": 0.06666666666666667
    },
    {
      "name": "spacer",
      "nominal": 10,
      "plus": 0.1,
      "minus": 0.1,
      "direction": -1,
      "distribution": "normal",
      "mean": 10,
      "half_band": 0.1,
      "sigma": 0.03333333333333333
    },
    {
      "name": "shaft",
      "nominal": 20,
      "plus": 0.2,
      "minus": 0.2,
      "direction": -1,
      "distribution": "normal",
      "mean": 20,
      "half_band": 0.2,
      "sigma": 0.06666666666666667
    }
  ],
  "specification": {
    "lower": 0,
    "upper": 1
  }
}
```

Warning: RSS out-of-specification fraction takes the gap as normal

The nominal gap is 30.5 - 10 - 20 = 0.5 mm. By worst case it runs from 30.3 - 10.1 - 20.2 = 0 to 30.7 - 9.9 - 19.8 = 1 mm, which just fits the 0 to 1 mm specification. By RSS the half-band is sqrt(0.2^2 + 0.1^2 + 0.2^2) = 0.3 mm, so the gap is 0.2 to 0.8 mm; with every link normal at 3 sigma the gap sigma is 0.1 mm, and Cp = 1 / 0.6 = 1.667 and Cpk = 0.5 / 0.3 = 1.667.
