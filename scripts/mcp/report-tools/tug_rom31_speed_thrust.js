'use strict';

// Report entries for tug_rom31_speed_thrust (format in README.md).
module.exports = {
  labels: {
    propeller: ['Propeller system (ROM 3.1-99 row or curve)', 'row', '—'],
    speed_fraction: ['Tug speed over the reference speed of the curves', 'V/V_100', '-'],
    bollard_pull_t: ['Bollard pull at zero speed', 'T_PF', 't'],
    legend: ['Figure 5.05 legend as printed', 'curve', '—'],
    speed_percent: ['Tug speed', 'V', '%'],
    zero_speed_thrust_percent: ['Thrust of the curve at zero speed', 'E_0', '%'],
    thrust_percent: ['Ahead thrust at the speed', 'E', '%'],
    fraction_of_own_bollard_pull: ['Thrust over the curve zero-speed thrust', 'E/E_0', '—'],
    thrust_t: ['Ahead thrust at the speed', 'T', 't'],
    uncertainty_percent: ['Reading uncertainty of the curve', 'u', '%'],
    band_percent_low: ['Lowest line of the unresolved band', 'E_low', '%'],
    band_percent_high: ['Highest line of the unresolved band', 'E_high', '%'],
  },
  plot: () => ({
    checked: i => `ROM 3.1-99 ahead thrust against speed of a ${i.propeller} tug at speed fraction ${i.speed_fraction}`,
    still: 'push in push mode, thrust in other directions and tugs other than 2000 CV',
    limit: { none: 'No limit is an input: the tool returns the curve reading, not a check.' },
    // Inside the separate-curve range (0 to 55 % speed), so every point has a single-curve value.
    sweep: { input: 'speed_fraction', range: [0, 0.55], y: 'thrust_percent' },
  }),
  answer: (i, r, n) => (r.status === 'band'
    ? `ROM 3.1-99 Figure 5.05 does not resolve the single curve at ${n(r.speed_percent)} % speed; all lines lie `
      + `between ${n(r.band_percent_low)} and ${n(r.band_percent_high)} %.`
    : `ROM 3.1-99 Figure 5.05 gives ${n(r.thrust_percent)} % ahead thrust at ${n(r.speed_percent)} % speed `
      + `(${r.propeller}), ${n(r.fraction_of_own_bollard_pull)} of its zero-speed value.`),
};
