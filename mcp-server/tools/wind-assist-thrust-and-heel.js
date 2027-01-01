'use strict';

// Port of digitalmodel.wind_propulsion.thrust_heel.thrust_and_heel_screen: thrust, side force and heeling moment of
// a rotor or wing sail at every row of the caller's CL/CD table, with the row of most thrust and the row of worst
// heel. Each row goes through the arithmetic of aero.sail_forces (and aero.apparent_wind, wind_at_height and
// heel_angle_deg) in the same order. The rotor coefficient lookup keeps the engine's linear interpolation at the
// row's own setting, so the last row is ys[n-2] + 1 x (ys[n-1] - ys[n-2]) as in the engine.
const { RefusedInput } = require('./common');

const RHO_AIR_CIRC896 = 1.225; // kg/m^3, MEPC.1/Circ.896 2.4.3.1.6.2
const ALPHA_CIRC896 = 1 / 9; // power-law exponent, Circ.896 2.4.3.1.3
const Z_CAP_CIRC896 = 300; // m, same paragraph
const G = 9.80665;
const MAX_ROWS = 40;
const RIG_SETTINGS = { rotor_sail: 'spin_ratio', wing_sail: 'wing_angle_deg' };
const WIND_REFERENCES = ['apparent', 'true_at_rig', 'true_10m'];

const LIMITS = [
  'No interaction between sails, or between the sails and the hull.',
  'No hull windage.',
  'No wind gradient over the sail: one reference height for the whole rig.',
  'Steady wind; coefficients are not corrected for heel or leeway.',
  'The table is searched at its rows only: no interpolation between settings, no extrapolation.',
];
const HEEL_CAUTION = 'The heel is the small-angle value asin(M / (Delta g GM)); the stability booklet of the ship '
  + 'governs (MEPC.1/Circ.896 2.4.4.4). Never a pass on stability.';

// Field titles are short for tools/list; the descriptions stay in tool_details.
const num = (title, extra = {}, description) => ({ type: 'number', ...extra, title, ...(description ? { description } : {}) });
const coeff = num('[dimensionless]', {}, 'Coefficient from the user\'s table [dimensionless]');

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['rig_type', 'area_m2', 'count', 'heel_lever_m', 'table', 'table_source', 'table_locator',
    'ship_speed_mps', 'wind_reference', 'wind_speed_mps', 'wind_angle_deg'],
  properties: {
    rig_type: { type: 'string', enum: Object.keys(RIG_SETTINGS) },
    area_m2: num('Per unit [m2]', { exclusiveMinimum: 0 }, 'Per unit: sail area of a wing, height x diameter of a rotor [m2]'),
    count: { type: 'integer', minimum: 1, maximum: 20, title: 'Units', description: 'Identical units, forces summed [dimensionless]' },
    heel_lever_m: num('[m]', {}, 'Height of the side force above the heel reference [m]'),
    table: {
      type: 'array',
      minItems: 2,
      maxItems: MAX_ROWS,
      title: 'CL/CD rows',
      description: 'The user\'s CL/CD table against the setting (spin ratio or wing angle in deg), settings strictly '
        + 'increasing; cp (rotor power coefficient) on every row or none',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['setting', 'cl', 'cd'],
        properties: {
          setting: num('Setting', {}, 'Spin ratio [dimensionless] of a rotor, or wing angle of a wing sail; unit as in the table [dimensionless]'),
          cl: coeff, cd: coeff, cp: coeff,
        },
      },
    },
    table_source: { type: 'string', minLength: 1, maxLength: 200, title: 'Document' },
    table_locator: { type: 'string', minLength: 1, maxLength: 200, title: 'Table or page' },
    ship_speed_mps: num('[m/s]', { minimum: 0 }, 'Ship speed through the air, used with a true wind [m/s]'),
    wind_reference: { type: 'string', enum: WIND_REFERENCES },
    wind_speed_mps: num('[m/s]', { minimum: 0 }, 'Apparent, true at the rig or true at 10 m, per wind_reference [m/s]'),
    wind_angle_deg: num('From bow [deg]', {}, 'From the bow; above 180 deg the wind is from port [deg]'),
    z_ref_m: num('For true_10m [m]', { exclusiveMinimum: 0 }, 'Rig reference height, needed with true_10m [m]'),
    rho: num('Default 1.225 [kg/m3]', { exclusiveMinimum: 0 }, 'Air density; Circ.896 2.4.3.1.6.2 value 1.225 if not given [kg/m3]'),
    displacement_t: num('With gm_m [t]', { exclusiveMinimum: 0 }, 'Displacement, given together with gm_m [t]'),
    gm_m: num('With displacement_t [m]', { exclusiveMinimum: 0 }, 'Metacentric height, given together with displacement_t [m]'),
  },
};

// Python's float modulo: the result takes the sign of the divisor.
const pyMod = (a, m) => {
  const r = a % m;
  return r !== 0 && r < 0 ? r + m : r;
};
const foldAngle = a => {
  const x = Math.abs(a) % 360;
  return x > 180 ? 360 - x : x;
};
const sideSign = a => (pyMod(a, 360) > 180 ? -1 : 1);
const deg = r => r * 180 / Math.PI;
const rad = d => d * Math.PI / 180;

// aero._interp at a table setting: bisect_right - 1, clamped to [0, n - 2].
function interpAt(xs, ys, x) {
  let i = 0;
  while (i < xs.length && xs[i] <= x) i += 1;
  i = Math.min(Math.max(i - 1, 0), xs.length - 2);
  const f = (x - xs[i]) / (xs[i + 1] - xs[i]);
  return ys[i] + f * (ys[i + 1] - ys[i]);
}

function crossCheck(a) {
  if (!a.table_source.trim()) return 'table_source must name the document the table comes from';
  if (!a.table_locator.trim()) return 'table_locator must name the table, figure or page';
  const settings = a.table.map(r => r.setting);
  if (settings.some((s, i) => i > 0 && s <= settings[i - 1])) return 'table settings must be strictly increasing';
  const withCp = a.table.filter(r => 'cp' in r).length;
  if (withCp && (a.rig_type !== 'rotor_sail' || withCp !== a.table.length)) {
    return 'cp is a rotor sail input, given on every row or on none';
  }
  if (('displacement_t' in a) !== ('gm_m' in a)) return 'displacement_t and gm_m are given together or not at all';
  if (a.wind_reference === 'true_10m' && !('z_ref_m' in a)) return 'z_ref_m is required with wind_reference \'true_10m\'';
  return null;
}

function compute(a) {
  const rho = 'rho' in a ? a.rho : RHO_AIR_CIRC896;
  const rows = a.table;
  let aws;
  let awaSigned;
  if (a.wind_reference === 'apparent') {
    aws = a.wind_speed_mps;
    awaSigned = a.wind_angle_deg;
  } else {
    let tws = a.wind_speed_mps;
    if (a.wind_reference === 'true_10m') tws = a.wind_speed_mps * (Math.min(a.z_ref_m, Z_CAP_CIRC896) / 10) ** ALPHA_CIRC896;
    const b = rad(foldAngle(a.wind_angle_deg));
    const u = a.ship_speed_mps + tws * Math.cos(b);
    const v = tws * Math.sin(b);
    aws = Math.hypot(u, v);
    const awa = aws > 0 ? deg(Math.atan2(v, u)) : 0;
    awaSigned = sideSign(a.wind_angle_deg) * awa;
  }
  const rotor = a.rig_type === 'rotor_sail';
  const hasCp = rotor && rows.length > 0 && 'cp' in rows[0];
  const xs = rows.map(r => r.setting);
  const area = a.area_m2 * a.count;
  const q = 0.5 * rho * aws ** 2;
  const awa = foldAngle(awaSigned);
  const ang = rad(awa);
  const sign = sideSign(awaSigned);
  const withHeel = 'displacement_t' in a;
  let heelFailed = false;
  const out = rows.map(row => {
    let cl = row.cl;
    let cd = row.cd;
    let power = 0;
    if (rotor) {
      cl = interpAt(xs, rows.map(r => r.cl), row.setting);
      cd = interpAt(xs, rows.map(r => r.cd), row.setting);
      const cp = hasCp ? interpAt(xs, rows.map(r => r.cp), row.setting) : 0;
      power = cp * q * aws * area;
    } else {
      // AngleCoefficients((0, 180), (cl, cl), (cd, cd)): cl + f x 0.
      const f = awa / 180;
      cl = row.cl + f * (row.cl - row.cl);
      cd = row.cd + f * (row.cd - row.cd);
    }
    const lift = q * area * cl;
    const drag = q * area * cd;
    const thrust = lift * Math.sin(ang) - drag * Math.cos(ang);
    const side = sign * (lift * Math.cos(ang) + drag * Math.sin(ang));
    const entry = { setting: row.setting, cl, cd, thrust_n: thrust, side_force_n: side, heel_moment_nm: side * a.heel_lever_m };
    if (hasCp) entry.drive_power_w = power;
    if (withHeel) {
      const s = entry.heel_moment_nm / (a.displacement_t * 1000 * G * a.gm_m);
      if (Math.abs(s) >= 1) {
        entry.heel_deg = null;
        heelFailed = true;
      } else {
        entry.heel_deg = deg(Math.asin(s));
      }
    }
    return entry;
  });
  const numbers = out.flatMap(r => Object.values(r)).filter(v => typeof v === 'number');
  if (!numbers.every(Number.isFinite) || !Number.isFinite(aws)) {
    throw new RefusedInput('The sail forces fall outside the numeric range of this tool');
  }
  let best = 0;
  let worst = 0;
  out.forEach((r, i) => {
    if (r.thrust_n > out[best].thrust_n) best = i;
    if (Math.abs(r.heel_moment_nm) > Math.abs(out[worst].heel_moment_nm)) worst = i;
  });
  const warnings = [];
  if (out[best].thrust_n <= 0) warnings.push('No setting in the table gives forward thrust in this wind.');
  if (withHeel) warnings.push(HEEL_CAUTION);
  if (heelFailed) {
    warnings.push('At one or more settings the heeling moment exceeds the linear righting-moment range (Delta g GM): '
      + 'heel_deg is not given there.');
  }
  return {
    result: {
      rig_type: a.rig_type,
      setting_name: RIG_SETTINGS[a.rig_type],
      total_area_m2: area,
      aws_mps: aws,
      awa_deg: awa,
      rows: out,
      best_thrust: { ...out[best] },
      worst_heel: { ...out[worst] },
      same_setting: best === worst,
      table_source: `${a.table_source}, ${a.table_locator} [to verify]`,
    },
    method: 'Each table row through the sail-force balance of digitalmodel wind_propulsion.aero.sail_forces: q = 0.5 ρ AWS², '
      + 'L = q A CL, D = q A CD with A = area_m2 × count; thrust X = L sin(AWA) − D cos(AWA); side force Y = s (L cos(AWA) + '
      + 'D sin(AWA)), s = −1 for a wind from port; heeling moment M = Y × heel_lever_m; rotor drive power P = CP q AWS A. '
      + 'True wind: apparent wind from ship speed and true wind by vector sum (Circ.896 2.4.3.1.4); true_10m is first raised '
      + 'to z_ref_m by V (min(z, 300 m)/10)^(1/9) (Circ.896 2.4.3.1.3). Heel: asin(M / (Δ g GM)), g = 9.80665 m/s². '
      + 'best_thrust is the row of largest X, worst_heel the row of largest |M|, the first row on a tie.',
    references: [
      'IMO MEPC.1/Circ.896 (14 Dec 2021), Annex part 2: air density 2.4.3.1.6.2, wind power law 2.4.3.1.3, apparent wind '
        + '2.4.3.1.4, stability 2.4.4.4, as cited by digitalmodel wind_propulsion.aero; the clauses are marked to verify there',
      `Lift and drag table: ${a.table_source}, ${a.table_locator} (the user's source; not checked by this tool)`,
    ],
    assumptions: [
      'Screening only: not a sail design, a performance prediction for a route or a stability approval.',
      'The CL/CD (and CP) table is the user\'s, with its source; the tool holds no coefficients of its own.',
      'One apparent wind for the whole rig, at one reference height.',
    ],
    validity_range: LIMITS.slice(),
    warnings,
  };
}

const EXAMPLE = {
  rig_type: 'rotor_sail', area_m2: 250, count: 2, heel_lever_m: 15,
  table: [
    { setting: 1, cl: 2, cd: 0.5 },
    { setting: 2, cl: 8, cd: 2 },
    { setting: 3, cl: 7, cd: 6 },
  ],
  table_source: 'hand-calculation table (made up)', table_locator: 'tool example',
  ship_speed_mps: 0, wind_reference: 'apparent', wind_speed_mps: 10, wind_angle_deg: 90,
};

module.exports = {
  name: 'wind_assist_thrust_and_heel',
  title: 'Thrust and heel of a rotor or wing sail over the user\'s CL/CD table',
  description: 'Thrust, side force and heeling moment (N, N m) of a rotor or wing sail at each row of your CL/CD table; '
    + 'the most thrust, the worst heel and the small-angle heel. No stability approval.',
  listDescription: 'Rotor or wing sail: thrust and heel per table row.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.wind_propulsion.thrust_heel.thrust_and_heel_screen'],
  source: 'mcp-server/tools/wind-assist-thrust-and-heel.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The tool example worked by hand: q A = 0.5 x 1.225 x 10² x 500 = 30,625 N; in a beam wind X = L and Y = D, '
        + 'so spin ratio 2 gives the most thrust, 8 x 30,625 = 245,000 N, and spin ratio 3 the worst heel, 6 x 30,625 x 15 = '
        + '2,756,250 N m. Parity with digitalmodel wind_propulsion.thrust_heel. No published CL/CD worked case is pinned.',
    },
    known_limits: LIMITS.concat([
      'The Circ.896 clause numbers are marked to verify in digitalmodel.',
    ]),
  },
  catalog: {
    label: { text: 'wind-assist thrust and heel', intro: 'compare the thrust and heel of a rotor or wing sail across its settings' },
    page: {
      summary: 'Thrust, side force and heeling moment of a rotor sail or wing sail at every row of the user\'s lift and drag '
        + 'table, in an apparent wind or a true wind formed into one, with the setting that gives the most thrust, the setting '
        + 'with the worst heeling moment and, with displacement and GM, the small-angle heel. Screening only: not a stability '
        + 'approval.',
      basis: 'Sail-force balance and the wind terms of IMO MEPC.1/Circ.896 as implemented by digitalmodel; clauses to verify',
      example: 'Two rotor sails of 250 m² projected area each stand in a 10 m/s apparent wind at 90 deg from the bow, with the ship speed entered as 0 m/s and the side force '
        + '15 m above the heel reference. A made-up table gives CL 2, 8 and 7 and CD 0.5, 2 and 6 at spin ratios 1, 2 and 3. '
        + 'Which spin ratio gives the most thrust, and which the worst heeling moment?',
    },
  },
};
