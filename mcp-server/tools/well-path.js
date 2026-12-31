'use strict';

// Well path from a directional survey by the minimum-curvature method: true vertical depth, north, east, vertical
// section and dogleg severity at each station. Port of digitalmodel.well.wellpath.workflow.minimum_curvature_survey
// (aceengineer-website #767; engine in digitalmodel #9332, 180 deg refusal in #9336), with the same order of
// arithmetic and refusals. Method (USGS WRI 83-4275, equations 1 to 5), for each interval of length dMD:
//   cos D = sin I1 sin I2 cos(A2 - A1) + cos I1 cos I2          dogleg D; beyond 120 deg D = 2 atan2(|t2 - t1|, |t2 + t1|)
//   RF = (2 / D) tan(D / 2), 1 for D <= 1e-12 rad              ratio factor
//   dTVD = dMD / 2 (cos I1 + cos I2) RF
//   dN = dMD / 2 (sin I1 cos A1 + sin I2 cos A2) RF,  dE = dMD / 2 (sin I1 sin A1 + sin I2 sin A2) RF
//   DLS = D [deg] x course length / dMD;  VS = N cos(A_vs) + E sin(A_vs)
const MAX_STATIONS = 200;
// The engine's tolerance on the angle between one tangent and the reverse of the next (rad).
const DOGLEG_180_TOLERANCE_RAD = 1.0e-9;

const METHOD_REFERENCE = 'Kierstein (1984), USGS Water-Resources Investigations Report 83-4275, equations 1 to 5 '
  + '(minimum curvature) and Example 2, Multiple-survey stations, p. 21 (US Government work, public domain)';

const LIMITS = [
  'Minimum curvature: a circular arc between successive stations; no position uncertainty (error model) is computed.',
  'No anti-collision or separation check is made.',
  'Azimuths are used as given: grid convergence and magnetic declination corrections are the user\'s.',
  'A dogleg of 180 deg between two stations is refused (the ratio factor is unbounded): add intermediate stations.',
];

const stationSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['measured_depth_m', 'inclination_deg', 'azimuth_deg'],
  properties: {
    measured_depth_m: { type: 'number', minimum: 0, maximum: 15000, description: '[m]' },
    inclination_deg: { type: 'number', minimum: 0, maximum: 180, description: '[deg]' },
    azimuth_deg: { type: 'number', minimum: -360, maximum: 720, description: '[deg]' },
  },
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['survey'],
  properties: {
    survey: { type: 'array', minItems: 2, maxItems: MAX_STATIONS, items: stationSchema },
    tie_in_tvd_m: { type: 'number', minimum: -15000, maximum: 15000, default: 0, description: 'TVD of the first station [m]' },
    tie_in_north_m: { type: 'number', minimum: -15000, maximum: 15000, default: 0, description: '[m]' },
    tie_in_east_m: { type: 'number', minimum: -15000, maximum: 15000, default: 0, description: '[m]' },
    vertical_section_azimuth_deg: { type: 'number', minimum: -360, maximum: 720, default: 0, description: '[deg]' },
    dls_course_length_m: { type: 'number', exclusiveMinimum: 0, maximum: 1000, default: 30, description: 'length for dogleg severity [m]' },
  },
};

function tangent(incDeg, aziDeg) {
  const inc = incDeg * Math.PI / 180;
  const azi = aziDeg * Math.PI / 180;
  return [Math.sin(inc) * Math.cos(azi), Math.sin(inc) * Math.sin(azi), Math.cos(inc)];
}

function dist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function crossCheck(a) {
  const s = a.survey;
  for (let i = 1; i < s.length; i += 1) {
    if (!(s[i].measured_depth_m > s[i - 1].measured_depth_m)) {
      return `survey: measured depths must increase (station ${i})`;
    }
    // pi - D = 2 asin(|t1 + t2| / 2), exact near 180 deg where acos of the rounded cosine is not (as the engine).
    const t1 = tangent(s[i - 1].inclination_deg, s[i - 1].azimuth_deg);
    const t2 = tangent(s[i].inclination_deg, s[i].azimuth_deg);
    const gap = 2.0 * Math.asin(Math.min(1.0, 0.5 * dist(t1, t2.map(c => -c))));
    if (gap <= DOGLEG_180_TOLERANCE_RAD) {
      return `survey: dogleg of 180 degrees between stations ${i - 1} and ${i}: the minimum-curvature ratio factor `
        + 'is unbounded; add intermediate survey stations';
    }
  }
  return null;
}

function doglegAngle(inc1, inc2, azi1, azi2) {
  const cosine = Math.sin(inc1) * Math.sin(inc2) * Math.cos(azi2 - azi1) + Math.cos(inc1) * Math.cos(inc2);
  if (cosine > -0.5) return Math.acos(Math.max(-1.0, Math.min(1.0, cosine)));
  const t1 = [Math.sin(inc1) * Math.cos(azi1), Math.sin(inc1) * Math.sin(azi1), Math.cos(inc1)];
  const t2 = [Math.sin(inc2) * Math.cos(azi2), Math.sin(inc2) * Math.sin(azi2), Math.cos(inc2)];
  return 2.0 * Math.atan2(dist(t1, t2), dist(t1, t2.map(c => -c)));
}

function ratioFactor(dogleg) {
  if (Math.abs(dogleg) <= 1.0e-12) return 1.0;
  return (2.0 / dogleg) * Math.tan(dogleg / 2.0);
}

function compute(a) {
  const rad = Math.PI / 180;
  const course = a.dls_course_length_m === undefined ? 30.0 : a.dls_course_length_m;
  const vsAzimuth = a.vertical_section_azimuth_deg === undefined ? 0.0 : a.vertical_section_azimuth_deg;
  const tie = {
    tvd: a.tie_in_tvd_m === undefined ? 0.0 : a.tie_in_tvd_m,
    north: a.tie_in_north_m === undefined ? 0.0 : a.tie_in_north_m,
    east: a.tie_in_east_m === undefined ? 0.0 : a.tie_in_east_m,
  };
  const s = a.survey;
  let { tvd, north, east } = tie;
  const rows = [{ md: s[0].measured_depth_m, inc: s[0].inclination_deg, azi: s[0].azimuth_deg, tvd, north, east, dls: 0.0 }];
  for (let i = 1; i < s.length; i += 1) {
    const prev = s[i - 1];
    const cur = s[i];
    const dMd = cur.measured_depth_m - prev.measured_depth_m;
    const inc1 = prev.inclination_deg * rad;
    const inc2 = cur.inclination_deg * rad;
    const azi1 = prev.azimuth_deg * rad;
    const azi2 = cur.azimuth_deg * rad;
    const dogleg = doglegAngle(inc1, inc2, azi1, azi2);
    const rf = ratioFactor(dogleg);
    tvd += dMd * 0.5 * (Math.cos(inc1) + Math.cos(inc2)) * rf;
    north += dMd * 0.5 * (Math.sin(inc1) * Math.cos(azi1) + Math.sin(inc2) * Math.cos(azi2)) * rf;
    east += dMd * 0.5 * (Math.sin(inc1) * Math.sin(azi1) + Math.sin(inc2) * Math.sin(azi2)) * rf;
    rows.push({ md: cur.measured_depth_m, inc: cur.inclination_deg, azi: cur.azimuth_deg, tvd, north, east,
      dls: (dogleg * 180 / Math.PI) * course / dMd });
  }
  const cosVs = Math.cos(vsAzimuth * rad);
  const sinVs = Math.sin(vsAzimuth * rad);
  let maxRow = rows[0];
  for (const row of rows) if (row.dls > maxRow.dls) maxRow = row;
  const last = rows[rows.length - 1];
  return {
    result: {
      stations: rows.map(row => ({
        measured_depth_m: row.md,
        inclination_deg: row.inc,
        azimuth_deg: row.azi,
        tvd_m: row.tvd,
        north_m: row.north,
        east_m: row.east,
        vertical_section_m: row.north * cosVs + row.east * sinVs,
        dls_deg_per_course: row.dls,
      })),
      max_dls_deg_per_course: maxRow.dls,
      max_dls_measured_depth_m: maxRow.md,
      total_tvd_m: last.tvd,
      horizontal_displacement_m: Math.hypot(last.north - tie.north, last.east - tie.east),
      dls_course_length_m: course,
      vertical_section_azimuth_deg: vsAzimuth,
    },
    method: 'Minimum curvature: a circular arc between successive stations, each interval scaled by the ratio factor '
      + 'RF = (2/D) tan(D/2) of its dogleg D (USGS WRI 83-4275, equations 1 to 5). Dogleg severity is D per '
      + 'dls_course_length_m; vertical section is the horizontal position projected on vertical_section_azimuth_deg.',
    references: [
      METHOD_REFERENCE,
      'digitalmodel well.wellpath.workflow.minimum_curvature_survey (digitalmodel #9332 and #9336)',
    ],
    assumptions: [
      'The first station is the tie-in point at tie_in_tvd_m, tie_in_north_m and tie_in_east_m (zero unless given).',
      'All lengths must be in metres. Convert measured depths, tie-in coordinates and the dogleg course length before calling the tool.',
      'Horizontal displacement is measured from the tie-in point to the last station.',
    ],
    validity_range: [...LIMITS],
    warnings: [],
  };
}

// A made-up build-and-hold well: vertical to 500 m, build at 3 deg/30 m to 30 deg at 800 m, a turn from azimuth
// 90 deg to 120 deg while holding 30 deg, then hold to 2,000 m.
const EXAMPLE = {
  survey: [
    { measured_depth_m: 0, inclination_deg: 0, azimuth_deg: 0 },
    { measured_depth_m: 500, inclination_deg: 0, azimuth_deg: 90 },
    { measured_depth_m: 800, inclination_deg: 30, azimuth_deg: 90 },
    { measured_depth_m: 1100, inclination_deg: 30, azimuth_deg: 120 },
    { measured_depth_m: 2000, inclination_deg: 30, azimuth_deg: 120 },
  ],
  vertical_section_azimuth_deg: 100,
};

module.exports = {
  name: 'well_path',
  title: 'Well path from a directional survey (minimum curvature)',
  description: 'TVD, north, east, vertical section and dogleg severity at each survey station. Minimum curvature.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.well.wellpath.workflow.minimum_curvature_survey'],
  source: 'mcp-server/tools/well-path.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'published example',
      comparator: 'USGS WRI 83-4275 (Kierstein 1984), Example 2, Multiple-survey stations, p. 21. '
        + 'The 400 ft row transposes departure and latitude. The test uses 97.35 ft east and 35.38 ft north. '
        + 'With that correction, TVD and both horizontal coordinates match within 0.01 ft at all five stations '
        + 'after conversion to metres. '
        + 'The same test checks two closed forms by hand: a constant build to 60 deg over '
        + '600 m (R sin I, R (1 - cos I), 3 deg/30 m) and a horizontal turn of radius 300 m. Parity with digitalmodel '
        + 'well.wellpath.workflow.minimum_curvature_survey (d6604e51): 6 cases.',
    },
    known_limits: [
      'Minimum curvature assumes a circular arc between stations; between widely spaced stations the true path can differ, and no position uncertainty (error model) is given.',
      'No anti-collision or separation check is made.',
      'Azimuths are used as given: grid convergence and magnetic declination corrections are the user\'s.',
      'A 180 deg dogleg between two stations is refused; intermediate stations are needed.',
      'The published check is a short, near-tangent section (14.5 to 15.6 deg); high doglegs are checked only against closed forms.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'well path', intro: 'turn a directional survey into TVD, north, east and dogleg severity' },
    page: {
      summary: 'True vertical depth, north, east, vertical section and dogleg severity at each station of a '
        + 'directional survey by the minimum-curvature method, with the largest dogleg severity and its depth, the '
        + 'total vertical depth and the horizontal displacement. No position uncertainty and no collision check.',
      basis: 'Minimum curvature as in USGS WRI 83-4275 (Kierstein 1984), as implemented by digitalmodel',
      example: 'A well is vertical to 500 m, builds at a constant rate to 30 deg inclination at azimuth 90 deg by '
        + '800 m, turns to azimuth 120 deg by 1,100 m holding 30 deg and holds to 2,000 m. Give TVD, north, east, '
        + 'the vertical section on azimuth 100 deg and the dogleg severity per 30 m at each station.',
    },
  },
};
