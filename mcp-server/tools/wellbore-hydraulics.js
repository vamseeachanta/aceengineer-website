'use strict';

// Port of digitalmodel.well.drilling.hydraulics.WellboreHydraulics (annular velocity, Bingham-plastic annular friction,
// ECD and capped cleaning velocity ratio for one pipe-in-hole section), with the same order of arithmetic. The engine's exact
// Fraction path for subnormal products is not needed inside this tool's input bounds.
const { RefusedInput } = require('./common');
const { below } = require('../limits');
const { validate } = require('../validate');

const G = 0.052; // psi/ft per ppg, digitalmodel hydraulics.FIELD_GRADIENT_FACTOR
const AV_FACTOR = 24.51; // ft/min per gal/min / in², digitalmodel annular_velocity
const K_VISCOUS = 59850.0; // digitalmodel pressure_drop_annulus, slot-flow viscous term
const K_YIELD = 200.0; // digitalmodel pressure_drop_annulus, slot-flow yield term
const MIN_CLEANING_AV = 120.0; // ft/min, digitalmodel WellboreHydraulics._MIN_CLEANING_AV_FT_MIN (uncited in the engine)
const RATIO = `capped ratio to the assumed ${MIN_CLEANING_AV} ft/min cleaning velocity`;
const TRANSPORT_LIMIT = 'Cuttings transport efficiency is unknown because the model omits slip velocity.';

const num = (min, max, description, exclusive = true) => ({
  type: 'number', ...(exclusive ? { exclusiveMinimum: min } : { minimum: min }), maximum: max, description,
});

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['pipe_od_in', 'hole_in', 'mud_ppg', 'flow_gpm', 'tvd_ft', 'measured_depth_ft', 'pv_cp', 'yp_lbf_100ft2'],
  properties: {
    pipe_od_in: num(0, 48, '[in]'),
    hole_in: num(0, 60, '[in]'),
    mud_ppg: num(0, 30, '[ppg]'),
    flow_gpm: num(0, 5000, '[gal/min]', false),
    tvd_ft: num(0, 40000, '[ft]'),
    measured_depth_ft: num(0, 60000, 'Flow length [ft]'),
    pv_cp: num(0, 500, 'Plastic viscosity [cP]', false),
    yp_lbf_100ft2: num(0, 500, 'Yield point [lbf/100 ft²]', false),
  },
};

function crossCheck(a) {
  if (!below(a.pipe_od_in, a.hole_in)) return 'pipe_od_in must be less than hole_in';
  if (a.measured_depth_ft < a.tvd_ft) return 'measured_depth_ft must not be less than tvd_ft';
  return null;
}

// Direct calls take the same eight finite numbers as tools/call, with pipe OD below hole size and MD >= TVD.
function compute(a) {
  const invalid = validate(inputSchema, a) || crossCheck(a);
  if (invalid) throw new RefusedInput(invalid);

  const { pipe_od_in: pipe, hole_in: hole, mud_ppg: mw, flow_gpm: q, tvd_ft: tvd, measured_depth_ft: md,
    pv_cp: pv, yp_lbf_100ft2: yp } = a;
  // annular_velocity: the area is factored to keep precision for a narrow annulus.
  const av = q === 0 ? 0 : (AV_FACTOR * q) / ((hole - pipe) * (hole + pipe));
  let loss = 0;
  if (av !== 0) {
    const dEq = hole - pipe;
    loss = ((pv * av) / (K_VISCOUS * dEq ** 2) + yp / (K_YIELD * dEq)) * md;
  }
  const ecd = mw + loss / (G * tvd);
  const velocityRatio = av <= 0 ? 0 : Math.min(av / MIN_CLEANING_AV, 1.0);
  const result = {
    annular_velocity_ft_min: av,
    annular_loss_psi: loss,
    ecd_ppg: ecd,
    capped_cleaning_velocity_ratio: velocityRatio,
  };
  if (!Object.values(result).every(Number.isFinite)) {
    throw new RefusedInput('The hydraulics fall outside the numeric range of this tool: check flow_gpm, hole_in and pipe_od_in');
  }
  const warnings = [];
  if (av < MIN_CLEANING_AV) {
    warnings.push(`Annular velocity is below ${MIN_CLEANING_AV} ft/min, the assumed cleaning velocity for water-based mud. `
      + 'The engine cites no source for this threshold.');
  }
  if (q === 0) warnings.push('flow_gpm is 0: no circulation, so the annular loss is 0 and ECD equals the mud weight.');
  return {
    result,
    method: 'Annular velocity AV = 24.51 q / (D_h² - D_p²) ft/min. Annular friction, Bingham-plastic laminar slot flow with gap '
      + 'D_eq/2: dp/dL = PV AV / (59850 D_eq²) + YP / (200 D_eq) psi/ft, D_eq = D_h - D_p, over the measured depth. '
      + `ECD = MW + dp / (0.052 TVD). The ${RATIO} is min(AV / ${MIN_CLEANING_AV}, 1). ${TRANSPORT_LIMIT}`,
    references: [
      'Annular hydraulics of one pipe-in-hole section as implemented by digitalmodel well.drilling.hydraulics. digitalmodel names '
        + 'Bourgoyne et al., Applied Drilling Engineering, SPE Textbook vol. 2 (1986), ch. 4 (section 4.6 for the laminar Bingham '
        + 'annulus term) and API RP 13D; their editions and clauses are not confirmed here',
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: 'd151e0f7acd7f5ac08da3ba64781ee1672489b0b',
      section: 'well.drilling.hydraulics.WellboreHydraulics',
      note: 'Bingham-plastic laminar slot-flow approximation. No code clause or edition is claimed. The rounded factors 0.052 '
        + 'psi/ft per ppg and 24.51 are used.',
    }],
    assumptions: [
      'Screening only. This is not a hydraulics programme or a well-control approval.',
      'One annulus between one hole and one pipe outside diameter over the whole flow length; steady flow.',
      'Bingham-plastic mud from the user\'s PV and YP. The laminar formula is applied without a flow-regime check.',
      'Mud weight, flow rate and rheology are the user\'s. The tool has no default for them and does not judge them.',
    ],
    validity_range: [
      'Laminar flow only: turbulent annular flow, the drill-string bore and the bit are not included.',
      'Excludes cuttings load, temperature and pressure effects on the mud, pipe rotation and eccentricity.',
      'The 120 ft/min cleaning velocity is the engine\'s water-based-mud figure, without a cited source.',
    ],
    warnings,
  };
}

const EXAMPLE = {
  pipe_od_in: 5, hole_in: 8.5, mud_ppg: 10, flow_gpm: 400, tvd_ft: 10000, measured_depth_ft: 10000,
  pv_cp: 20, yp_lbf_100ft2: 15,
};

module.exports = {
  name: 'wellbore_hydraulics',
  title: 'Annular pressure loss, ECD and capped cleaning velocity ratio',
  description: 'Annular velocity (ft/min), laminar Bingham-plastic annular loss (psi), ECD (ppg) and the '
    + `${RATIO} for one pipe-in-hole section. ${TRANSPORT_LIMIT}`,
  listDescription: 'Bingham plastic annular loss and ECD. Capped ratio to assumed hole cleaning velocity. Cuttings transport efficiency is unknown.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.well.drilling.hydraulics.WellboreHydraulics'],
  source: 'mcp-server/tools/wellbore-hydraulics.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand calculation for the example. AV = 24.51 x 400 / (3.5 x 13.5) = 207.49 ft/min. '
        + 'dp = (20 x 207.49 / (59850 x 3.5^2) + 15 / (200 x 3.5)) x 10000 = 270.89 psi. '
        + 'ECD = 10 + 270.89 / (0.052 x 10000) = 10.521 ppg. The capped velocity ratio is min(207.49 / 120, 1) = 1. '
        + 'Parity with digitalmodel well.drilling.hydraulics. No published worked example is pinned.',
    },
    known_limits: [
      'Laminar Bingham-plastic annulus only; no flow-regime check.',
      'One section with one hole and pipe size; no string bore or bit losses.',
      'The 120 ft/min cleaning velocity has no cited source in the engine.',
      TRANSPORT_LIMIT,
      'The rounded factors 0.052 psi/ft per ppg and 24.51 are used.',
    ],
  },
  catalog: {
    label: { text: 'wellbore hydraulics (ECD)', intro: 'screen annular loss, ECD and the capped ratio to an assumed cleaning velocity' },
    page: {
      summary: 'Annular velocity, Bingham-plastic laminar annular friction loss over the measured depth, equivalent circulating '
        + `density at the vertical depth and the ${RATIO} for one pipe-in-hole section. ${TRANSPORT_LIMIT}`,
      basis: 'Bingham-plastic slot flow as implemented by digitalmodel. No standard clause is confirmed',
      example: 'Mud of 10 ppg with a plastic viscosity of 20 cP and a yield point of 15 lbf per hundred square feet circulates at 400 gal/min '
        + 'up an 8.5 in hole around 5 in pipe, 10,000 ft deep and vertical. Give the annular pressure loss, ECD and '
        + 'the capped ratio of annular velocity to the assumed cleaning velocity.',
    },
  },
};
