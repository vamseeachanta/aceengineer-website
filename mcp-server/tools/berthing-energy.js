'use strict';

// Port of digitalmodel.tug.fendering.berthing_energy, with the same order of multiplication.
const { RefusedInput } = require('./common');
const { atMost } = require('../limits');

const DEFAULTS = { mass_coefficient: 1.5, eccentricity_coefficient: 0.7, softness_coefficient: 1 };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['displacement_t', 'approach_speed_m_s', 'fender_rated_energy_kj'],
  properties: {
    displacement_t: { type: 'number', minimum: 1, maximum: 1000000, description: 'Displacement only, exclude DWT and GT [t]' },
    approach_speed_m_s: { type: 'number', minimum: 0, maximum: 5, description: 'Normal [m/s]' },
    fender_rated_energy_kj: { type: 'number', minimum: 0.001, maximum: 1000000, description: 'After corrections [kJ]' },
    mass_coefficient: { type: 'number', minimum: 1, maximum: 5, description: 'Default 1.5 [dimensionless]' },
    eccentricity_coefficient: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'Default 0.7 [dimensionless]' },
    softness_coefficient: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'Default 1 [dimensionless]' },
  },
};

const unitChecks = [
  {
    field: 'displacement_t', unit: 't', low: 50, high: 700000,
    basis: 'a small tug displaces some hundred tonnes and the largest tankers about 650,000 t',
    hint: 'A displacement in thousands of tonnes must be multiplied by 1000.',
  },
  {
    field: 'approach_speed_m_s', unit: 'm/s', low: 0.01, high: 1,
    basis: 'berthing speeds normal to the quay run from a few cm/s for large ships to about 0.5 m/s for small ones',
    hint: 'A speed in cm/s must be divided by 100.',
  },
  {
    field: 'fender_rated_energy_kj', unit: 'kJ', low: 1, high: 10000,
    basis: 'with the default coefficients, a 650,000 t ship approaching at 0.17 m/s requires about 10,000 kJ',
    hint: 'An energy in J must be divided by 1000.',
  },
];

function compute(args) {
  const c = { ...DEFAULTS, ...args };
  const energyJ = 0.5 * (c.displacement_t * 1000) * c.approach_speed_m_s ** 2
    * c.mass_coefficient * c.eccentricity_coefficient * c.softness_coefficient;
  const energy = energyJ / 1000;
  const utilisation = energy / c.fender_rated_energy_kj;
  if (![energy, utilisation].every(v => Number.isFinite(v) && v >= 0)) {
    throw new RefusedInput('Berthing energy falls outside the numeric range of this screen');
  }
  const defaulted = Object.keys(DEFAULTS).filter(key => args[key] === undefined);
  return {
    result: {
      berthing_energy_kj: energy,
      fender_rated_energy_kj: c.fender_rated_energy_kj,
      utilisation,
      adequate: atMost(utilisation, 1),
      mass_coefficient: c.mass_coefficient,
      eccentricity_coefficient: c.eccentricity_coefficient,
      softness_coefficient: c.softness_coefficient,
    },
    method: 'E = 0.5 M v² Cm Ce Cs with M the displacement and v the approach speed normal to the berth. '
      + 'Utilisation is E divided by the rated fender energy. The fender is adequate when utilisation is at most 1.',
    references: ['PIANC MarCom WG33, Guidelines for the Design of Fender Systems (2002), berthing energy (as implemented by digitalmodel berthing_energy)'],
    citations: [{
      code_id: 'pianc-wg33', publisher: 'PIANC', revision: '2002', section: '4.2.1',
      note: 'Section number as cited by digitalmodel. PIANC WG211 (2024) supersedes WG33; its partial factors are not applied.',
    }],
    assumptions: [
      c.softness_coefficient === 1
        ? 'One fender absorbs the calculated energy. No hull deformation is credited.'
        : 'One fender absorbs the calculated energy after the allowance for hull deformation.',
      'The berth configuration coefficient Cc is 1.0, so no water cushion is credited.',
      'This is the normal berthing energy. No factor for abnormal impact is applied.',
      'The default coefficients are digitalmodel screening values. Cm depends on underkeel clearance and Ce on the point of contact and hull form.',
    ],
    validity_range: [
      'Deterministic energy check for a vessel berthing alongside. It does not check fender reaction, hull pressure or multiple fender contact.',
      'Tool limits are 1 to 1000000 t displacement, 0 to 5 m/s approach speed and 0.001 to 1000000 kJ rated energy.',
    ],
    warnings: defaulted.length ? [
      `Default values were used for ${defaulted.join(', ')}. Supply case-specific coefficients where they are known.`,
    ] : [],
  };
}

module.exports = {
  name: 'berthing_energy',
  title: 'Berthing energy and fender check (PIANC WG33)',
  description: 'PIANC WG33 (2002) normal berthing energy (kJ) vs one fender. No abnormal impact or WG211 factors.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks,
  verdicts: [{ field: 'adequate', pass: true }],
  portedFrom: ['digitalmodel.tug.fendering.berthing_energy'],
  source: 'mcp-server/tools/berthing-energy.js',
  links: {},
  // Issue #374: no record shows the cited clause checked against an edition.
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  example: { displacement_t: 50000, approach_speed_m_s: 0.15, fender_rated_energy_kj: 700 },
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand checks of E = 0.5 M v^2 Cm Ce Cs in the review basis of the golden case: 0.5 x 50000 x 0.0225 x 1.5 x 0.7 '
        + '= 590.625 kJ; 0.5 x 50000 x 0.0225 x 1.7 x 0.5 x 0.96 = 459 kJ; 0.5 x 800 x 0.25 = 100 kJ. No published worked example is pinned.',
    },
    known_limits: [
      'One fender absorbs the calculated energy after applying Cs. Values below 1 credit hull deformation. Only Cs = 1 ignores hull absorption. '
        + 'At fixed Cs, if the structure absorbs some energy, fender demand is not higher than this result.',
      'Berth configuration coefficient Cc = 1.0 and no abnormal impact factor: a closed berth (Cc below 1.0) gives less energy, and an abnormal impact factor gives more.',
      'The default Cm, Ce and Cs are screening values; the direction of the error against case-specific coefficients is not established.',
      'Fender reaction, hull pressure and contact with more than one fender are not checked.',
    ],
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    label: {
      text: 'berthing energy',
      intro: 'check berthing energy against a fender',
    },
    page: {
      summary:
        'Normal berthing energy in kJ from displacement, approach speed and the added-mass, '
        + 'eccentricity and softness coefficients, and its ratio to the rated energy of one fender. No '
        + 'factor for abnormal impact or PIANC WG211 partial factor is applied.',
      basis: 'PIANC WG33 (2002) as implemented by digitalmodel',
      example:
        'A vessel of 50,000 t displacement berths at 0.15 m/s normal to the quay. Use Cm = 1.7, Ce = '
        + '0.5 and Cs = 0.96. What is the berthing energy, and is a fender rated at 400 kJ adequate?',
    },
  },
};
