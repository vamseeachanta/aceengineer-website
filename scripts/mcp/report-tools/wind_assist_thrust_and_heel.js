'use strict';

// Report entries for wind_assist_thrust_and_heel (format in README.md).
module.exports = {
  labels: {
    rig_type: ['Rig type', '', ''],
    heel_lever_m: ['Heel lever of the side force', 'z_h', 'm'],
    setting: ['Setting (spin ratio or wing angle)', 'k', 'as in the table'],
    table_source: ['Source of the table', '', ''],
    table_locator: ['Locator in the source', '', ''],
    ship_speed_mps: ['Ship speed', 'V_s', 'm/s'],
    wind_reference: ['Wind reference', '', ''],
    wind_speed_mps: ['Wind speed', 'V_w', 'm/s'],
    wind_angle_deg: ['Wind angle from the bow', 'β', 'deg'],
    z_ref_m: ['Rig reference height', 'z_ref', 'm'],
    rho: ['Air density', 'ρ', 'kg/m³'],
    gm_m: ['Metacentric height', 'GM', 'm'],
    setting_name: ['Setting', '', ''],
    total_area_m2: ['Total sail area', 'A_tot', 'm²'],
    aws_mps: ['Apparent wind speed', 'AWS', 'm/s'],
    awa_deg: ['Apparent wind angle', 'AWA', 'deg'],
    thrust_n: ['Thrust', 'X', 'N'],
    side_force_n: ['Side force', 'Y', 'N'],
    heel_moment_nm: ['Heeling moment', 'M', 'N m'],
    drive_power_w: ['Rotor drive power', 'P', 'W'],
    best_thrust: ['Row with the most thrust', '', ''],
    worst_heel: ['Row with the worst heeling moment', '', ''],
    same_setting: ['Most thrust and worst heel at the same setting', '', ''],
    'wind_assist_thrust_and_heel.count': ['Number of units', 'n', '1'],
    'wind_assist_thrust_and_heel.rows': ['Rows of the table', '', ''],
    'wind_assist_thrust_and_heel.cp': ['Rotor power coefficient', 'C_P', '1'],
    'wind_assist_thrust_and_heel.heel_deg': ['Small-angle heel', 'φ', 'deg'],
  },
  plot: ({ n }) => ({
    checked: i => `Thrust and heel of ${i.count} ${i.rig_type.replace('_', ' ')} unit(s) at ${i.table.length} settings of the user\'s lift and drag data, `
      + `wind ${n(i.wind_speed_mps)} m/s (${i.wind_reference.replace(/_/g, ' ')}) at ${n(i.wind_angle_deg)} deg`,
    still: 'the source of the lift and drag coefficients, sail interaction, hull windage and the stability booklet of the ship',
    limit: { none: 'No limit is an input: the heel is not compared with a stability criterion.' },
    sweep: { none: 'The result is a search over the user\'s settings, not a function of one input.' },
  }),
  answer: (i, r, n) => `Most thrust ${n(r.best_thrust.thrust_n)} N at ${r.setting_name.replace(/_/g, ' ')} `
    + `${n(r.best_thrust.setting)}; worst heeling moment ${n(r.worst_heel.heel_moment_nm)} N m at `
    + `${n(r.worst_heel.setting)}; apparent wind ${n(r.aws_mps)} m/s at ${n(r.awa_deg)} deg.`,
};
