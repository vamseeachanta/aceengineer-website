'use strict';

// Carbon equivalents CE(IIW), Pcm and CET and the minimum preheat by EN 1011-2 Annex C method B (CET).
// Port of digitalmodel.materials.weld_preheat.weld_preheat. The formula, its validity ranges and the composition
// limits are the engine's constants; digitalmodel read them from secondary public pages and names no equation number.
const { EDITION_NOT_ESTABLISHED } = require('./common');
const { atLeast, atMost, exceeds } = require('../limits');

// weld_preheat.CET_METHOD_RANGES and CET_COMPOSITION_LIMITS (weight %), CE_IIW_SCREENING_FLAG, at digitalmodel
// 69e44daf6 (B limit added there). Range ends and the flag compare with limits.js, as within_limit in the engine.
const METHOD_RANGES = {
  cet: [0.20, 0.50],
  plate_thickness_mm: [10, 90],
  diffusible_hydrogen_ml_per_100g: [1, 20],
  heat_input_kj_per_mm: [0.5, 4.0],
};
const COMPOSITION_LIMITS = {
  C: [0.05, 0.32], Si: [0, 0.8], Mn: [0.5, 1.9], Cr: [0, 1.5], Cu: [0, 0.7],
  Ni: [0, 2.5], Mo: [0, 0.75], V: [0, 0.18], Nb: [0, 0.06], Ti: [0, 0.12],
  B: [0, 0.005],
};
const CE_IIW_SCREENING_FLAG = 0.45;

const REQUIRED = ['C', 'Mn', 'Cr', 'Mo', 'V', 'Ni', 'Cu', 'Si'];
const OPTIONAL = ['B', 'Nb', 'Ti'];
const field = element => `${element.toLowerCase()}_pct`;
// One shared field object for the elements: the list shows it once.
const pct = { type: 'number', minimum: 0, maximum: 30, description: '[weight %]' };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: [...REQUIRED.map(field), 'thickness_mm', 'heat_input_kj_mm', 'hd_ml_100g'],
  properties: {
    ...Object.fromEntries([...REQUIRED, ...OPTIONAL].map(e => [field(e), pct])),
    thickness_mm: { type: 'number', exclusiveMinimum: 0, maximum: 500, description: 'Plate thickness d [mm]' },
    heat_input_kj_mm: { type: 'number', exclusiveMinimum: 0, maximum: 20, description: 'Q, arc energy x efficiency [kJ/mm]' },
    hd_ml_100g: { type: 'number', exclusiveMinimum: 0, maximum: 100, description: 'Diffusible hydrogen HD [ml/100 g]' },
    preheat_method: { type: 'string', enum: ['en1011-2-cet'], description: 'Only EN 1011-2 method B (CET) is held' },
  },
};

// Accepted domain: every input is a JSON number inside its schema bounds (elements 0 to 30 weight %, d, Q and HD
// positive up to 500 mm, 20 kJ/mm and 100 ml/100 g). validate.js refuses everything else before compute runs:
// booleans, null (NaN and infinities arrive as null in JSON), text (dates, times, complex numbers), lists and
// objects. JSON carries no NumPy, masked, datetime or timedelta type. No two inputs constrain each other.
function crossCheck() {
  return null;
}

const g = value => Number(value.toPrecision(6)).toString();

function compute(args) {
  const c = Object.fromEntries([...REQUIRED, ...OPTIONAL].filter(e => args[field(e)] !== undefined)
    .map(e => [e, args[field(e)]]));
  const d = args.thickness_mm;
  const q = args.heat_input_kj_mm;
  const hd = args.hd_ml_100g;

  // weld_preheat.carbon_equivalent_iiw, pcm and carbon_equivalent_cet.
  const ceIiw = c.C + c.Mn / 6 + (c.Cr + c.Mo + c.V) / 5 + (c.Ni + c.Cu) / 15;
  const pcm = c.C + c.Si / 30 + (c.Mn + c.Cu + c.Cr) / 20 + c.Ni / 60 + c.Mo / 15 + c.V / 10 + 5 * (c.B || 0);
  const cet = c.C + (c.Mn + c.Mo) / 10 + (c.Cr + c.Cu) / 20 + c.Ni / 40;

  const terms = {
    cet: 697 * cet,
    thickness: 160 * Math.tanh(d / 35),
    hydrogen: 62 * hd ** 0.35,
    heat_input: (53 * cet - 32) * q,
  };
  const tp = terms.cet + terms.thickness + terms.hydrogen + terms.heat_input - 328;
  // The term that raises Tp most among the three that a user can change (weld_preheat).
  const governing = ['cet', 'thickness', 'hydrogen'].reduce((a, b) => (terms[b] > terms[a] ? b : a));

  const warnings = [];
  let inRange = true;
  for (const [name, v] of [['cet', cet], ['plate_thickness_mm', d], ['diffusible_hydrogen_ml_per_100g', hd],
    ['heat_input_kj_per_mm', q]]) {
    const [lo, hi] = METHOD_RANGES[name];
    if (!(atLeast(v, lo) && atMost(v, hi))) {
      inRange = false;
      warnings.push(`${name} = ${g(v)} is outside the method range ${g(lo)} to ${g(hi)}`);
    }
  }
  for (const [element, [lo, hi]] of Object.entries(COMPOSITION_LIMITS)) {
    if (element in c && !(atLeast(c[element], lo) && atMost(c[element], hi))) {
      inRange = false;
      warnings.push(`${element} = ${g(c[element])} % is outside the CET composition range ${g(lo)} to ${g(hi)} %`);
    }
  }
  if (exceeds(ceIiw, CE_IIW_SCREENING_FLAG)) {
    warnings.push(`CE(IIW) = ${ceIiw.toFixed(3)} exceeds the screening flag ${CE_IIW_SCREENING_FLAG.toFixed(2)} `
      + 'of the tool specification (not a code limit)');
  }
  const notes = [];
  if (!('B' in c)) notes.push('B not given: the 5 B term of Pcm is omitted');
  const unchecked = OPTIONAL.filter(e => !(e in c));
  if (unchecked.length) notes.push(`${unchecked.join(', ')} not given: not checked against the CET composition range`);

  return {
    result: {
      ce_iiw: ceIiw,
      pcm,
      cet,
      min_preheat_c: tp,
      // The four terms of the formula, in degC (weld_preheat terms_c).
      term_cet_c: terms.cet,
      term_thickness_c: terms.thickness,
      term_hydrogen_c: terms.hydrogen,
      term_heat_input_c: terms.heat_input,
      governing_parameter: governing,
      in_method_range: inRange,
      interpass_range: `minimum ${tp.toFixed(0)} degC (the preheat); the maximum interpass temperature is not `
        + 'established: it depends on the material and the qualified procedure',
      notes,
    },
    method: 'CE(IIW) = C + Mn/6 + (Cr + Mo + V)/5 + (Ni + Cu)/15; Pcm = C + Si/30 + (Mn + Cu + Cr)/20 + Ni/60 + Mo/15 '
      + '+ V/10 + 5 B; CET = C + (Mn + Mo)/10 + (Cr + Cu)/20 + Ni/40 (weight %). Minimum preheat by EN 1011-2 Annex C '
      + 'method B: Tp = 697 CET + 160 tanh(d/35) + 62 HD^0.35 + (53 CET - 32) Q - 328 [degC].',
    references: [
      'EN 1011-2:2001 Annex C, method B (CET), as implemented by digitalmodel materials.weld_preheat; the values were '
        + 'read from secondary public sources and the equation number is not established',
      'ISO/TR 17844:2004 (CE as method A, CET as method B of EN 1011-2)',
      'International Institute of Welding, Doc. IX-535-67 (CE(IIW)) (document number assumed)',
      'Ito and Bessyo (1968), IIW Doc. IX-576-68 (Pcm) (document number assumed)',
    ],
    citations: [
      {
        code_id: 'en-1011-2', publisher: 'CEN', revision: 'not established', section: 'Annex C, method B (CET)',
        note: 'The coefficients and ranges come from digitalmodel, which read them from secondary public pages. Check '
          + 'them against the edition of EN 1011-2 you hold.',
      },
    ],
    assumptions: [
      'Q is the heat input: arc energy times the thermal efficiency of the process, given by the user.',
      'HD is the diffusible hydrogen of the weld metal in ml/100 g; the hydrogen scale letters of the standard are not held.',
      'The plate thickness d is the thickness of the method, given by the user.',
    ],
    validity_range: [
      'Method range: CET 0.20 to 0.50 %, d 10 to 90 mm, HD 1 to 20 ml/100 g, Q 0.5 to 4.0 kJ/mm, with composition limits '
        + 'per element. Outside it the formula is still evaluated and a warning is given. A screen that approves no '
        + 'welding procedure.',
      'Not established: the maximum interpass temperature, EN 1011-2 method A, AWS D1.1 Annex H and ISO/TR 17671-2.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'c_pct', unit: 'weight %', low: 0.02, high: 0.5,
    basis: 'structural and pipeline steels hold about 0.05 to 0.25 % carbon',
    hint: 'A mass fraction must be multiplied by 100: 0.0015 is 0.15 %.',
  },
  {
    field: 'heat_input_kj_mm', unit: 'kJ/mm', low: 0.3, high: 6,
    basis: 'arc welding heat inputs are about 0.5 to 4 kJ/mm',
    hint: 'A heat input in kJ/m or J/mm must be divided by 1,000.',
  },
];

// Generic C-Mn structural steel after the digitalmodel test: 30 mm plate, Q 1.5 kJ/mm, HD 5 ml/100 g.
const EXAMPLE = {
  c_pct: 0.15,
  mn_pct: 1.40,
  cr_pct: 0.05,
  mo_pct: 0.02,
  v_pct: 0.01,
  ni_pct: 0.10,
  cu_pct: 0.10,
  si_pct: 0.30,
  thickness_mm: 30,
  heat_input_kj_mm: 1.5,
  hd_ml_100g: 5,
};

module.exports = {
  name: 'weld_preheat',
  title: 'Weld carbon equivalent and minimum preheat',
  description: 'CE(IIW), Pcm, CET and the EN 1011-2 method B (CET) minimum preheat (degC). No interpass maximum.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.materials.weld_preheat.weld_preheat'],
  source: 'mcp-server/tools/weld-preheat.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The first golden case worked by hand from the digitalmodel test_weld_preheat.py comparators: '
        + 'CET = 0.15 + 1.42/10 + 0.15/20 + 0.10/40 = 0.302 and Tp = 210.494 + 111.165 + 108.901 - 23.991 - 328 = 78.569 degC. '
        + 'Parity with digitalmodel materials.weld_preheat.weld_preheat (aaa7b110): 8 cases within 1e-9 relative. '
        + 'The engine read its coefficients from secondary public pages, so neither checks them against EN 1011-2; '
        + 'no published worked example is pinned.',
    },
    known_limits: [
      'The EN 1011-2 Annex C method B coefficients and ranges come from secondary public sources; the equation number and edition are not established.',
      'Outside the method range (CET 0.20 to 0.50 %, d 10 to 90 mm, HD 1 to 20 ml/100 g, Q 0.5 to 4.0 kJ/mm) the formula is still evaluated, with a warning.',
      'Maximum interpass temperature, EN 1011-2 method A, AWS D1.1 Annex H and ISO/TR 17671-2 are not covered.',
      'The CE(IIW) screening flag is a tool setting, not a code limit.',
      'Heat input must already include the process thermal efficiency, and HD is in ml/100 g; hydrogen scale letters are not held.',
    ],
  },
  // digitalmodel names EN 1011-2:2001 but read the values from secondary sources, not from a held copy.
  editionBasis: EDITION_NOT_ESTABLISHED,
  example: EXAMPLE,
  catalog: {
    label: { text: 'weld preheat', intro: 'estimate the carbon equivalent and minimum preheat of a weld' },
    page: {
      summary: 'Carbon equivalents CE(IIW), Pcm and CET of a steel from its composition, and the minimum preheat by the '
        + 'CET method of EN 1011-2 from plate thickness, heat input and diffusible hydrogen, with warnings outside the '
        + 'method range. No maximum interpass temperature.',
      basis: 'EN 1011-2 Annex C method B (CET), IIW and Ito-Bessyo carbon equivalents, as implemented by digitalmodel',
      example: 'A generic C-Mn steel with 0.15 % C, 1.40 % Mn and small alloy additions is welded in 30 mm plate at '
        + '1.5 kJ/mm with 5 ml/100 g hydrogen. Give the carbon equivalents and the minimum preheat.',
    },
  },
};
