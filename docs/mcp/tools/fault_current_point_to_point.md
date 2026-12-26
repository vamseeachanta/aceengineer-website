# `fault_current_point_to_point`

`fault_current_point_to_point` gives the bolted three-phase fault current at a transformer secondary bus, with the transformer and the utility source in series on the transformer base. The secondary full-load current is I_FL = kVA / (sqrt(3) V_LL); the utility source impedance is %Z_source = 100 kVA / kVA_sc with kVA_sc = sqrt(3) V_LL,primary I_SC,primary; the fault current is I_SC = 100 I_FL / (%Z_transformer + %Z_source), and 100 I_FL / %Z_transformer with an infinite bus (J. Phillips, "Short-circuit calculations using transformer and source impedance", IAEI Magazine, July/August 2018). With an equipment interrupting rating it gives the margin, rating less fault current. It is a port of digitalmodel `power.protection.fault_current.fault_current_point_to_point`, part of digitalmodel issue 8056. Not established: X/R and any asymmetrical current unless the caller gives the transformer %R and %X; conductor runs to downstream buses (the f-factor step, whose conductor constants are not held), motor contribution, the transformer impedance tolerance, single-phase, line-to-ground and arcing faults, and arc-flash energy. This is a screening value, not a short-circuit study. The inputs below are the IAEI worked example.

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

Warning: X/R not established: percent impedance alone does not give the resistance and reactance split, so no asymmetrical (momentary) current is reported

Warning: no equipment rating given; the interrupting-rating check is not made

Warning: screening value from the caller's data: motor contribution, transformer impedance tolerance, conductor runs to downstream buses, and single-phase, line-to-ground and arcing faults are not included; this is not a short-circuit study

The full-load current is 1500e3 / (sqrt(3) x 480) = 1804.2 A, against the published 1804 A. The utility supplies sqrt(3) x 13200 x 6740 / 1000 = 154,097 kVA, so the source impedance on the 1500 kVA base is 0.973 % (published 0.97 %) and the total is 6.723 %. The bus fault current is 100 x 1804.2 / 6.723 = 26,835 A with the source and 31,378 A with an infinite bus. The article publishes 26,845 A and 31,374 A, computed from its rounded intermediates; both agree within 0.1 %. With a 25 kA equipment rating the check fails by 1835 A; with 35 kA it passes.
