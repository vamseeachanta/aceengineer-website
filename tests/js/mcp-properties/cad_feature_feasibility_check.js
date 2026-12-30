'use strict';

// Property spec for cad_feature_feasibility_check; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented sheet-metal parts: one hole and one flange on stock 0.5 to 3 mm.
  cases: r => {
    const t = uniform(r, 0.5, 3);
    return { process: 'sheet_metal', features: [
      { type: 'hole', diameter: uniform(r, 0.3, 6), thickness: t, edge_distance: uniform(r, 0.5, 8) },
      { type: 'flange', length: uniform(r, 1, 20), thickness: t },
    ] };
  },
  paths: [
    // A longer flange cannot add a flange breach.
    args => {
      const features = args.features.map(f => ({ ...f }));
      features[1].length *= 1.5;
      const count = r => r.violations.filter(v => v.rule === 'flange_length_min').length;
      return { args: { ...args, features }, check: (a, b) => count(b) <= count(a) };
    },
    // The part is feasible exactly when no error-severity breach remains.
    args => ({ args, check: (a, b) => b.feasible === !b.violations.some(v => v.severity === 'error') }),
  ],
};
