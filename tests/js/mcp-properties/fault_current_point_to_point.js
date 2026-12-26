'use strict';

// Property spec for fault_current_point_to_point; the format is in _helpers.js.
const { uniform, logUniform, notAbove, close } = require('./_helpers');

module.exports = {
  // Invented transformers: 10 kVA to 50 MVA, 2 % to 12 % impedance, 208 V to 34.5 kV secondary,
  // primary 2.4 kV to 230 kV with 1 kA to 60 kA available.
  cases: r => ({
    transformer_kva: logUniform(r, 10, 50000),
    transformer_percent_z: uniform(r, 2, 12),
    secondary_volts_ll: logUniform(r, 208, 34500),
    primary_volts_ll: logUniform(r, 2400, 230000),
    primary_short_circuit_a: logUniform(r, 1000, 60000),
  }),
  paths: [
    // Including the source can only lower the fault current below the infinite-bus value.
    args => ({ args, check: (a, b) => notAbove(b.fault_current_a, b.fault_current_infinite_source_a) }),
    // A stronger utility (more available current) cannot lower the bus fault current.
    args => ({
      args: { ...args, primary_short_circuit_a: args.primary_short_circuit_a * 1.15 },
      check: (a, b) => notAbove(a.fault_current_a, b.fault_current_a),
    }),
    // A higher transformer impedance cannot raise the fault current.
    args => ({
      args: { ...args, transformer_percent_z: args.transformer_percent_z * 1.15 },
      check: (a, b) => notAbove(b.fault_current_a, a.fault_current_a),
    }),
    // Doubling the secondary voltage halves the full-load and infinite-bus currents.
    args => ({
      args: { ...args, secondary_volts_ll: args.secondary_volts_ll * 2 },
      check: (a, b) => close(b.full_load_current_a, a.full_load_current_a / 2, 1e-12)
        && close(b.fault_current_infinite_source_a, a.fault_current_infinite_source_a / 2, 1e-12),
    }),
  ],
};
