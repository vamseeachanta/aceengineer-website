'use strict';

// Weight and centre-of-gravity budget from a list of items, with growth allowances by status.
// Port of digitalmodel.naval_architecture.weight_control.rollup for one revision (with group_of, MarginPolicy,
// StatusMargin and RegisterItem), in the same order of arithmetic (math.fsum of every sum) and with the same refusals:
//   margin = m f;  margined = m (1 + f) at LCG, TCG and VCG + dz;  centre = sum(margined x centre) / sum(margined)
// The tool adds three things that digitalmodel does not return: the share of each group in the margined total, the
// margin against a displacement the user gives, and the arguments of semisub_stability (weight, KG, LCG), so that the
// budget passes to the stability tool without retyping. Items are point masses: the radii of gyration are not returned.
const { RefusedInput } = require('./common');
const { fsum } = require('../numeric');

const SCHEMES = {
  // weight_control.SWBS_GROUPS (NAVSEA SWBS one-digit groups) and SFI_GROUPS (SFI main groups).
  SWBS: { 100: 'Hull structure', 200: 'Propulsion plant', 300: 'Electric plant', 400: 'Command and surveillance',
    500: 'Auxiliary systems', 600: 'Outfit and furnishings', 700: 'Armament' },
  SFI: { 1: 'Ship general', 2: 'Hull', 3: 'Equipment for cargo', 4: 'Ship equipment', 5: 'Equipment for crew and passengers',
    6: 'Machinery main components', 7: 'Systems for machinery main components', 8: 'Ship common systems' },
};
const STATUSES = ['estimated', 'calculated', 'weighed'];
const TCG_WARNING_M = 1e-3; // weight_control.TCG_WARNING_M

const allowance = {
  type: 'object', additionalProperties: false, required: ['weight_fraction', 'vcg_allowance_m'],
  properties: {
    weight_fraction: { type: 'number', minimum: 0, exclusiveMaximum: 1, description: '0.1 = 10 % [-]' },
    vcg_allowance_m: { type: 'number', minimum: 0, maximum: 20, description: '[m]' },
  },
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['scheme', 'items', 'growth'],
  properties: {
    scheme: { enum: ['SWBS', 'SFI'] },
    items: {
      type: 'array', minItems: 1, maxItems: 200,
      items: {
        type: 'object', additionalProperties: false, required: ['id', 'group', 'status', 'item_mass_t', 'vcg_m', 'lcg_m'],
        properties: {
          id: { type: 'string', maxLength: 40, pattern: '^[A-Za-z0-9][A-Za-z0-9 _.-]*$' },
          group: { type: 'string', maxLength: 8, description: 'SWBS 164, SFI 2.11' },
          status: { enum: STATUSES },
          item_mass_t: { type: 'number', exclusiveMinimum: 0, maximum: 200000, description: '[t]' },
          vcg_m: { type: 'number', minimum: -100, maximum: 300, description: 'Above keel [m]' },
          lcg_m: { type: 'number', minimum: -500, maximum: 500, description: '[m]' },
          tcg_m: { type: 'number', minimum: -200, maximum: 200, description: 'Omit: 0 [m]' },
        },
      },
    },
    growth: {
      type: 'object', additionalProperties: false, required: STATUSES,
      properties: { estimated: allowance, calculated: allowance, weighed: allowance },
    },
    displacement_t: { type: 'number', exclusiveMinimum: 0, maximum: 1000000, description: '[t]' },
  },
};

const plain = value => String(Number(value.toPrecision(4)));

// weight_control.group_of: the main group of a code, with the same refusals.
function groupOf(code, scheme) {
  if (!/^[0-9]/.test(code)) return { error: `group code ${code} must start with a digit` };
  if (!/^[0-9.]+$/.test(code)) return { error: `group code ${code} may contain only digits and '.'` };
  const digits = code.replace(/\./g, '');
  if (scheme === 'SWBS' && digits.length !== 3) return { error: `SWBS code ${code} must have three digits` };
  const group = scheme === 'SWBS' ? `${code[0]}00` : code[0];
  if (!(group in SCHEMES[scheme])) return { error: `${scheme} code ${code} is outside groups ${Object.keys(SCHEMES[scheme]).join(', ')}` };
  return { group };
}

function crossCheck(args) {
  const seen = new Set();
  for (const [i, item] of args.items.entries()) {
    if (seen.has(item.id)) return `items.${i}: the id ${item.id} appears twice. Give each item once, with its own id`;
    seen.add(item.id);
    const { error } = groupOf(item.group, args.scheme);
    if (error) return `items.${i}.group: ${error}. Use the ${args.scheme} code of the item`;
  }
  return null;
}

// weight_control._sum_group, same sums in the same order.
function sumGroup(key, name, items, growth) {
  const terms = items.map(item => {
    const g = growth[item.status];
    const added = item.item_mass_t * g.weight_fraction;
    return { item, added, margined: item.item_mass_t + added, vcg: item.vcg_m + g.vcg_allowance_m, tcg: item.tcg_m ?? 0 };
  });
  const mass = fsum(items.map(i => i.item_mass_t));
  const margined = fsum(terms.map(t => t.margined));
  const mv = fsum(terms.map(t => t.margined * t.vcg));
  const ml = fsum(terms.map(t => t.margined * t.item.lcg_m));
  const mt = fsum(terms.map(t => t.margined * t.tcg));
  return {
    group: key,
    group_name: name,
    count: items.length,
    bare_t: mass,
    growth_t: fsum(terms.map(t => t.added)),
    margined_t: margined,
    bare_vcg_m: fsum(items.map(i => i.item_mass_t * i.vcg_m)) / mass,
    bare_lcg_m: fsum(items.map(i => i.item_mass_t * i.lcg_m)) / mass,
    bare_tcg_m: fsum(items.map(i => i.item_mass_t * (i.tcg_m ?? 0))) / mass,
    vcg_m: mv / margined,
    lcg_m: ml / margined,
    tcg_m: mt / margined,
  };
}

function compute(args) {
  const names = SCHEMES[args.scheme];
  const byGroup = new Map();
  for (const item of args.items) {
    const { group } = groupOf(item.group, args.scheme);
    if (!byGroup.has(group)) byGroup.set(group, []);
    byGroup.get(group).push(item);
  }
  const total = sumGroup('total', 'Total', args.items, args.growth);
  const groups = Object.keys(names).filter(key => byGroup.has(key))
    .map(key => sumGroup(key, names[key], byGroup.get(key), args.growth))
    .map(row => ({ ...row, share_of_total: row.margined_t / total.margined_t }));

  const warnings = [];
  if (Math.abs(total.tcg_m) > TCG_WARNING_M) {
    warnings.push(`The total TCG is ${plain(total.tcg_m)} m. semisub_stability reads no TCG and treats the unit as upright; check the list from this TCG separately.`);
  }
  const result = {
    margined_weight_t: total.margined_t,
    bare_weight_t: total.bare_t,
    growth_t: total.growth_t,
    vcg_m: total.vcg_m,
    lcg_m: total.lcg_m,
    tcg_m: total.tcg_m,
    bare_vcg_m: total.bare_vcg_m,
    bare_lcg_m: total.bare_lcg_m,
    bare_tcg_m: total.bare_tcg_m,
    item_count: total.count,
    groups,
  };
  if (args.displacement_t !== undefined) {
    const left = args.displacement_t - total.margined_t;
    result.displacement_t = args.displacement_t;
    result.displacement_margin_t = left;
    result.displacement_margin_fraction = left / args.displacement_t;
    if (left < 0) {
      warnings.push(`The margined weight is ${plain(-left)} t above the displacement of ${plain(args.displacement_t)} t.`);
    }
  }
  result.semisub_stability_arguments = { weight_t: total.margined_t, kg_m: total.vcg_m, lcg_m: total.lcg_m };

  return {
    result,
    method: 'Per item: growth = m f and margined weight m (1 + f) at LCG, TCG and VCG + dz, with f and dz for the status of the item. '
      + 'Per group and in total: the sum of the margined weights and the centres from the first moments, sum(margined x centre) / '
      + 'sum(margined); bare centres from the bare weights. Share = margined group weight / margined total. '
      + 'Displacement margin = displacement - margined total.',
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: null, section: 'naval_architecture.weight_control.rollup',
      note: 'Moment balance. The groups are the SWBS one-digit groups and the SFI main groups as digitalmodel lists them; no code clause or margin value is claimed.',
    }],
    assumptions: [
      'The growth allowances are as given, per status; the tool holds no default. They come from the contract, the design stage or the owner.',
      `Groups by the leading digit of each ${args.scheme} code. Every item is a point mass at its centre.`,
      'semisub_stability_arguments carries the margined weight, VCG and LCG. They fit semisub_stability only when the items use its axes: '
        + 'z up from the keel and x from the centre of the column pattern. semisub_stability takes the weight without ballast.',
    ],
    references: [
      'Group lists as held by digitalmodel: the US Navy SWBS one-digit groups 100 to 700 and the SFI Group System main groups 1 to 8',
    ],
    validity_range: [
      'A screening budget. It approves no design. It does not estimate a weight from main dimensions: every weight is an input.',
      'Tool limits: 1 to 200 items, masses to 200,000 t, growth fraction below 1 and VCG allowance to 20 m per status; one revision.',
    ],
    warnings,
  };
}

// Invented semisubmersible budget on the axes of semisub_stability (x from the centre of the column pattern, z from the keel).
// Its semisub_stability_arguments go into the semisub_stability example without retyping (the weight_budget tool test checks it).
const EXAMPLE = {
  scheme: 'SFI',
  items: [
    { id: 'pontoons and columns', group: '21', status: 'calculated', item_mass_t: 8000, vcg_m: 12, lcg_m: 0 },
    { id: 'deck box', group: '26', status: 'calculated', item_mass_t: 5000, vcg_m: 38, lcg_m: 0 },
    { id: 'drilling package', group: '41', status: 'estimated', item_mass_t: 3000, vcg_m: 44, lcg_m: 4 },
    { id: 'living quarters', group: '51', status: 'estimated', item_mass_t: 1500, vcg_m: 42, lcg_m: -4 },
    { id: 'thrusters and engines', group: '61', status: 'weighed', item_mass_t: 1200, vcg_m: 5, lcg_m: 0 },
    { id: 'piping and cables', group: '81', status: 'estimated', item_mass_t: 2000, vcg_m: 25, lcg_m: 0 },
  ],
  growth: {
    estimated: { weight_fraction: 0.1, vcg_allowance_m: 0.3 },
    calculated: { weight_fraction: 0.05, vcg_allowance_m: 0.1 },
    weighed: { weight_fraction: 0, vcg_allowance_m: 0 },
  },
  displacement_t: 24000,
};

module.exports = {
  name: 'weight_budget',
  title: 'Weight and centre of gravity budget',
  description: 'Weight, CG, group shares, margin to a displacement; growth by status. Output feeds semisub_stability.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks: [],
  portedFrom: ['digitalmodel.naval_architecture.weight_control.rollup'],
  source: 'mcp-server/tools/weight-budget.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Two registers worked by hand in the golden-case review basis: the digitalmodel test_weight_control.py register '
        + '(margined 630 t, VCG 2824 / 630 = 4.48254 m, LCG 27950 / 630 = 44.36508 m, margin 70 t against 700 t) and the invented '
        + 'semisubmersible budget (22,000 t, VCG 579310 / 22000 = 26.33227 m, LCG 0.3 m, margin 2,000 t to 24,000 t). Parity with '
        + 'digitalmodel naval_architecture.weight_control.rollup (d28bf023): 4 cases. No published weight budget is pinned.',
    },
    known_limits: [
      'Every item is a point mass at its centre; radii of gyration are not returned.',
      'Growth allowances are the user\'s, per status; the tool holds no default margin from any contract or code.',
      'It does not estimate any weight from main dimensions: an item left out of the list is missing from the total, so the total is low by its weight.',
      'A total TCG is reported with a warning but not carried into semisub_stability, which treats the unit as upright.',
      'One revision only; no weight trend between revisions.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'weight and CG budget', intro: 'roll up a weight and centre of gravity budget' },
    page: {
      summary: 'Total weight and centre of gravity of a list of items, with growth allowances by status (estimated, calculated, '
        + 'weighed), the share of each SWBS or SFI group and the margin against a displacement. The total passes to '
        + 'semisub_stability without retyping. It does not estimate a weight from main dimensions. Screening only.',
      basis: 'Moment balance by SWBS or SFI group, as implemented by digitalmodel',
      example: 'Roll up an invented semisubmersible: pontoons and columns 8,000 t and deck box 5,000 t (calculated), drilling package '
        + '3,000 t, quarters 1,500 t and piping 2,000 t (estimated), engines 1,200 t (weighed), with growth of 10 % and 0.3 m for estimated '
        + 'and 5 % and 0.1 m for calculated items, against 24,000 t. Then check its stability.',
    },
  },
};
