'use strict';

// Horizontal seismic design force Fp on a nonstructural component (equipment, skid, CDU, generator, pipe rack item).
// Port of digitalmodel.structural.equipment_support.nonstructural_seismic_force (#8078, part of digitalmodel#8061),
// with the same order of arithmetic. ap and Rp are user inputs: ASCE 7 Tables 13.5-1 and 13.6-1 are not held.

const { RefusedInput } = require('./common');
const { validate } = require('../validate');

const REFERENCES = [
  'ASCE 7-16 Eq. 13.3-1: Fp = 0.4 ap SDS Wp / (Rp / Ip) (1 + 2 z / h)',
  'ASCE 7-16 Eq. 13.3-2 and 13.3-3: 1.6 SDS Ip Wp upper and 0.3 SDS Ip Wp lower bound; z / h within [0, 1] (13.3.1)',
  'ASCE 7-16 13.3.1.2, concurrent vertical component force ±0.2 SDS Wp',
];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['wp_kn', 'sds', 'ap', 'rp', 'ip', 'z_m', 'h_m'],
  properties: {
    wp_kn: { type: 'number', exclusiveMinimum: 0, maximum: 1e6, title: 'Operating [kN]', description: 'Component operating weight Wp [kN]' },
    sds: { type: 'number', exclusiveMinimum: 0, maximum: 5, title: 'Short-period design [g]', description: 'Design short-period spectral acceleration SDS [g]' },
    ap: { type: 'number', minimum: 1, maximum: 2.5, title: 'Amplification, Table 13.5-1/13.6-1 [dimensionless]', description: 'Component amplification factor ap, Table 13.5-1 or 13.6-1 [dimensionless]' },
    rp: { type: 'number', minimum: 1, maximum: 12, title: 'Response factor [dimensionless]', description: 'Component response modification factor Rp [dimensionless]' },
    ip: { enum: [1.0, 1.5], title: 'Importance (13.1.3) [dimensionless]', description: 'Component importance factor Ip, 1.0 or 1.5 (13.1.3) [dimensionless]' },
    z_m: { type: 'number', minimum: -1000, maximum: 1000, title: 'Above base, else 0 [m]', description: 'Attachment height above the base; 0 at or below it [m]' },
    h_m: { type: 'number', exclusiveMinimum: 0, maximum: 1000, title: 'Mean roof above base [m]', description: 'Average roof height above the base [m]' },
  },
};

// The schema holds every range; the engine adds no other refusal.
function crossCheck() {
  return null;
}

// Accept all seven finite numeric fields within inputSchema, including Ip of 1 or 1.5.
function compute(a) {
  const problem = validate(inputSchema, a);
  if (problem) throw new RefusedInput(problem);
  const { wp_kn: wp, sds: s, ap, rp, ip, h_m: h } = a;
  const zOverH = Math.min(Math.max(a.z_m, 0.0) / h, 1.0);
  const fpEq = (0.4 * ap * s * wp) / (rp / ip) * (1.0 + 2.0 * zOverH);
  const fpMax = 1.6 * s * ip * wp;
  const fpMin = 0.3 * s * ip * wp;
  let fp;
  let governing;
  if (fpEq > fpMax) {
    fp = fpMax;
    governing = 'Eq. 13.3-2 (upper bound)';
  } else if (fpEq < fpMin) {
    fp = fpMin;
    governing = 'Eq. 13.3-3 (lower bound)';
  } else {
    fp = fpEq;
    governing = 'Eq. 13.3-1';
  }
  return {
    result: {
      fp_kn: fp,
      fp_equation_kn: fpEq,
      fp_min_kn: fpMin,
      fp_max_kn: fpMax,
      governing,
      z_over_h: zOverH,
      fv_kn: 0.2 * s * wp,
    },
    method: 'ASCE 7-16 Eq. 13.3-1 Fp = 0.4 ap SDS Wp / (Rp / Ip) (1 + 2 z / h), not greater than 1.6 SDS Ip Wp (Eq. 13.3-2) '
      + 'and not less than 0.3 SDS Ip Wp (Eq. 13.3-3); z is taken as 0 at or below the base and z / h need not exceed 1 '
      + '(13.3.1). Fp acts at the component centre of gravity. fv_kn = 0.2 SDS Wp gives the magnitude of the '
      + 'concurrent vertical force ±0.2 SDS Wp (13.3.1.2). Check it upward and downward in separate cases.',
    references: [...REFERENCES],
    citations: [{
      code_id: 'ASCE 7', publisher: 'American Society of Civil Engineers', revision: '7-16',
      section: '13.3.1, Eq. 13.3-1 to 13.3-3; 13.3.1.2',
      note: 'The horizontal force follows digitalmodel structural.equipment_support (#8078). The caller supplies the component factors. No table values held.',
    }],
    assumptions: [
      'ap and Rp are the caller\'s, read from ASCE 7-16 Table 13.5-1 or 13.6-1 for the component type.',
      'Redundancy factor 1.0 for nonstructural components (13.3.1).',
    ],
    validity_range: [
      'Nonstructural components supported by a structure, ASCE 7-16 Chapter 13; not ASCE 7-22, which revised Eq. 13.3-1.',
      'Screening of the force; anchorage design (13.4) and component capacity are not checked.',
    ],
    warnings: ['ap and Rp are user inputs: ASCE 7 Tables 13.5-1 and 13.6-1 are not held here'],
  };
}

// Synthetic flexible component at mid-height chosen for hand arithmetic: 0.4 x 2.5 x 1.0 x 100 / (6 / 1.5) x 2 = 50 kN.
const EXAMPLE = { wp_kn: 100, sds: 1.0, ap: 2.5, rp: 6.0, ip: 1.5, z_m: 5, h_m: 10 };

module.exports = {
  name: 'nonstructural_seismic_force',
  title: 'Seismic force on equipment (ASCE 7-16 Fp)',
  description: 'Horizontal seismic design force Fp on a nonstructural component, with bounds and vertical force magnitude (ASCE 7-16 13.3).',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.structural.equipment_support.nonstructural_seismic_force'],
  source: 'mcp-server/tools/nonstructural-seismic-force.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'ASCE 7-16 Eq. 13.3-1 to 13.3-3 written by hand in the Jest test of this tool and worked '
        + 'again in this batch for the tool example: Fp = 0.4 x 2.5 x 1.0 x 100 / (6 / 1.5) x (1 + 2 x 0.5) = 50 kN, between '
        + '0.3 x 1.0 x 1.5 x 100 = 45 kN and 1.6 x 1.0 x 1.5 x 100 = 240 kN; Fv = 0.2 x 1.0 x 100 = 20 kN, the tool values. '
        + 'Parity with digitalmodel structural.equipment_support.nonstructural_seismic_force: 6 cases. No published worked example is pinned.',
    },
    known_limits: [
      'ASCE 7-16 only: ASCE 7-22 revised Eq. 13.3-1, so the force can differ in either direction under the 2022 edition.',
      'ap, Rp and Ip are the user\'s; ASCE 7 Tables 13.5-1 and 13.6-1 are not held, and a wrong table row changes Fp in proportion.',
      'The force only: anchorage (13.4), component capacity, relative displacement and the load combinations are not checked.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'seismic force on equipment', intro: 'size the ASCE 7 Fp on a skid, CDU or generator' },
    page: {
      summary: 'Horizontal seismic design force Fp on a nonstructural component to ASCE 7-16 Eq. 13.3-1, with the upper '
        + 'and lower bounds of Eq. 13.3-2 and 13.3-3, the governing equation and the magnitude of the concurrent vertical force ±0.2 SDS Wp (13.3.1.2).',
      basis: 'ASCE 7-16 13.3.1 and 13.3.1.2',
      example: 'A 100 kN flexible component (ap 2.5, Rp 6.0, Ip 1.5) is attached at 5 m in a building with a 10 m roof '
        + 'where SDS is 1.0 g. What seismic design force Fp acts on it, and which equation governs?',
    },
  },
};
