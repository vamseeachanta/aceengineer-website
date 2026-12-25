'use strict';

// Weld carbon equivalents and minimum preheat by the CET method (screening).
// Port of digitalmodel.materials.weld_preheat.weld_preheat (digitalmodel #7648, issue #546), in the same order of
// arithmetic and with the same warnings. Composition in weight %.
//   CE(IIW) = C + Mn/6 + (Cr + Mo + V)/5 + (Ni + Cu)/15
//   Pcm = C + Si/30 + (Mn + Cu + Cr)/20 + Ni/60 + Mo/15 + V/10 + 5 B
//   CET = C + (Mn + Mo)/10 + (Cr + Cu)/20 + Ni/40
//   Tp = 697 CET + 160 tanh(d/35) + 62 HD^0.35 + (53 CET - 32) Q - 328   [degC]   (EN 1011-2 Annex C, method B)
// The tool adds the minimum interpass temperature (equal to the preheat) and leaves the maximum not established.
const { EDITION_NOT_ESTABLISHED } = require('./common');

const REQUIRED = ['C', 'Mn', 'Cr', 'Mo', 'V', 'Ni', 'Cu', 'Si'];
const OPTIONAL = ['B', 'Nb', 'Ti'];
const field = el => `${el.toLowerCase()}_pct`;

// (low, high) validity ranges of the CET preheat formula, as digitalmodel CET_METHOD_RANGES.
const RANGES = [
  ['cet', 0.20, 0.50],
  ['plate_thickness_mm', 10.0, 90.0],
  ['diffusible_hydrogen_ml_per_100g', 1.0, 20.0],
  ['heat_input_kj_per_mm', 0.5, 4.0],
];
// (low, high) composition limits of the CET method, weight %, as digitalmodel CET_COMPOSITION_LIMITS.
const COMPOSITION_LIMITS = [
  ['C', 0.05, 0.32], ['Si', 0.0, 0.8], ['Mn', 0.5, 1.9], ['Cr', 0.0, 1.5], ['Cu', 0.0, 0.7],
  ['Ni', 0.0, 2.5], ['Mo', 0.0, 0.75], ['V', 0.0, 0.18], ['Nb', 0.0, 0.06], ['Ti', 0.0, 0.12],
];
// Screening flag of the tool specification (issue #546), not a code limit.
const CE_FLAG = 0.45;

const pct = el => ({ type: 'number', minimum: 0, exclusiveMaximum: 100, description: `${el} [weight %]` });

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: [...REQUIRED.map(field), 'plate_thickness_mm', 'heat_input_kj_per_mm', 'diffusible_hydrogen_ml_per_100g'],
  properties: {
    ...Object.fromEntries([...REQUIRED, ...OPTIONAL].map(el => [field(el), pct(el)])),
    plate_thickness_mm: { type: 'number', exclusiveMinimum: 0, maximum: 500, description: 'Plate thickness d [mm]' },
    heat_input_kj_per_mm: {
      type: 'number', exclusiveMinimum: 0, maximum: 20, description: 'Heat input Q, arc energy times thermal efficiency [kJ/mm]',
    },
    diffusible_hydrogen_ml_per_100g: {
      type: 'number', exclusiveMinimum: 0, maximum: 100, description: 'Diffusible hydrogen HD of the weld metal [ml/100 g]',
    },
    method: { enum: ['en1011-2-cet'], description: 'Preheat method; only en1011-2-cet (EN 1011-2 Annex C method B) is held' },
  },
};

// Python's format(v, 'g') for the values these warnings print (6 significant digits, no trailing zeros).
const g = v => String(Number(v.toPrecision(6)));

function compute(args) {
  const c = Object.fromEntries([...REQUIRED, ...OPTIONAL].filter(el => args[field(el)] !== undefined)
    .map(el => [el, args[field(el)]]));
  const d = args.plate_thickness_mm;
  const q = args.heat_input_kj_per_mm;
  const hd = args.diffusible_hydrogen_ml_per_100g;

  const ce = c.C + c.Mn / 6.0 + (c.Cr + c.Mo + c.V) / 5.0 + (c.Ni + c.Cu) / 15.0;
  const p = c.C + c.Si / 30.0 + (c.Mn + c.Cu + c.Cr) / 20.0 + c.Ni / 60.0 + c.Mo / 15.0 + c.V / 10.0 + 5.0 * (c.B ?? 0.0);
  const cet = c.C + (c.Mn + c.Mo) / 10.0 + (c.Cr + c.Cu) / 20.0 + c.Ni / 40.0;
  const terms = {
    cet: 697.0 * cet,
    thickness: 160.0 * Math.tanh(d / 35.0),
    hydrogen: 62.0 * hd ** 0.35,
    heat_input: (53.0 * cet - 32.0) * q,
  };
  // Python sum() over the dict values, left to right from 0.
  const tp = (((0 + terms.cet) + terms.thickness) + terms.hydrogen) + terms.heat_input - 328.0;
  // The term that raises Tp most among the three a user can change; the first wins a tie, as Python max().
  const governing = ['cet', 'thickness', 'hydrogen'].reduce((best, k) => (terms[k] > terms[best] ? k : best));

  const warnings = [];
  let inRange = true;
  const values = { cet, plate_thickness_mm: d, diffusible_hydrogen_ml_per_100g: hd, heat_input_kj_per_mm: q };
  for (const [name, lo, hi] of RANGES) {
    const v = values[name];
    if (!(lo <= v && v <= hi)) {
      inRange = false;
      warnings.push(`${name} = ${g(v)} is outside the method range ${g(lo)} to ${g(hi)}`);
    }
  }
  for (const [el, lo, hi] of COMPOSITION_LIMITS) {
    if (c[el] !== undefined && !(lo <= c[el] && c[el] <= hi)) {
      inRange = false;
      warnings.push(`${el} = ${g(c[el])} % is outside the CET composition range ${g(lo)} to ${g(hi)} %`);
    }
  }
  if (ce > CE_FLAG) {
    warnings.push(`CE(IIW) = ${ce.toFixed(3)} exceeds the screening flag ${CE_FLAG.toFixed(2)} of the tool specification (not a code limit)`);
  }
  const notes = [];
  if (c.B === undefined) notes.push('B not given: the 5 B term of Pcm is omitted');
  const unchecked = ['Nb', 'Ti'].filter(el => c[el] === undefined);
  if (unchecked.length) notes.push(`${unchecked.join(', ')} not given: not checked against the CET composition range`);
  if (!Number.isFinite(tp)) throw new Error('weld_preheat: non-finite preheat');

  return {
    result: {
      ce_iiw: ce,
      pcm: p,
      cet,
      min_preheat_c: tp,
      min_interpass_c: tp,
      max_interpass_c: null,
      preheat_terms_c: {
        cet_term_c: terms.cet, thickness_term_c: terms.thickness,
        hydrogen_term_c: terms.hydrogen, heat_input_term_c: terms.heat_input,
      },
      governing_parameter: governing,
      in_method_range: inRange,
      notes,
    },
    method: 'Carbon equivalents CE(IIW), Pcm and CET from the composition; minimum preheat by EN 1011-2 Annex C method B (CET): '
      + 'Tp = 697 CET + 160 tanh(d/35) + 62 HD^0.35 + (53 CET - 32) Q - 328 degC, with d in mm, HD in ml/100 g and Q in kJ/mm. '
      + 'The governing parameter is the largest of the CET, thickness and hydrogen terms. The minimum interpass temperature is the preheat.',
    references: [
      'EN 1011-2:2001 Annex C, method B (CET); values read from secondary public sources, equation number not established, '
        + 'as implemented by digitalmodel materials.weld_preheat',
      'ISO/TR 17844:2004 (CE as method A, CET as method B of EN 1011-2)',
      'International Institute of Welding, Doc. IX-535-67 (CE(IIW))',
      'Ito, Y. and Bessyo, K. (1968), IIW Doc. IX-576-68 (Pcm)',
    ],
    citations: [
      {
        code_id: 'en-1011-2', publisher: 'CEN', revision: '2001', section: 'Annex C, method B (CET)',
        note: 'Coefficients and ranges as held in digitalmodel materials.weld_preheat, read from secondary public pages and not '
          + 'checked against a held copy. Check them against the edition of EN 1011-2 you hold.',
      },
    ],
    assumptions: [
      'Q is the heat input: the arc energy times the thermal efficiency of the process, given by the user. The efficiency factors of the standard are not held.',
      'HD is given in ml/100 g. The mapping from the hydrogen scale letters of the standard to ml/100 g is not held.',
      'No element defaults to a value: C, Mn, Cr, Mo, V, Ni, Cu and Si are required (0 for an absent element); B, Nb and Ti are optional.',
    ],
    validity_range: [
      'Method range: CET 0.20 to 0.50 %, d 10 to 90 mm, HD 1 to 20 ml/100 g, Q 0.5 to 4.0 kJ/mm; composition C 0.05 to 0.32, Si to 0.8, '
        + 'Mn 0.5 to 1.9, Cr to 1.5, Cu to 0.7, Ni to 2.5, Mo to 0.75, V to 0.18, Nb to 0.06, Ti to 0.12 weight %. Outside it the formula is '
        + 'still evaluated and a warning is given; nothing is clipped.',
      'Not established: the maximum interpass temperature (it depends on the material and the qualified procedure), EN 1011-2 method A, '
        + 'AWS D1.1 Annex H and ISO/TR 17671-2 alternatives.',
      'A low or negative preheat is returned as computed; its reading is left to the user\'s copy of the standard.',
      'A screen of the inputs the user states. It qualifies no welding procedure.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'c_pct', unit: 'weight %', low: 0.01, high: 1.0,
    basis: 'structural and pipeline steels carry about 0.03 to 0.30 weight % carbon',
    hint: 'A carbon content in parts per ten thousand or as a fraction must be converted to weight %.',
  },
  {
    field: 'heat_input_kj_per_mm', unit: 'kJ/mm', low: 0.2, high: 6,
    basis: 'arc welding heat input is about 0.5 to 4 kJ/mm',
    hint: 'A heat input in kJ/in must be divided by 25.4; in J/mm by 1,000.',
  },
];

// Golden case of digitalmodel tests/materials/test_weld_preheat.py: CET 0.302, d 30 mm, Q 1.5 kJ/mm, HD 5 ml/100 g.
const EXAMPLE = {
  c_pct: 0.15, mn_pct: 1.4, cr_pct: 0.05, mo_pct: 0.02, v_pct: 0.01, ni_pct: 0.1, cu_pct: 0.1, si_pct: 0.3,
  plate_thickness_mm: 30,
  heat_input_kj_per_mm: 1.5,
  diffusible_hydrogen_ml_per_100g: 5,
};

module.exports = {
  name: 'weld_preheat',
  title: 'Weld carbon equivalent and minimum preheat (CET method)',
  description: 'Weld CE(IIW), Pcm, CET and minimum preheat by EN 1011-2 method B. Screening.',
  inputSchema,
  // Every refusal of digitalmodel (missing element, non-positive d, Q or HD, 100 % or more) is a schema check here.
  crossCheck: () => null,
  compute,
  unitChecks,
  editionBasis: EDITION_NOT_ESTABLISHED,
  portedFrom: ['digitalmodel.materials.weld_preheat.weld_preheat'],
  source: 'mcp-server/tools/weld-preheat.js',
  links: {},
  example: EXAMPLE,
  catalog: {
    label: { text: 'weld carbon equivalent and preheat', intro: 'find the carbon equivalents and minimum preheat of a weld' },
    page: {
      summary: 'Carbon equivalents CE(IIW), Pcm and CET of a steel from its composition, and the minimum preheat by the CET method '
        + 'of EN 1011-2 (Annex C, method B) from the plate thickness, heat input and diffusible hydrogen, with the governing term '
        + 'and range warnings. Screening; the maximum interpass temperature is not established.',
      basis: 'EN 1011-2:2001 Annex C method B (CET), IIW Doc. IX-535-67 and Ito-Bessyo Pcm, as implemented by digitalmodel',
      example: 'A generic C-Mn steel has 0.15 C, 1.40 Mn, 0.05 Cr, 0.02 Mo, 0.01 V, 0.10 Ni, 0.10 Cu and 0.30 Si weight %. The plate is 30 mm, the heat '
        + 'input 1.5 kJ/mm and the diffusible hydrogen 5 ml/100 g. Give the carbon equivalents and the minimum preheat.',
    },
  },
};
