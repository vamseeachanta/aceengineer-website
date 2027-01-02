# `fault_current_point_to_point`

`fault_current_point_to_point` estimates the bolted three-phase fault current at a transformer secondary bus. It ports digitalmodel `power.protection.fault_current.fault_current_point_to_point` (issue 8056). Voltages are line-to-line in V and currents are in A.

- Secondary full-load current is `I_FL = 1000 kVA / (sqrt(3) V_LL)`.
- Utility short-circuit power is `kVA_sc = sqrt(3) V_LL,primary I_SC,primary / 1000`. Source impedance on the transformer base is `%Z_source = 100 kVA / kVA_sc`.
- For equal impedance angles, `I_SC = 100 I_FL / (%Z_transformer + %Z_source)`. Adding magnitudes can underestimate current when the angles differ. With an infinite bus, `I_SC = 100 I_FL / %Z_transformer`.

The margin is the interrupting rating less the estimated current. A rating below the estimate fails. For passive resistive-inductive impedances, a pass requires the rating to cover the infinite-bus current using both the entered %Z and the magnitude from %R and %X if supplied. Otherwise the check is indeterminate (`rating_satisfied: null`). The verdict is also null when no rating is supplied.

Reports recheck saved passes against the infinite-bus current for each supplied transformer impedance. If an earlier pass covered only the estimate, the report shows an indeterminate rating. The saved numbers, failures and original review record stay unchanged.

`x_over_r` gives only the transformer X/R from %X and %R. The screen omits circuit X/R, asymmetrical current, conductor runs, motor contribution, transformer impedance tolerance, single-phase, line-to-ground and arcing faults, and arc-flash energy.

The example follows [J. Phillips, IAEI Magazine, July/August 2018](https://iaeimagazine.org/2018/july-august-2018/short-circuit-calculations-using-transformer-and-source-impedance/).

Prompt:

> A 1500 kVA, 480 V transformer with 5.75 % impedance is fed from a 13200 V system with 6740 A of available short-circuit current. What is the fault current at the secondary bus, with the source and with an infinite bus?

Arguments:

```json
{
  "transformer_kva": 1500,
  "transformer_percent_z": 5.75,
  "secondary_volts_ll": 480,
  "primary_volts_ll": 13200,
  "primary_short_circuit_a": 6740
}
```

Result:

```json
{
  "full_load_current_a": 1804.2195912175807,
  "source_percent_impedance": 0.9734122423617917,
  "total_percent_impedance": 6.723412242361792,
  "fault_current_a": 26834.87976313344,
  "fault_current_infinite_source_a": 31377.732021175314,
  "short_circuit_kva": 154097.09624778785,
  "x_over_r": null,
  "rating_margin_a": null,
  "rating_satisfied": null
}
```

Warning: The fault current and rating margin assume equal impedance angles. The utility angle is unknown and the actual current may be higher.

Warning: X/R not established: percent impedance alone does not give the resistance and reactance split, so no asymmetrical (momentary) current is reported

Warning: no equipment rating given; the interrupting-rating check is not made

Warning: screening value from the caller's data: motor contribution, transformer impedance tolerance, conductor runs to downstream buses, and single-phase, line-to-ground and arcing faults are not included; this is not a short-circuit study

The full-load current is 1500e3 / (sqrt(3) x 480) = 1804.2 A, against the published 1804 A. The utility supplies sqrt(3) x 13200 x 6740 / 1000 = 154,097 kVA, so the source impedance on the 1500 kVA base is 0.973 % (published 0.97 %) and the total is 6.723 %. Using unrounded values gives a bus fault current of 26,835 A with the source and 31,378 A with an infinite bus. The article publishes 26,845 A and 31,374 A, computed from its rounded intermediates. Both agree within 0.1 %. With a 25 kA equipment rating the check fails by 1835 A; with 35 kA it passes.
