# `tug_rom31_speed_thrust`

`tug_rom31_speed_thrust` gives the ahead thrust of a tug at a speed by Puertos del Estado ROM 3.1-99 (Spanish edition, free from puertos.es), Figure 5.05, p. 154, values and figure locators only. The figure plots ahead thrust in percent against tug speed in percent for a 2000 CV tug and six propulsion systems: fixed pitch, controllable pitch, each with and without a nozzle, Schottel and Voith-Schneider. From 0 to 55 % speed each curve is read separately (reading uncertainty ±1.0 point) and interpolated linearly between 5 % stations. From 55 % to 90 % the lines bunch and cross within their widths, so only the band from the lowest to the highest line is returned and the single-curve values are null. From 90 % to 100 % one common line runs to zero thrust (±1.5 points). The thrust is also given as a fraction of the curve's own zero-speed value, and in t when a bollard pull is given. Not established: the reference speed for 100 % (the figure does not state it), tugs other than 2000 CV, push in push mode and thrust in directions other than ahead. It is a port of digitalmodel `tug.rom31_speed_thrust.ahead_thrust_at_speed`, part of digitalmodel issue 7718.

Prompt:

> A fixed-pitch tug of 30 t bollard pull runs ahead at a speed fraction of 0.25 of the reference speed of the Spanish port recommendations (ROM) thrust curves. What ahead thrust does it keep?

Arguments:

```json
{
  "propeller": "fixed_pitch",
  "speed_fraction": 0.25,
  "bollard_pull_t": 30
}
```

Result:

```json
{
  "propeller": "fixed_pitch",
  "legend": "1. Hélices de paso fijo",
  "speed_percent": 25,
  "zero_speed_thrust_percent": 99.7,
  "thrust_percent": 92.1,
  "fraction_of_own_bollard_pull": 0.9237713139418254,
  "thrust_t": 27.713139418254762,
  "uncertainty_percent": 1,
  "band_percent_low": null,
  "band_percent_high": null,
  "status": "digitised"
}
```

Warning: Figure 5.05 is drawn for a 2000 CV tug; other powers are not covered by the figure

Warning: the reference speed for 100 % is not stated in the figure (thrust is zero there): not established

Warning: the curves give ahead thrust; push in push mode and thrust in other directions are not established by this source

At 25 % speed the fixed-pitch curve of Figure 5.05 reads 92.1 % against 99.7 % at zero speed, a fraction of 0.924 of its own bollard pull. A tug of 30 t bollard pull therefore keeps 27.713 t of ahead thrust, with a reading uncertainty of ±1.0 point of thrust.
