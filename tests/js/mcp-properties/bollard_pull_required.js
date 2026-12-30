'use strict';

// Property spec for bollard_pull_required; the format is in _helpers.js.
const { TOOLS, uniform } = require('./_helpers');

module.exports = {
  cases: r => ({ ...TOOLS.find(t => t.name === 'bollard_pull_required').example, wind_speed_m_s: uniform(r, 0, 30), current_speed_m_s: uniform(r, 0, 2.5), bow_area_m2: uniform(r, 10, 200), beam_m: uniform(r, 10, 60), hs_m: uniform(r, 0, 5), tug_efficiency: uniform(r, 0.5, 1) }),
  dirs: {
    wind_speed_m_s: ['+required_bollard_pull_tf'], current_speed_m_s: ['+required_bollard_pull_tf'], bow_area_m2: ['+required_bollard_pull_tf'],
    beam_m: ['+required_bollard_pull_tf'], hs_m: ['+required_bollard_pull_tf'], drag_coefficient: ['+required_bollard_pull_tf'],
    reflection_coefficient: ['+required_bollard_pull_tf'], tug_efficiency: ['-required_bollard_pull_tf'],
  },
  scale: [{ by: { tug_efficiency: 0.5 }, expect: { required_bollard_pull_tf: 2, tow_force_tf: 1 } }],
};
