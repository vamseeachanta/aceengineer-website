'use strict';

// digitalmodel #5503, jackup_wet_tow.drift_to_hazard with constant advection.
const { RefusedInput } = require('../tools/common');

const velocity = { type: 'number', description: 'Towards, signed [m/s]' };
const properties = {
  current_east_m_s: velocity,
  current_north_m_s: velocity,
  wind_east_m_s: velocity,
  wind_north_m_s: velocity,
  wind_drift_factor: { type: 'number', minimum: 0, maximum: 1, description: 'Fraction of wind speed [dimensionless]' },
  wave_east_m_s: velocity,
  wave_north_m_s: velocity,
  hazard_distance_m: { type: 'number', exclusiveMinimum: 0, description: 'To first hazard along drift track [m]' },
};

function compute(a) {
  const east = a.current_east_m_s + a.wind_drift_factor * a.wind_east_m_s + a.wave_east_m_s;
  const north = a.current_north_m_s + a.wind_drift_factor * a.wind_north_m_s + a.wave_north_m_s;
  const speed = Math.hypot(east, north);
  const minutes = speed === 0 ? null : a.hazard_distance_m / (60 * speed);
  if (!Number.isFinite(speed) || (speed > 0 && (!Number.isFinite(minutes) || minutes === 0))) {
    throw new RefusedInput('Drift speed or arrival time is outside the numeric range. Check velocities in m/s and hazard_distance_m in metres');
  }
  const angle = Math.atan2(east, north) * 180 / Math.PI;
  const warnings = [
    'Verify the hazard lies on the calculated track. Recovery time, residual tug control and clearance are not established.',
  ];
  if (speed === 0) warnings.push('Zero net drift gives no bearing or finite arrival time. A change in forcing can restore drift.');
  return {
    result: {
      east_m_s: east, north_m_s: north, speed_m_s: speed,
      bearing_deg: speed === 0 ? null : (angle < 0 ? angle + 360 : angle),
      hazard_min: minutes,
    },
    method: 'Add current, wind times wind_drift_factor and wave drift component by component. '
      + 'Bearing is clockwise from north towards drift. Divide along-track metres by 60 times speed in m/s for minutes.',
    references: ['digitalmodel.tug.jackup_wet_tow.drift_to_hazard with data_systems.drift_trajectory.advective_displacement_m'],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: '9a662ea0d3ef6a3d1e1022f7bb9cc93ef431f130',
      section: 'tug.jackup_wet_tow.drift_to_hazard',
      note: 'Constant vector advection. The calculation applies no towing standard or recovery criterion.',
    }],
    assumptions: [
      'Free drift starts at parting and stays constant. No acceleration, yaw or restraint by a surviving line.',
      'Wave drift is independent of the supplied current and wind contribution.',
    ],
    validity_range: [
      'Straight track to a known hazard at positive distance. Wind drift factor from 0 to 1. No chart search, cross-track allowance or tug selection.',
      'Use signed east and north velocities towards motion, including wind. A wind reported from a direction must be reversed.',
      'When the contributions nearly cancel, small changes can reverse the track and greatly change the arrival time.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'drift_to_hazard',
  title: 'Free drift after towline failure (draft)',
  description: 'Draft. Constant free drift after parting. Bearing (°), speed (m/s), time (min) to an on-track hazard. No recovery verdict.',
  inputSchema: { type: 'object', additionalProperties: false, required: Object.keys(properties), properties },
  crossCheck: () => null,
  unitChecks: [{
    note: a => `Wind drift is ${Number((100 * a.wind_drift_factor).toPrecision(7))} percent of wind speed.`,
  }],
  compute,
  portedFrom: ['digitalmodel.tug.jackup_wet_tow.drift_to_hazard'],
  source: 'mcp-server/drafts/drift-to-hazard.js',
  links: {},
  example: {
    current_east_m_s: 0.5, current_north_m_s: 0, wind_east_m_s: 15, wind_north_m_s: 0,
    wind_drift_factor: 0.02, wave_east_m_s: 0.2, wave_north_m_s: 0, hazard_distance_m: 1800,
  },
  catalog: {
    label: { text: 'time to a hazard', intro: 'estimate free drift after a towline parts' },
    page: {
      summary: 'Drift velocity, bearing and time to the first hazard along a specified track after a towline parts.',
      basis: 'Constant current, wind drift and wave drift',
      example: 'All velocities point east. With 0.5 m/s current, 15 m/s wind, wind factor 0.02 and 0.2 m/s wave drift, when does the tow reach a hazard 1800 m east?',
    },
  },
};
