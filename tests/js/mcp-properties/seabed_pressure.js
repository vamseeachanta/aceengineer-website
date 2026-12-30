'use strict';

// Property spec for seabed_pressure; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  cases: r => ({ density_kg_m3: uniform(r, 1000, 1030), height_m: uniform(r, 0, 3000), gravity_m_s2: 9.81, surface_pressure_pa: pick(r, [0, 101325]) }),
  dirs: { density_kg_m3: ['+seabed_pressure_pa'], height_m: ['+seabed_pressure_pa'], surface_pressure_pa: ['+seabed_pressure_pa'] },
  scale: [{ by: { height_m: 2, surface_pressure_pa: 0 }, expect: { column_pressure_rise_pa: 2 } }],
  units: [res => [
    [res.seabed_pressure_pa, res.seabed_pressure_mpa * 1e6],
    [res.seabed_pressure_pa, res.seabed_pressure_bar * 1e5],
    [res.seabed_pressure_pa, res.seabed_pressure_psi * 6894.757293168361],
  ]],
};
