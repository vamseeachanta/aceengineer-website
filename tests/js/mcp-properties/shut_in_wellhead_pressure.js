'use strict';

// Property spec for shut_in_wellhead_pressure; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented sweet gases (85 to 98 % methane, the rest ethane and propane), 2,000 to 12,000 psia at 2,000 to 18,000 ft.
  cases: r => {
    const c1 = uniform(r, 85, 98);
    const c2 = uniform(r, 0, 100 - c1);
    return {
      composition: { C1: c1, C2: c2, C3: 100 - c1 - c2 },
      p_bh_psia: uniform(r, 2000, 12000),
      t_bh_f: uniform(r, 150, 300),
      t_s_f: uniform(r, 40, 90),
      tvd_ft: uniform(r, 2000, 18000),
    };
  },
  // A higher bottom-hole pressure gives a higher wellhead pressure; a deeper column of the same gas loses more.
  dirs: {
    p_bh_psia: ['+wellhead_pressure_psia'],
    tvd_ft: ['-wellhead_pressure_psia'],
  },
  // Mole percent against mole fraction is checked in tests/js/mcp-tool-shut-in-wellhead-pressure.test.js.
};
