'use strict';

// Property spec for energization_readiness_check; the format is in _helpers.js.
const { uniform, pick, TOOLS } = require('./_helpers');

const tool = TOOLS.find(t => t.name === 'energization_readiness_check');
const TYPES = tool.inputSchema.properties.equipment_type.enum;
const RECORDS = tool.inputSchema.properties.test_records_present.items.enum;
const gapCount = r => r.readiness_gaps.length;

module.exports = {
  // Invented equipment: any type, a random subset of record names, 0 to 20 ohm against an optional 1 to 25 ohm limit.
  cases: r => {
    const args = {
      equipment_type: pick(r, TYPES),
      test_records_present: RECORDS.filter(() => r() < 0.6),
      protection_settings_set: r() < 0.7,
      as_builts: r() < 0.7,
      safe_work_condition_confirmed: r() < 0.5,
    };
    if (r() < 0.8) args.grounding_resistance_ohm = uniform(r, 0, 20);
    if (r() < 0.5) args.ground_resistance_limit_ohm = uniform(r, 1, 25);
    return args;
  },
  paths: [
    // Adding a record that was missing cannot add a gap.
    args => {
      const add = RECORDS.find(x => !args.test_records_present.includes(x));
      return {
        args: { ...args, test_records_present: add ? [...args.test_records_present, add] : args.test_records_present },
        check: (a, b) => gapCount(b) <= gapCount(a) && (!a.ready || b.ready),
      };
    },
    // Confirming the safe work condition cannot add a gap, and it changes nothing for mechanical equipment.
    args => ({
      args: { ...args, safe_work_condition_confirmed: true },
      check: (a, b) => gapCount(b) <= gapCount(a)
        && (a.safe_work_gate_applies || JSON.stringify(a.readiness_gaps) === JSON.stringify(b.readiness_gaps)),
    }),
    // A higher project limit cannot add a gap; ready is then never lost.
    args => ({
      args: { ...args, ground_resistance_limit_ohm: (args.ground_resistance_limit_ohm ?? 5) * 1.15 },
      check: (a, b) => gapCount(b) <= gapCount(a) && (!a.ready || b.ready),
    }),
    // The result is never a sign-off.
    args => ({ args, check: (a, b) => a.sign_off === false && b.sign_off === false && a.ready === (a.readiness_gaps.length === 0) }),
  ],
};
