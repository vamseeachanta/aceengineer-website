'use strict';

// Property spec for towline_load; the format is in _helpers.js.
const { logUniform, pick } = require('./_helpers');

module.exports = {
  cases: r => ({ continuous_bollard_pull_t: logUniform(r, 5, 300), towing_area: pick(r, ['other', 'benign']), selected_mbl_t: logUniform(r, 10, 1500) }),
  dirs: {
    continuous_bollard_pull_t: ['+required_towline_mbl_t', '+required_bridle_leg_ulc_t', '+towline_utilisation', 'v-towline_strong_enough'],
    selected_mbl_t: ['-towline_utilisation', 'v+towline_strong_enough'],
  },
};
