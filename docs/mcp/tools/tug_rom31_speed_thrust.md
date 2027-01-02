# `tug_rom31_speed_thrust`

`tug_rom31_speed_thrust` estimates ahead thrust from Puertos del Estado ROM 3.1-99 (Spanish edition, Figure 5.05, p. 154, values and figure locators only). The figure plots thrust against speed, both in percent, for a 2000 CV tug. It compares fixed and controllable pitch, each with and without a nozzle, plus Schottel and Voith-Schneider.

From 0 to 55 % speed, the tool interpolates linearly between readings on each curve (reading uncertainty ±1.0 point). Stations are normally 5 percentage points apart. In the digitised data, curve 6 (Voith-Schneider) has no station at 35 % speed, so the tool interpolates across the 10-point gap from 30 % to 40 %. At 35 % speed the thrust is halfway between 75.7 % and 72.5 %, giving 74.1 %.

Between 55 % and 90 % speed, the lines bunch and cross within their widths, so only the band from the lowest to the highest line is returned and the single-curve values are null. From 90 % to 100 % one common line runs to zero thrust (±1.5 points). The tool also gives thrust as a fraction of each curve’s own zero-speed value and in tonnes when a bollard pull is given.

Figure 5.05 does not specify the reference speed for 100 %. Equating it with the tug’s full speed is an assumption. The figure does not establish thrust for tugs of other powers, push in push mode or thrust in directions other than ahead. The tool is a port of digitalmodel `tug.rom31_speed_thrust.ahead_thrust_at_speed`, part of digitalmodel issue 7718.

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

## Continual improvement

Check the reference speed and the missing 35 % station against a higher-resolution publisher drawing if one becomes available.
