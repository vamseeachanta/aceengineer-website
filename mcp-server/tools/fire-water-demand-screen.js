'use strict';

// Fire-protection water demand of one sprinklered data-center hall or plant room: sprinkler and hose flow,
// duration, tank volume and, with a remote sprinkler and a feed path, the base-of-riser pressure.
// Port of digitalmodel.thermal.fire_water_demand_screen.fire_water_demand_screen (part of digitalmodel#8046),
// with the same table values, refusals and order of arithmetic. Values and table locators only, no standard text.

const { RefusedInput } = require('./common');

const DIGITALMODEL_REVISION = 'e6e419716399d451c61bf4dde5d7f990143e6f35';

const GAL_TO_M3 = 3.785411784e-3;
const PSI_PER_FT_WATER = 0.433;

// fire_water_demand_screen source labels, word for word.
const TN432 = 'NFSA TechNotes #432 (28 Jan 2020), reproducing NFPA 13-2019 Table 19.3.3.1.2';
const STUDY = "NICET water-based study guide, open-exam-prep.com, 'Density-area curves' "
  + '(NFPA 13 Ch. 19 design points and curve ranges)';
const HARVARD = 'Harvard Medical School design standard, Fire Protection (12 May 2019), Table';
const PORTLAND = 'City of Portland Fire, design guideline for car stacking/lift systems (EH1 0.30/2500)';
const MEYER_DUR = "MeyerFire, 'Why is there a range for fire sprinkler supply' (NFPA 13-2016 11.2.3.1.3)";
const MEYER_TANK = "MeyerFire, 'Tank sizing: where to add hose allowance' (NFPA 13-2016 A.11.1.5.2, 2022 A.19.1.5.2)";
const UFC = 'UFC 3-600-01 (8 Aug 2016, Change 6, 6 May 2021)';

const HAZARDS = ['light', 'ordinary_1', 'ordinary_2', 'extra_1', 'extra_2'];
const SYSTEM_TYPES = ['wet', 'dry', 'preaction_single', 'preaction_double', 'deluge'];

// fire_water_demand_screen.NFPA13_CURVES: NFPA 13-2019 Figure 19.3.3.1.1 design point and curve far end,
// [density gpm/ft2, area ft2].
const NFPA13_CURVES = {
  light: { point: [0.10, 1500.0], far: [0.07, 3000.0], status: `confirmed: ${STUDY}; ${HARVARD}` },
  ordinary_1: { point: [0.15, 1500.0], far: [0.10, 4000.0], status: `confirmed: ${STUDY}; ${HARVARD}` },
  ordinary_2: { point: [0.20, 1500.0], far: [0.15, 4000.0], status: `confirmed: ${STUDY}; ${HARVARD}` },
  extra_1: { point: [0.30, 2500.0], far: [0.20, 5000.0], status: `confirmed: ${STUDY}; ${PORTLAND}` },
  extra_2: { point: [0.40, 2500.0], far: [0.30, 5000.0], status: `assumed (one free source): ${STUDY}` },
};

// fire_water_demand_screen.NFPA13_HOSE: NFPA 13-2019 Table 19.3.3.1.2, [hose gpm, [duration low, high] min].
const NFPA13_HOSE = {
  light: [100.0, [30.0, 30.0]],
  ordinary_1: [250.0, [60.0, 90.0]],
  ordinary_2: [250.0, [60.0, 90.0]],
  extra_1: [500.0, [90.0, 120.0]],
  extra_2: [500.0, [90.0, 120.0]],
};

// fire_water_demand_screen.UFC_TABLE_9_3: UFC 3-600-01 Table 9-3, [density, area] by class, wet/dry and
// ceiling band (<= 30 ft, > 30-45 ft, > 45-60 ft).
const UFC_BANDS_FT = [30.0, 45.0, 60.0];
const UFC_TABLE_9_3 = {
  light: { wet: [[0.1, 1500.0], [0.2, 2500.0], [0.2, 2500.0]], dry: [[0.1, 1500.0], [0.2, 3500.0], [0.2, 3500.0]] },
  ordinary: { wet: [[0.2, 2500.0], [0.2, 2500.0], [0.2, 2500.0]], dry: [[0.2, 3500.0], [0.2, 3500.0], [0.2, 3500.0]] },
  extra: { wet: [[0.3, 2500.0], [0.3, 3600.0], [0.5, 3000.0]], dry: [[0.3, 3500.0], [0.3, 4600.0], [0.5, 4000.0]] },
};
// fire_water_demand_screen.UFC_TABLE_9_4: UFC 3-600-01 Table 9-4, [hose gpm, duration min].
const UFC_TABLE_9_4 = { light: [250.0, 60.0], ordinary: [250.0, 60.0], extra: [500.0, 90.0] };

const NFPA13_DRY_AREA_FACTOR = 1.30;

// fire_water_demand_screen.REQUIREMENTS_SET_ELSEWHERE, word for word.
const REQUIREMENTS_SET_ELSEWHERE = [
  'Hazard class of a data hall or electronic equipment area: set by NFPA 75 (information technology equipment) '
    + 'or the insurer; not established here, the class is an input',
  `Telecommunications facilities: NFPA 76 in lieu of NFPA 75 (${UFC} para 4-15)`,
  'Pre-action (single or double interlock) and clean-agent systems: set by NFPA 75/76, the owner or the insurer '
    + '(for example FM Global data sheets); reference only',
  `Electronic equipment areas in DoD facilities: wet pipe sprinklers throughout and very early warning smoke detection (${UFC} para 4-15)`,
];

const PATH_FIELDS = ['path_length_ft', 'path_equivalent_length_ft', 'path_diameter_in', 'path_c_factor', 'path_elevation_ft'];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['hazard_class'],
  properties: {
    hazard_class: { enum: HAZARDS, description: 'Occupancy hazard; NFPA 75 or the insurer sets it for IT spaces' },
    criteria: { enum: ['nfpa13_2019', 'ufc_3_600_01'], default: 'nfpa13_2019' },
    system_type: { enum: SYSTEM_TYPES, default: 'wet' },
    design_area_ft2: { type: 'number', exclusiveMinimum: 0, maximum: 5000, description: 'NFPA 13 curve area [ft2]; default the design point' },
    ceiling_height_ft: { type: 'number', exclusiveMinimum: 0, maximum: 60, description: 'Ceiling height for UFC 3-600-01 [ft]' },
    supervised_monitored: { type: 'boolean', default: false, description: 'NFPA 13 lower duration where alarms are monitored' },
    hose_from_tank: { type: 'boolean', default: true, description: 'Tank also serves hose streams' },
    overage_factor: { type: 'number', minimum: 1, maximum: 2, default: 1, description: 'Hydraulic overage on density x area [-]' },
    sprinkler_flow_gpm: { type: 'number', exclusiveMinimum: 0, maximum: 20000, description: 'Flow from a full hydraulic calculation [gpm]' },
    sprinkler_k: { type: 'number', exclusiveMinimum: 0, maximum: 50, description: 'Remote sprinkler K [gpm/psi^0.5]' },
    sprinkler_coverage_ft2: { type: 'number', exclusiveMinimum: 0, maximum: 400, description: 'Remote sprinkler coverage [ft2]' },
    path_length_ft: { type: 'number', exclusiveMinimum: 0, maximum: 5000, description: 'Feed path to the base of riser [ft]' },
    path_equivalent_length_ft: { type: 'number', minimum: 0, maximum: 5000, description: 'Fittings [ft]' },
    path_diameter_in: { type: 'number', exclusiveMinimum: 0, maximum: 24, description: 'Pipe inside diameter [in]' },
    path_c_factor: { type: 'number', exclusiveMinimum: 0, maximum: 150, description: 'Hazen-Williams C [-]' },
    path_elevation_ft: { type: 'number', minimum: -500, maximum: 500, description: 'Remote sprinkler above the base of riser [ft]' },
  },
};

function crossCheck(a) {
  const criteria = a.criteria === undefined ? 'nfpa13_2019' : a.criteria;
  if (criteria === 'nfpa13_2019' && a.design_area_ft2 !== undefined) {
    const { point: [, a0], far: [, a1] } = NFPA13_CURVES[a.hazard_class];
    if (!(a0 <= a.design_area_ft2 && a.design_area_ft2 <= a1)) {
      return `design_area_ft2: ${a.design_area_ft2} is outside the ${a.hazard_class} curve ${a0}-${a1} ft2; not established`;
    }
  }
  if (criteria === 'ufc_3_600_01') {
    if (a.ceiling_height_ft === undefined) return 'ceiling_height_ft: required for ufc_3_600_01';
    if (a.design_area_ft2 !== undefined) return 'design_area_ft2: fixed by UFC Table 9-3; omit it';
  }
  if ((a.sprinkler_k === undefined) !== (a.sprinkler_coverage_ft2 === undefined)) {
    return 'sprinkler_k: give sprinkler_k and sprinkler_coverage_ft2 together';
  }
  const path = PATH_FIELDS.filter(f => a[f] !== undefined);
  if (path.length) {
    if (a.sprinkler_k === undefined) return `${path[0]}: the feed path needs sprinkler_k and sprinkler_coverage_ft2`;
    const missing = ['path_length_ft', 'path_diameter_in', 'path_c_factor'].find(f => a[f] === undefined);
    if (missing) return `${missing}: required with the feed path`;
  }
  return null;
}

// fire_water_demand_screen._nfpa13_point
function nfpa13Point(hazard, systemType, designArea, warnings) {
  const { point: [d0, a0], far: [d1, a1] } = NFPA13_CURVES[hazard];
  let { status } = NFPA13_CURVES[hazard];
  let density;
  let area;
  if (designArea === undefined) {
    [density, area] = [d0, a0];
  } else {
    area = designArea;
    if (!(a0 <= area && area <= a1)) {
      throw new RefusedInput(`design_area_ft2: ${area} is outside the ${hazard} curve ${a0}-${a1} ft2; not established`);
    }
    density = d0 + (d1 - d0) * (area - a0) / (a1 - a0);
    status = `assumed: linear between curve ends, far end from one free source (${STUDY})`;
  }
  if (systemType === 'dry' || systemType === 'preaction_double') {
    area *= NFPA13_DRY_AREA_FACTOR;
    warnings.push(`Design area increased 30 % for a dry or double-interlock system (NFPA 13-2019 Ch. 19); assumed, one free source (${STUDY})`);
  }
  return [density, area, status];
}

function compute(a) {
  const criteria = a.criteria === undefined ? 'nfpa13_2019' : a.criteria;
  const systemType = a.system_type === undefined ? 'wet' : a.system_type;
  const overage = a.overage_factor === undefined ? 1.0 : a.overage_factor;
  const supervised = a.supervised_monitored === true;
  const hoseFromTank = a.hose_from_tank !== false;
  const hazard = a.hazard_class;
  const warnings = [];
  const valueStatus = {};
  const references = [];
  let density;
  let area;
  let hose;
  let duration;

  if (criteria === 'nfpa13_2019') {
    [density, area, valueStatus.density_area] = nfpa13Point(hazard, systemType, a.design_area_ft2, warnings);
    const [h, [tLo, tHi]] = NFPA13_HOSE[hazard];
    hose = h;
    duration = supervised ? tLo : tHi;
    valueStatus.hose_duration = `confirmed: ${TN432}; ${STUDY}`;
    if (tLo !== tHi) {
      valueStatus.duration_choice = `assumed (one free source): lower value only where supervised and monitored (${MEYER_DUR})`;
    }
    references.push('NFPA 13-2019 Figure 19.3.3.1.1 (density/area), values only',
      'NFPA 13-2019 Table 19.3.3.1.2 (hose allowance, duration), values only', TN432, STUDY);
  } else {
    if (a.ceiling_height_ft === undefined) throw new RefusedInput('ceiling_height_ft: required for ufc_3_600_01');
    if (a.design_area_ft2 !== undefined) throw new RefusedInput('design_area_ft2: fixed by UFC Table 9-3; omit it');
    const band = UFC_BANDS_FT.findIndex(top => a.ceiling_height_ft <= top);
    const group = hazard.split('_')[0];
    // UFC: wet and single-interlock preaction use "wet"; dry, double-interlock preaction and deluge use "dry".
    const column = systemType === 'wet' || systemType === 'preaction_single' ? 'wet' : 'dry';
    [density, area] = UFC_TABLE_9_3[group][column][band];
    [hose, duration] = UFC_TABLE_9_4[group];
    valueStatus.density_area = `confirmed: ${UFC} Table 9-3 (primary source)`;
    valueStatus.hose_duration = `confirmed: ${UFC} Table 9-4 (primary source)`;
    references.push(`${UFC} Table 9-3, Table 9-4, para 4-15`);
    if (group !== 'light') warnings.push(`UFC maps NFPA 13 groups 1 and 2 to one ${group} class`);
  }

  let qS;
  if (a.sprinkler_flow_gpm !== undefined) {
    qS = a.sprinkler_flow_gpm;
    warnings.push("Sprinkler flow taken from the user's hydraulic calculation");
  } else {
    qS = density * area * overage;
    if (overage === 1.0) {
      warnings.push('Sprinkler flow is density x area with no hydraulic overage; a full calculation gives a higher '
        + 'flow (not established here)');
    }
  }
  const qTotal = qS + hose;
  const tankGal = (hoseFromTank ? qTotal : qS) * duration;
  if (!hoseFromTank) warnings.push(`Tank serves sprinklers only; hose excluded (${MEYER_TANK})`);
  references.push(MEYER_TANK);

  const result = {
    criteria,
    hazard_class: hazard,
    system_type: systemType,
    density_gpm_ft2: density,
    design_area_ft2: area,
    sprinkler_flow_gpm: qS,
    hose_allowance_gpm: hose,
    total_flow_gpm: qTotal,
    duration_min: duration,
    tank_volume_gal: tankGal,
    tank_volume_m3: tankGal * GAL_TO_M3,
    total_flow_m3_h: qTotal * GAL_TO_M3 * 60.0,
    end_sprinkler_flow_gpm: null,
    end_sprinkler_pressure_psi: null,
    friction_loss_psi: null,
    elevation_psi: null,
    base_of_riser_pressure_psi: null,
  };

  if (a.sprinkler_k !== undefined) {
    const k = a.sprinkler_k;
    const cov = a.sprinkler_coverage_ft2;
    const pEnd = (density * cov / k) ** 2;
    result.end_sprinkler_flow_gpm = density * cov;
    result.end_sprinkler_pressure_psi = pEnd;
    warnings.push('Minimum operating pressure and maximum coverage come from the sprinkler listing and NFPA 13; not checked here');
    references.push('Sprinkler discharge q = K p^0.5');
    if (a.path_length_ft !== undefined) {
      const lEq = a.path_equivalent_length_ft === undefined ? 0.0 : a.path_equivalent_length_ft;
      // fire_water_demand_screen.hazen_williams_psi_per_ft: 4.52 Q^1.85 / (C^1.85 d^4.87).
      const f = 4.52 * qS ** 1.85 / (a.path_c_factor ** 1.85 * a.path_diameter_in ** 4.87);
      const dz = a.path_elevation_ft === undefined ? 0.0 : a.path_elevation_ft;
      const friction = f * (a.path_length_ft + lEq);
      const elev = PSI_PER_FT_WATER * dz;
      result.friction_loss_psi = friction;
      result.elevation_psi = elev;
      result.base_of_riser_pressure_psi = pEnd + friction + elev;
      warnings.push('Whole design-area flow carried over the full path: an upper bound of the branch-line calculation');
      references.push('Hazen-Williams, US form 4.52 Q^1.85/(C^1.85 d^4.87) psi/ft');
    }
  }

  return {
    result,
    method: 'Area/density method for one design area and one feed path. Sprinkler flow Q_s = density x design '
      + 'area x overage, or the flow of a full hydraulic calculation; hose allowance and duration by hazard class '
      + 'from NFPA 13-2019 (Figure 19.3.3.1.1, Table 19.3.3.1.2) or UFC 3-600-01 (Tables 9-3, 9-4); total Q = Q_s + '
      + 'Q_h; tank volume Q x T, or Q_s x T where the tank serves sprinklers only. Remote sprinkler p = (q/K)^2 with '
      + 'q = density x coverage; base of riser p_end + f (L + L_eq) + 0.433 dz with Hazen-Williams '
      + 'f = 4.52 Q^1.85/(C^1.85 d^4.87) psi/ft and the whole design-area flow over the full path.',
    references,
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: DIGITALMODEL_REVISION,
      section: 'thermal.fire_water_demand_screen.fire_water_demand_screen',
      note: 'NFPA 13-2019 and UFC 3-600-01 values with table locators, each with a confirmed or assumed status from '
        + 'free public sources, as implemented in digitalmodel (#8046).',
    }],
    assumptions: [
      ...Object.entries(valueStatus).map(([key, status]) => `${key}: ${status}`),
      ...REQUIREMENTS_SET_ELSEWHERE,
    ],
    validity_range: [
      'One design area and one feed path; the screen does not replace a sprinkler-by-sprinkler hydraulic calculation.',
      'Not established: quick-response and high-temperature area adjustments, storage (high-piled) and in-rack '
        + 'protection, pump curves and the supply test curve.',
      'UFC 3-600-01 Table 9-3 is used for ceilings up to 60 ft only.',
    ],
    warnings,
  };
}

// An Ordinary Hazard Group 1 wet-pipe data hall at the NFPA 13-2019 design point, invented.
const EXAMPLE = { hazard_class: 'ordinary_1' };

module.exports = {
  name: 'fire_water_demand_screen',
  title: 'Data-center fire-protection water demand (NFPA 13 / UFC 3-600-01)',
  description: 'Sprinkler and hose flow, duration and tank volume of one sprinklered data hall by NFPA 13-2019 or UFC '
    + '3-600-01, with optional remote-sprinkler and base-of-riser pressure.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.thermal.fire_water_demand_screen.fire_water_demand_screen'],
  source: 'mcp-server/tools/fire-water-demand-screen.js',
  links: {},
  example: EXAMPLE,
  catalog: {
    label: { text: 'data-center fire water demand', intro: 'size the fire water demand and tank of a sprinklered data hall' },
    page: {
      summary: 'Sprinkler and hose flow, duration and tank volume of one sprinklered data-center hall or plant room '
        + 'by NFPA 13-2019 or UFC 3-600-01 values, with an optional remote-sprinkler and base-of-riser pressure.',
      basis: 'NFPA 13-2019 and UFC 3-600-01 values with table locators, as ported by digitalmodel',
      example: 'An Ordinary Hazard Group 1 wet-pipe data hall at the NFPA 13 design point. What flow, duration and tank volume does it need?',
    },
  },
};
