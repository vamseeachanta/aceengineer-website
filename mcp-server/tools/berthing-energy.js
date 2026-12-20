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
    displacement_t: { type: 'number', minimum: 1, maximum: 1000000, description: 'Displacement of the berthing vessel in tonnes [t], not deadweight or gross tonnage. 50 thousand tonnes is 50000' },
    approach_speed_m_s: { type: 'number', minimum: 0, maximum: 5, description: 'Approach speed normal to the berth [m/s]' },
    fender_rated_energy_kj: { type: 'number', minimum: 0.001, maximum: 1000000, description: 'Energy the fender can absorb in kilojoules [kJ], not J, after any manufacturer correction factors' },
    mass_coefficient: { type: 'number', minimum: 1, maximum: 5, description: 'Added-mass coefficient Cm [dimensionless]. Default 1.5' },
    eccentricity_coefficient: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'Eccentricity coefficient Ce [dimensionless]. Default 0.7' },
    softness_coefficient: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'Softness coefficient Cs [dimensionless]. Default 1.0' },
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
    basis: '10,000 kJ stops a 650,000 t ship at about 0.17 m/s, more than one fender is asked to do',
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
      'One fender absorbs all the energy. The structure and the hull absorb none.',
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
  description:
    'Screen the normal berthing energy of a vessel with the PIANC WG33 (2002) formula E = 0.5 M v² Cm Ce Cs and compare it '
    + 'with the rated energy of one fender. Supply displacement in t, approach speed normal to the berth in m/s and rated energy in kJ. '
    + 'Returns energy in kJ, utilisation and whether the fender is adequate. No factor for abnormal impact and no PIANC WG211 '
    + 'partial factor is applied. '
    + 'Screening result only. '
    + 'Show the notice in the result word for word.',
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
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    instructions: {
      text: 'PIANC WG33 berthing energy against one fender',
    },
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
