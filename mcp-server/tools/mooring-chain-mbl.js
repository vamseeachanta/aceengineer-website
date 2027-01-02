'use strict';

// Class minimum breaking load and proof load of offshore mooring chain by grade, size and link type.
// The constants are those of IACS UR W22 Rev.6 (June 2016), clause 3.2.7.1, Table 5, as stored in the
// MBL_FORMULA and PROOF_FORMULA columns of worldenergydata data/modules/subsea/curated/mooring_components.csv
// (360 chain rows, 50 to 222 mm, read on 19 Dec 2026). Parity compares the tool with those rows (issue #915).

const { RefusedInput } = require('./common');
const { validate } = require('../validate');

const SOURCE_URL = 'https://iacs.s3.af-south-1.amazonaws.com/wp-content/uploads/2022/05/18142104/ur-w22rev6.pdf';
const SOURCE = 'IACS UR W22 Rev.6 (June 2016), clause 3.2.7.1, Table 5';
const D_MIN = 50;
const D_MAX = 222;

// k in kN/mm^2 of load = k * d^2 * (44 - 0.08 d), d in mm. Proof load differs by link type for R3S and above.
const GRADES = {
  R3: { mbl: '0.0223', proof: { 'stud-link': '0.0148', studless: '0.0148' } },
  R3S: { mbl: '0.0249', proof: { 'stud-link': '0.0180', studless: '0.0174' } },
  R4: { mbl: '0.0274', proof: { 'stud-link': '0.0216', studless: '0.0192' } },
  R4S: { mbl: '0.0304', proof: { 'stud-link': '0.0240', studless: '0.0213' } },
  R5: { mbl: '0.0320', proof: { 'stud-link': '0.0251', studless: '0.0223' } },
};
const LINK_TYPES = ['stud-link', 'studless'];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['grade', 'diameter_mm', 'link_type'],
  properties: {
    grade: { type: 'string', description: 'chain grade: R3, R3S, R4, R4S or R5' },
    diameter_mm: { type: 'number', minimum: 0, maximum: 10000, description: `nominal chain diameter d, ${D_MIN} to ${D_MAX} [mm]` },
    link_type: { type: 'string', description: 'stud-link or studless' },
  },
};

const formula = k => `${k}*d^2*(44-0.08*d)`;
const load = (k, d) => Number(k) * d * d * (44 - 0.08 * d);

// Direct calls take the same three fields as the validated MCP arguments:
// a listed grade, stud-link or studless, and a finite numeric diameter in [50, 222] mm.
function compute(args) {
  const invalid = validate(inputSchema, args);
  if (invalid) throw new RefusedInput(invalid.replace(/^Input refused\. /, ''));
  if (!Object.hasOwn(GRADES, args.grade)) {
    const r6 = args.grade === 'R6' ? ' R6 is not a grade of IACS UR W22 Rev.6: Table 5 gives R3 to R5, and the curated table holds no R6 row.' : '';
    throw new RefusedInput(`grade ${JSON.stringify(args.grade)} is not covered: give one of ${Object.keys(GRADES).join(', ')}.${r6}`);
  }
  if (!LINK_TYPES.includes(args.link_type)) {
    throw new RefusedInput(`link_type ${JSON.stringify(args.link_type)} is not covered: give stud-link or studless.`);
  }
  const d = args.diameter_mm;
  if (!(d >= D_MIN && d <= D_MAX)) {
    throw new RefusedInput(`diameter_mm must be from ${D_MIN} to ${D_MAX} mm, the range of the curated table that the tool is checked against.`);
  }
  const grade = GRADES[args.grade];
  const kProof = grade.proof[args.link_type];
  const mbl = load(grade.mbl, d);
  const proof = load(kProof, d);
  const warnings = [];
  if (!Number.isInteger(d)) warnings.push(`${d} mm is not a size held in the curated table; the formula is evaluated as given.`);
  return {
    result: {
      mbl_kn: mbl,
      proof_load_kn: proof,
      proof_to_mbl_ratio: proof / mbl,
      mbl_formula: formula(grade.mbl),
      proof_formula: formula(kProof),
      mbl_constant: Number(grade.mbl),
      proof_constant: Number(kProof),
      grade: args.grade,
      link_type: args.link_type,
      clause: SOURCE,
    },
    method: 'MBL = k_b d^2 (44 - 0.08 d) and proof load = k_p d^2 (44 - 0.08 d) in kN, d in mm, with k_b by grade and k_p by grade '
      + 'and link type (IACS UR W22 Rev.6, clause 3.2.7.1, Table 5). The values are not rounded; the curated table rows hold '
      + 'them rounded to the nearest kN.',
    citations: [{
      code_id: 'iacs-ur-w22', publisher: 'IACS', revision: 'Rev.6 (June 2016)', section: '3.2.7.1, Table 5',
      note: 'Constants as held in the worldenergydata curated table mooring_components.csv (read 19 Dec 2026).',
    }],
    references: [`${SOURCE}, ${SOURCE_URL} (a published class rule; the constants are quoted, the document is not redistributed)`],
    assumptions: [
      'Class minimum breaking and proof loads of new chain of the grade given, as tested by the rule.',
      'The constants are those of the worldenergydata curated table (read from the rule on 19 Dec 2026); the source address was opened again on 30 Dec 2026.',
    ],
    validity_range: [
      `Grades ${Object.keys(GRADES).join(', ')}; diameter ${D_MIN} to ${D_MAX} mm, the range of the curated table.`,
      'Class minimums, not a maker\'s rating: no wear, corrosion or fatigue allowance and no safety factor.',
      'No mass per metre: the rule asks for a weight calculation of each studless design, and no studless mass is held.',
    ],
    warnings,
  };
}

const EXAMPLE = { grade: 'R4', diameter_mm: 120, link_type: 'studless' };

module.exports = {
  name: 'mooring_chain_mbl',
  title: 'Mooring chain minimum breaking and proof load (IACS W22)',
  description: 'Class minimum breaking load and proof load of R3 to R5 mooring chain, stud-link or studless (IACS UR W22 Table 5).',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks: [],
  portedFrom: ['worldenergydata.subsea.models.mooring.load_mooring_components'],
  portedPackage: 'worldenergydata',
  source: 'mcp-server/tools/mooring-chain-mbl.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Rows of the worldenergydata curated table data/modules/subsea/curated/mooring_components.csv, which hold the '
        + 'class formula next to each value: 120 mm R3 stud-link MBL 11,047 kN, proof 7,331 kN; 120 mm R4 MBL 13,573 kN, proof '
        + '10,700 kN stud-link and 9,511 kN studless; 120 mm R4S MBL 15,059 kN. By hand, 0.0274 x 120^2 x (44 - 0.08 x 120) = '
        + '13,572.864 kN. No published worked example is pinned.',
    },
    known_limits: [
      'Class minimums of new chain, not a maker\'s rating; wear, corrosion and fatigue reduce the strength in service.',
      'R6 is not covered: IACS UR W22 Rev.6 Table 5 gives R3 to R5 only, and the curated table holds no R6 row.',
      'No mass per metre and no stiffness.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'mooring chain breaking load', intro: 'look up the class breaking load of a mooring chain' },
    page: {
      summary: 'Class minimum breaking load and proof load of offshore mooring chain, grades R3 to R5, stud-link or studless, '
        + 'by size, from the formulas of IACS UR W22 Table 5.',
      basis: 'IACS UR W22 Rev.6 (2016), clause 3.2.7.1, Table 5',
      example: 'What are the class minimum breaking load and proof load of 120 mm R4 studless mooring chain?',
    },
  },
};
