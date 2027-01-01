'use strict';

const { validate } = require('../../../mcp-server/validate');
const { same } = require('../../../mcp-server/limits');
const { RefusedInput } = require('../../../mcp-server/tools/common');
const { compute, governorCapacity, inputSchema, crossCheck } = require('../../../mcp-server/tools/microgrid-load-step-screen');

// Report entries for microgrid_load_step_screen (format in README.md).
module.exports = {
  labels: {
    inertia_constant_h_s: ['Aggregate inertia constant', 'H', 's'],
    droop_pct: ['Governor droop', 'R', '%'],
    system_mva: ['System base', 'S', 'MVA'],
    step_load_mw: ['Load step', 'ΔP_L', 'MW'],
    spinning_reserve_mw: ['Spinning reserve', 'P_res', 'MW'],
    governor_time_constant_s: ['Governor time constant', 'T_g', 's'],
    load_damping_pu: ['Load damping', 'D', 'pu/pu'],
    nominal_frequency_hz: ['Nominal frequency', 'f0', 'Hz'],
    nadir_limit_hz: ['Lowest allowed frequency', 'f_min', 'Hz'],
    rocof_limit_hz_per_s: ['Allowed rate of change of frequency', 'RoCoF_max', 'Hz/s'],
    per_unit_step: ['Load step on the system base', 'p', 'pu'],
    rocof_hz_per_s: ['Initial rate of change of frequency', 'RoCoF', 'Hz/s'],
    rocof_within_limit: ['RoCoF within the limit', 'RoCoF ok', '—'],
    steady_state_deviation_hz: ['Steady-state frequency deviation', 'Δf_ss', 'Hz'],
    steady_state_frequency_hz: ['Steady-state frequency', 'f_ss', 'Hz'],
    frequency_nadir_deviation_hz: ['Frequency nadir deviation', 'Δf_nadir', 'Hz'],
    frequency_nadir_hz: ['Frequency nadir', 'f_nadir', 'Hz'],
    time_to_nadir_s: ['Time to nadir', 't_nadir', 's'],
    damping_ratio: ['Damping ratio', 'ζ', '—'],
    natural_frequency_rad_s: ['Natural frequency', 'ω_n', 'rad/s'],
    settling_time_s: ['Settling time to the 2 % band', 't_s', 's'],
    settling_band_pct: ['Settling band', 'band', '%'],
    nadir_within_limit: ['Nadir within the limit', 'nadir ok', '—'],
    load_shed_lower_bound_mw: ['Lower bound on load shed', 'P_min', 'MW'],
    load_shed_required_mw: ['Load shed required', 'P_shed', 'MW'],
  },
  plot: ({ q }) => ({
    checked: i => `Frequency response of an island to a load step of ${q(i, 'step_load_mw')}`,
    still: 'turbine or engine dynamics beyond Tg, inverter-based resources, protection and the frequency limits of the governing rule',
    // Limits only when the caller gives them; none are held.
    limit: [
      { name: 'Initial |RoCoF|', value: (i, r) => Math.abs(r.rocof_hz_per_s), limitName: 'the caller RoCoF limit',
        limit: i => i.rocof_limit_hz_per_s ?? null, unit: 'Hz/s' },
      { name: 'Nadir deviation', value: (i, r) => (r.nadir_within_limit === null ? null : -r.frequency_nadir_deviation_hz),
        limitName: 'the caller nadir limit', limit: i => (i.nadir_limit_hz === undefined ? null : (i.nominal_frequency_hz ?? 60) - i.nadir_limit_hz), unit: 'Hz' },
    ],
    sweep: { input: 'step_load_mw', span: [0.5, 1.5], y: 'frequency_nadir_hz' },
  }),
  // i follows the screen's input schema and cross-check. r supplies finite
  // measurements, boolean or unresolved verdicts and nonnegative shedding
  // (a lower bound if the total is unknown), each equal within 1e-9 relative
  // to a fresh compute(i). n is the report's number formatter.
  answer(i, r, n) {
    const invalid = validate(inputSchema, i) || crossCheck(i);
    if (invalid) throw new RefusedInput(invalid);
    const number = { type: 'number' };
    const transient = i.governor_time_constant_s === undefined ? { type: 'null' } : number;
    const duration = { type: ['number', 'null'], minimum: 0 };
    const shedAmount = { type: 'number', minimum: 0 };
    const verdict = { type: ['boolean', 'null'] };
    const fields = {
      rocof_hz_per_s: number, steady_state_frequency_hz: number,
      nominal_frequency_hz: inputSchema.properties.nominal_frequency_hz,
      damping_ratio: transient, frequency_nadir_hz: transient, frequency_nadir_deviation_hz: transient,
      time_to_nadir_s: duration,
      rocof_within_limit: verdict, nadir_within_limit: verdict,
      load_shed_required_mw: shedAmount,
    };
    const required = Object.keys(fields);
    if (i.nadir_limit_hz !== undefined && r?.load_shed_required_mw === null) {
      fields.load_shed_required_mw = { type: 'null' };
      required.push('load_shed_lower_bound_mw');
    }
    // Validate measurements shown only in the results table when present.
    const properties = {
      ...fields, load_shed_lower_bound_mw: shedAmount, per_unit_step: number,
      steady_state_deviation_hz: number, natural_frequency_rad_s: transient,
      settling_time_s: duration, settling_band_pct: number,
    };
    const problem = validate({ type: 'object', properties, required }, r);
    if (problem) throw new RefusedInput(problem);
    // A saved reply is reported only if it is what the screen returns now for
    // the same inputs. Older replies judged reserve or nadir by earlier rules;
    // refuse them as a whole so no table repeats an obsolete decision.
    const fresh = compute(i).result;
    const stale = [...new Set([...Object.keys(fresh), 'load_shed_lower_bound_mw'])].filter((k) => {
      const saved = r[k] ?? null;
      const now = fresh[k] ?? null;
      return typeof saved === 'number' && typeof now === 'number' ? !same(saved, now) : saved !== now;
    });
    if (stale.length) {
      throw new RefusedInput(`The saved ${stale.join(', ')} differ from a fresh calculation with these inputs. `
        + 'Recalculate the load step and save a new reply.');
    }
    const { beyondReserve } = governorCapacity(i, fresh.damping_ratio);
    return `Initial RoCoF is ${n(r.rocof_hz_per_s)} Hz/s and the steady-state frequency ${n(r.steady_state_frequency_hz)} Hz; `
      + (beyondReserve ? 'the linear nadir is invalid above the reserve'
        : r.frequency_nadir_hz === null ? 'the nadir is not established without a governor time constant'
        : (r.time_to_nadir_s === null ? `the response does not overshoot, so the lowest frequency is the steady state ${n(r.frequency_nadir_hz)} Hz`
          : `the nadir is ${n(r.frequency_nadir_hz)} Hz at ${n(r.time_to_nadir_s)} s`))
      + (r.rocof_within_limit === null ? '' : `; |RoCoF| to the limit of ${n(i.rocof_limit_hz_per_s)} Hz/s is ratio `
        + `${n(Math.abs(r.rocof_hz_per_s) / i.rocof_limit_hz_per_s)} (${r.rocof_within_limit ? 'inside' : 'beyond'} the limit)`)
      + (r.nadir_within_limit === null ? '' : `; the nadir deviation to the allowed ${n(r.nominal_frequency_hz - i.nadir_limit_hz)} Hz is ratio `
        + `${n(-r.frequency_nadir_deviation_hz / (r.nominal_frequency_hz - i.nadir_limit_hz))} (${r.nadir_within_limit ? 'inside' : 'beyond'} the limit)`)
      + (r.load_shed_required_mw === null
        ? `. The lower bound on load shed is ${n(r.load_shed_lower_bound_mw)} MW. The total is not established until the nadir limit is checked.`
        : `; load shed required ${n(r.load_shed_required_mw)} MW.`);
  },
};
