'use strict';

// Drag areas and coefficients, added mass, added inertia and mass inertia of a box-idealised subsea structure
// (mudmat, small frame, spool support) for a lowering or splash-zone analysis.
// Port of digitalmodel.infrastructure.base_solvers.hydrodynamics.box_hydro_coefficients.box_hydro_coefficients
// (#7737), which runs box_drag, box_added_mass and box_mass_inertia. The order of operations follows them.
const { RefusedInput } = require('./common');
const { atLeast, atMost, below, exceeds } = require('../limits');

// box_hydro_coefficients.RHO_TE_PER_M3: sea-water density fixed in the workbook [te/m3].
const RHO = 1.025;
// T1 axial flow on a flat-faced prism (L/D -> CDS), T2 flat plate normal to the flow (B/H -> CDS),
// T3 rectangular plate added mass (b/a -> CA): the workbook values held by digitalmodel. Locators from
// box_hydro_coefficients.TABLE_SOURCES (digitalmodel #7782, checked against the free DNV-RP-H103 April 2011 edition):
// T1 Table B-2 square rod parallel to flow (the L/D = 1000 point is the workbook's own extension), T2 Table B-2
// rectangular plate normal to flow direction, T3 Table A-2 rectangular plates, vertical motion.
const T1 = [[1, 1.15], [1.5, 0.97], [2, 0.87], [2.5, 0.9], [3, 0.93], [4, 0.95], [5, 0.95], [1000, 1]];
const T2 = [[1, 1.16], [5, 1.2], [10, 1.5], [1000, 1.9]];
const T3 = [[1, 0.579], [1.25, 0.642], [1.5, 0.69], [1.59, 0.704], [2, 0.757], [2.5, 0.801], [3, 0.83], [3.17, 0.84],
  [4, 0.872], [5, 0.897], [6.25, 0.917], [8, 0.934], [10, 0.947], [1000, 1]];
// Legacy workbook polynomial fits, highest power first; published source not established.
const P_UP = [-0.8958, 5.1304, -11.616, 12.599, -5.3891, -0.8306, 1.0056];
const P_LO = [-0.2602, 1.3492, -2.5645, 2.6105, -1.4314, 0.086, 0.2094];
const AXES = ['x', 'y', 'z'];
const DIGITALMODEL_REVISION = '470707d9';
const H103 = 'DNV-RP-H103 (April 2011)';

const positive = (max, description) => ({ type: 'number', exclusiveMinimum: 0, maximum: max, description });
const offset = { type: 'number', minimum: -100, maximum: 100, description: '[m]' };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['weight_air_te', 'weight_water_te', 'length_m', 'width_m', 'height_m', 'perforation_pct', 'xg_m', 'yg_m', 'zg_m'],
  properties: {
    weight_air_te: positive(100000, 'Mass in air [te]'),
    weight_water_te: positive(100000, 'Submerged, as mass [te]'),
    length_m: positive(200, 'x [m]'),
    width_m: positive(200, 'y [m]'),
    height_m: positive(200, 'z [m]'),
    perforation_pct: { type: 'number', minimum: 0, maximum: 50, description: 'Of the z face [%]' },
    xg_m: offset,
    yg_m: offset,
    zg_m: { ...offset, description: 'From mid-height [m]' },
    rotation_branch_ratio: positive(100, 'Default 1.6 [-]'),
  },
};

function crossCheck(a) {
  if (a.weight_water_te >= a.weight_air_te) return 'weight_water_te: must be below weight_air_te';
  if (exceeds(a.weight_air_te - a.weight_water_te, RHO * a.length_m * a.width_m * a.height_m)) {
    return 'weight_air_te, weight_water_te: displaced mass exceeds the seawater mass of the full box volume';
  }
  for (const [field, dimension] of [['xg_m', 'length_m'], ['yg_m', 'width_m'], ['zg_m', 'height_m']]) {
    if (exceeds(Math.abs(a[field]), a[dimension] / 2)) return `${field}: magnitude must be at most half of ${dimension}`;
  }
  return null;
}

// box_hydro_coefficients._lookup: linear interpolation; a ratio outside the table is refused, never clipped.
// A ratio within 1e-9 (relative) of a table end is that end, as digitalmodel's _snap with math.isclose(rel_tol=1e-9):
// 1.2 / sqrt(3.6 x 0.4) gives 0.9999999999999998 and 1.04 / 0.00104 gives 1000.0000000000001.
// Input domain: ratio is a quotient of schema-validated finite positive numbers; a NaN ratio is refused below.
function lookup(table, name, value, fields) {
  const ends = [table[0][0], table[table.length - 1][0]];
  const ratio = ends.find(end => atLeast(value, end) && atMost(value, end)) ?? value;
  if (!(table[0][0] <= ratio && ratio <= table[table.length - 1][0])) {
    throw new RefusedInput(`${fields}: table ${name}: ratio ${ratio.toFixed(4)} is outside ${table[0][0]} to ${table[table.length - 1][0]}; `
      + 'the workbook returns #N/A here and no value is extrapolated. Change the box dimensions');
  }
  for (let i = 0; i + 1 < table.length; i += 1) {
    const [x0, y0] = table[i];
    const [x1, y1] = table[i + 1];
    if (ratio <= x1) return y0 + ((y1 - y0) * (ratio - x0)) / (x1 - x0);
  }
  throw new RefusedInput('unreachable');
}

const poly = (coeffs, x) => coeffs.reduce((acc, c) => acc * x + c, 0);
const others = axis => AXES.filter(a => a !== axis);

function compute(a) {
  const d = { x: a.length_m, y: a.width_m, z: a.height_m };
  const p = [5, 34, 50].find(edge => atLeast(a.perforation_pct, edge) && atMost(a.perforation_pct, edge)) ?? a.perforation_pct;
  const threshold = a.rotation_branch_ratio ?? 1.6;
  const mDisp = a.weight_air_te - a.weight_water_te;
  const r = {};

  // box_drag.
  for (const [axis, cross] of [['x', 'y'], ['y', 'x']]) {
    const diameter = Math.sqrt(d[cross] * d.z);
    r[`ad_${axis}_m2`] = d[cross] * d.z;
    r[`cds_${axis}`] = lookup(T1, 'T1', d[axis] / diameter, 'length_m, width_m, height_m');
  }
  r.ad_z_m2 = d.x * d.y * (1 - p / 100);
  r.cds_z = lookup(T2, 'T2', Math.max(d.x, d.y) / Math.min(d.x, d.y), 'length_m, width_m');
  for (const axis of AXES) r[`cd_splash_${axis}`] = Math.max(3 * r[`cds_${axis}`], 2.5);

  // box_added_mass.
  for (const axis of AXES) {
    const [j, k] = others(axis);
    const lo = Math.min(d[j], d[k]);
    const hi = Math.max(d[j], d[k]);
    const ca = lookup(T3, 'T3', hi / lo, 'length_m, width_m, height_m');
    const a0 = ((RHO * ca * Math.PI) / 4) * lo * lo * hi;
    const lam = Math.sqrt(lo * hi) / (d[axis] + Math.sqrt(lo * hi));
    let added = (1 + Math.sqrt((1 - lam * lam) / (2 * (1 + lam * lam)))) * a0;
    if (axis === 'z') {
      if (p > 5 && p < 34) added *= 0.7 + 0.3 * Math.cos((Math.PI * (p - 5)) / 34);
      else if (p >= 34) added *= Math.exp((10 - p) / 28);
    }
    const aHalf = d[axis] / 2;
    const bEq = Math.sqrt((d[j] * d[k]) / Math.PI);
    const ratio = bEq / aHalf;
    // Only the workbook threshold has a rounding tolerance in digitalmodel.
    const upper = threshold === 1.6 ? below(ratio, threshold) : ratio < threshold;
    const carot = upper
      ? poly(P_UP, ratio)
      : (poly(P_LO, 1 / ratio) * 2 * bEq ** 3) / (aHalf * (aHalf ** 2 + bEq ** 2));
    if (carot < 0) throw new RefusedInput(`rotation_branch_ratio: negative CArot on the ${axis} axis at ratio ${ratio}`);
    r[`ca_plate_${axis}`] = ca;
    r[`lambda_${axis}`] = lam;
    r[`added_mass_${axis}_te`] = added;
    r[`ca_${axis}`] = added / mDisp;
    r[`added_inertia_${axis}_te_m2`] = (mDisp * (d[j] ** 2 + d[k] ** 2)) / 12;
    r[`carot_${axis}`] = carot;
  }

  // box_mass_inertia.
  const cog = { x: a.xg_m, y: a.yg_m, z: a.zg_m + d.z / 2 };
  for (const axis of AXES) {
    const [j, k] = others(axis);
    const centre = (a.weight_air_te * (d[j] ** 2 + d[k] ** 2)) / 12;
    r[`i_centre_${axis}_te_m2`] = centre;
    r[`i_bottom_${axis}_te_m2`] = centre + a.weight_air_te * (cog[j] ** 2 + cog[k] ** 2);
  }
  if (!Object.values(r).every(Number.isFinite)) throw new RefusedInput('The coefficients fall outside the numeric range of this method');

  const warnings = [];
  if (threshold !== 1.6) {
    warnings.push(`The rotational branch threshold is ${threshold}, not the workbook formula value 1.6.`);
  }
  return {
    result: { ...r, rotation_branch_ratio: threshold },
    method: 'Drag: x and y faces CDS = T1(L/D) with D = sqrt of the face area, z face CDS = T2(B/H) on the area L W (1 - p/100); '
      + 'Cd_deep = CDS and Cd_splash = max(3 CDS, 2.5). Added mass in direction i: A = [1 + sqrt((1 - λ²)/(2 (1 + λ²)))] ρ CA (π/4) a² b '
      + 'with CA = T3(b/a) and λ = sqrt(a b)/(c + sqrt(a b)), and the perforation reduction in z; Ca = A / (W_air - W_wat). Added '
      + 'inertia dI = (W_air - W_wat)(a² + b²)/12 with the CArot polynomial fit. Mass inertia: i_centre is the uniform-box value '
      + 'W_air (d_j² + d_k²)/12, assumed to be the inertia about axes through the CoG; i_bottom is the workbook estimate about axes through '
      + 'the bottom-face centre, i_centre plus W_air times the squared distance from the CoG to each axis (parallel-axis theorem). '
      + 'Tables are interpolated linearly; a ratio outside a table is refused.',
    references: [
      `${H103} Table B-2, square rod parallel to flow (T1; L/D = 1000 point is a workbook extension)`,
      `${H103} Table B-2, rectangular plate normal to flow direction (T2)`,
      `${H103} Table A-2, rectangular plates, vertical motion (T3, VR = π/4 a² b)`,
      `${H103} 4.6.2.4 (CD >= 2.5) and 4.6.2.2 (CD two to three times CDS)`,
      `${H103} 4.6.3.3: three-dimensional correction λ`,
      `${H103} 4.6.4.1: perforation reduction of the heave added mass`,
      'DNV-RP-H103 was replaced by DNV-RP-N103 (2017); check the edition on the project basis',
      'Rotational added-inertia polynomials: legacy workbook fit, not in Table A-2; published source not established',
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: DIGITALMODEL_REVISION,
      section: 'infrastructure.base_solvers.hydrodynamics.box_hydro_coefficients.box_hydro_coefficients',
      note: 'Port of a legacy workbook method; DNV-RP-H103 (April 2011) locators as in digitalmodel #7782; the CArot source is not established.',
    }],
    assumptions: [
      `Sea-water density ${RHO} te/m3 (workbook value). Cd_deep equals CDS for each face.`,
      'CoG offsets are from the box centre. The CoG relative to the bottom-face centre is (xg, yg, zg + H/2).',
      'i_centre_* is an assumed centroidal inertia: the uniform-box formula taken about axes through the CoG. It is the inertia about '
        + 'the geometric box centre only when the CoG is at that centre. i_bottom_* is the workbook estimate, shifted from these '
        + 'CoG axes to axes through the bottom-face centre.',
      `Rotational branch threshold r < ${threshold}: the workbook formula tests 1.6 although its label reads 1/6; not corrected.`,
      'The λ correction of DNV-RP-H103 4.6.3.3 is stated for heave; the workbook also applies it in x and y.',
    ],
    validity_range: [
      'One closed or perforated box; the box is idealised, appurtenances and openings other than the z-face perforation are not modelled.',
      'The CoG must be inside or on the box. Displaced mass cannot exceed ρ L W H. Negative CArot is refused.',
      'Ratios must lie inside tables T1 (1 to 1000), T2 (1 to 1000) and T3 (1 to 1000); perforation 0 to 50 percent.',
      'Coefficients for a lowering or splash-zone analysis; slamming, water entry and wave kinematics are not included.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'weight_air_te / (length_m width_m height_m)', unit: 'te/m3', low: 0.02, high: 8,
    value: a => a.weight_air_te / (a.length_m * a.width_m * a.height_m),
    basis: 'a steel frame or mudmat box weighs well below its solid steel volume (7.85 te/m3)',
    hint: 'weight_air_te is in tonnes: a mass in kg must be divided by 1000 and a weight in kN by 9.81.',
  },
];

// Golden case 1 of digitalmodel #7737: synthetic inputs, not a published structure.
const EXAMPLE = {
  weight_air_te: 6,
  weight_water_te: 5.2,
  length_m: 6,
  width_m: 4,
  height_m: 0.5,
  perforation_pct: 0,
  xg_m: 0,
  yg_m: 0,
  zg_m: 0.25,
};

module.exports = {
  name: 'box_hydro_coefficients',
  listTitle: 'Box hydrodynamics',
  title: 'Box subsea structure hydrodynamic coefficients',
  description: 'Drag areas, Cd, added mass (te) and inertias (te·m²) of a box subsea structure, DNV-RP-H103 method.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  portedFrom: ['digitalmodel.infrastructure.base_solvers.hydrodynamics.box_hydro_coefficients.box_hydro_coefficients'],
  source: 'mcp-server/tools/box-hydro-coefficients.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'The digitalmodel #7737 golden cases: the legacy workbook\'s own formulas evaluated by a second engine (Python formulas 1.3.4) '
        + 'on four synthetic boxes, 6 decimals, tolerance 1e-6 (digitalmodel test_box_hydro_coefficients.py); the tool '
        + 'equals digitalmodel in parity. Tables T1, T2 and T3 match the DNV-RP-H103 (April 2011) Table B-2 and Table A-2 points except the '
        + 'workbook\'s own T1 point at L/D = 1000 (digitalmodel #7782). Hand checks worked again in this batch for the tool example (6 x 4 x 0.5 m): '
        + 'x face 4 x 0.5 = 2.0 m2, L/D = 6 / sqrt(2) = 4.2426, CDS 0.95, splash max(3 x 0.95, 2.5) = 2.85; y face 6 x 0.5 = 3.0 m2, '
        + 'W/D = 4 / sqrt(3) = 2.3094, CDS 0.87 + 0.03 x 0.3094 / 0.5 = 0.888564; z face B/H = 6 / 4 = 1.5, CDS 1.16 + 0.04 x 0.5 / 4 = 1.165. '
        + 'Agreement with the workbook checks the port, not the method against model tests.',
    },
    known_limits: [
      'Rotational added-inertia factor CArot is a legacy workbook polynomial fit whose published source is not established; its error is not known in either direction.',
      'The three-dimensional λ correction of DNV-RP-H103 4.6.3.3 is stated for heave; the workbook also applies it in x and y, so horizontal added mass carries an untested correction.',
      'i_centre is the uniform solid-box inertia taken about the CoG: a hollow box or frame with the same outer size and its mass in the outer plates and members has a larger inertia, so the result is low for it.',
      'Coefficients only, from the 2011 edition (since replaced by DNV-RP-N103, 2017): slamming, water entry, wave kinematics, appurtenances and openings other than the z-face perforation are not included.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'box structure hydrodynamic coefficients', intro: 'get drag and added mass of a box-shaped subsea structure' },
    page: {
      summary: 'Drag areas, drag coefficients for deep water and the splash zone, translational added mass, rotational added '
        + 'inertia, assumed centroidal mass inertia (axes through the CoG) and the workbook mass-inertia estimate about the bottom-face '
        + 'centre of a mudmat, frame or spool support for a lowering or splash-zone analysis.',
      basis: 'DNV-RP-H103 (2011) plate added mass with the λ correction, as ported from a legacy workbook by digitalmodel',
      example: 'A 6 m by 4 m by 0.5 m mudmat box weighs 6 te in air and 5.2 te submerged, with the CoG 0.25 m above mid-height. '
        + 'What are its drag areas, added masses and mass inertias about the CoG and the bottom-face centre?',
    },
  },
};
