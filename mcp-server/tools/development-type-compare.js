'use strict';

// Two to four development cases side by side on after-tax value: NPV, break-even price, the difference from the
// first case split by cost line, and the break-even recovery factor and uptime against the first case.
// Port of worldenergydata.economics.development_case_compare (compare_cases), aceengineer-website #829.
// Each case is valued with the same tax terms as after_tax_field_value (field_valuation, unchanged).

const { RefusedInput } = require('./common');
const { validate } = require('../validate');

const MAX_YEARS = 100;
const LINES = ['revenue', 'host', 'subsea', 'wells', 'opex', 'interventions', 'abandonment'];
const PROFILES = ['production_mmbbl', 'host_capex_usd_million', 'subsea_capex_usd_million', 'wells_capex_usd_million',
  'opex_usd_million', 'interventions_per_year', 'abandonment_usd_million'];
const ONE_TOLERANCE = 1e-12; // development_case_compare._ONE_TOLERANCE

// Only production_mmbbl sets minItems and maxItems: compute() refuses any other profile whose length differs from it.
const series = (unit, first = false) => ({
  type: 'array', ...(first ? { minItems: 1, maxItems: MAX_YEARS } : {}), description: `[${unit}]`,
  items: { type: 'number', minimum: 0 },
});

const caseSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['label', ...PROFILES.slice(0, 1), 'uptime', ...PROFILES.slice(1), 'intervention_cost_usd_million'],
  properties: {
    label: { type: 'string' }, // compute() refuses a blank or long label
    production_mmbbl: series('MMbbl', true),
    uptime: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: '[-]' },
    host_capex_usd_million: series('USD million'),
    subsea_capex_usd_million: series('USD million'),
    wells_capex_usd_million: series('USD million'),
    opex_usd_million: series('USD million'),
    interventions_per_year: series('count/yr'),
    intervention_cost_usd_million: { type: 'number', minimum: 0, description: '[USD million]' },
    abandonment_usd_million: series('USD million'),
  },
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['cases', 'price_usd_per_bbl', 'tax_rate_percent', 'expensed_fraction', 'amortisation_years', 'discount_rate_percent'],
  properties: {
    cases: { type: 'array', minItems: 2, maxItems: 4, items: caseSchema }, // the first case is the reference
    price_usd_per_bbl: { type: 'number', minimum: 0, description: '[USD/bbl]' },
    tax_rate_percent: { type: 'number', minimum: 0, maximum: 100, description: '[%]' },
    expensed_fraction: { type: 'number', minimum: 0, maximum: 1, description: 'of capex [-]' },
    amortisation_years: { type: 'integer', minimum: 1, maximum: MAX_YEARS, description: '[yr]' },
    discount_rate_percent: { type: 'number', minimum: 0, maximum: 100, description: '[%]' },
  },
};

/** field_valuation.tax_deductions, in the engine's order of operations. */
function taxDeductions(capex, fraction, years) {
  const out = capex.map(c => c * fraction);
  capex.forEach((c, i) => {
    const value = c * (1 - fraction);
    for (let k = 0; k < years; k++) out[Math.min(i + k, capex.length - 1)] += value / years;
  });
  return out;
}

/** field_valuation.mid_year_npv: flow i at i + 0.5 years. */
function midYearNpv(flows, rate) {
  return flows.reduce((s, c, i) => s + c / (1 + rate) ** (i + 0.5), 0);
}

/** development_case_compare._npv_of: after_tax_cash_flow(revenue, opex + interventions, host + subsea + wells, abandonment). */
function npvOf(lines, rate, terms) {
  const capex = lines.host.map((h, i) => h + lines.subsea[i] + lines.wells[i]);
  const opex = lines.opex.map((o, i) => o + lines.interventions[i]);
  const deductions = taxDeductions(capex, terms.expensed_fraction, terms.amortisation_years);
  const net = lines.revenue.map((r, i) => {
    const tax = terms.tax_rate * (r - opex[i] - lines.abandonment[i] - deductions[i]);
    return r - opex[i] - capex[i] - lines.abandonment[i] - tax;
  });
  return midYearNpv(net, rate);
}

// Direct calls take the finite numbers in inputSchema after any server text conversion.
function compute(args) {
  const invalid = validate(inputSchema, args);
  if (invalid) throw new RefusedInput(invalid);
  const rate = args.discount_rate_percent / 100;
  const taxRate = args.tax_rate_percent / 100;
  const terms = { tax_rate: taxRate, expensed_fraction: args.expensed_fraction, amortisation_years: args.amortisation_years };
  const names = new Set();
  const results = [];
  let first = null;
  for (const c of args.cases) {
    const n = c.production_mmbbl.length;
    // The schema walks arrays with forEach, which skips holes in direct JS calls.
    const wrong = PROFILES.filter(k => c[k].length !== n || c[k].includes(undefined));
    if (wrong.length) {
      throw new RefusedInput(`${c.label}: ${wrong.join(', ')}: give one value per year, ${n} as in production_mmbbl`);
    }
    if (!c.label.trim() || c.label.length > 60) throw new RefusedInput('cases: each label must be 1 to 60 characters, not blank');
    if (names.has(c.label)) throw new RefusedInput(`cases: each case needs its own label, got "${c.label}" twice`);
    names.add(c.label);
    const lines = {
      revenue: c.production_mmbbl.map(q => args.price_usd_per_bbl * q * c.uptime),
      host: c.host_capex_usd_million,
      subsea: c.subsea_capex_usd_million,
      wells: c.wells_capex_usd_million,
      opex: c.opex_usd_million,
      interventions: c.interventions_per_year.map(k => k * c.intervention_cost_usd_million),
      abandonment: c.abandonment_usd_million,
    };
    const zero = Array(n).fill(0);
    const part = Object.fromEntries(LINES.map(line => [line,
      npvOf({ ...Object.fromEntries(LINES.map(l => [l, zero])), [line]: lines[line] }, rate, terms)]));
    const revenue = part.revenue;
    // Sum costs directly so even a very large quoted price cannot erase them.
    const rest = LINES.filter(l => l !== 'revenue').reduce((s, l) => s + part[l], 0);
    const npv = revenue + rest;
    if (!first) first = { part, npv };
    const unitRevenue = midYearNpv(c.production_mmbbl, rate) * c.uptime * (1 - taxRate);
    const price = unitRevenue && rest <= 0 ? -rest / unitRevenue + 0 : null;
    let recovery = null;
    let uptime = null;
    if (revenue && results.length === 0) {
      recovery = 1; // the first case matches itself exactly
      uptime = c.uptime;
    } else if (revenue && first.npv >= rest) {
      recovery = (first.npv - rest) / revenue;
      const full = recovery * c.uptime;
      if (Math.abs(full - 1) <= ONE_TOLERANCE) {
        recovery = 1 / c.uptime;
        uptime = 1;
      } else if (full > 0 && full < 1) {
        uptime = full;
      }
    }
    results.push({
      label: c.label,
      npv_usd_million: npv,
      break_even_price_usd_per_bbl: price,
      difference_by_line: Object.fromEntries(LINES.map(l => [`${l}_delta_usd_million`, part[l] - first.part[l]])),
      break_even_recovery_factor: recovery,
      break_even_uptime: uptime,
    });
  }
  const numbers = results.flatMap(r => [r.npv_usd_million, r.break_even_price_usd_per_bbl, r.break_even_recovery_factor,
    ...Object.values(r.difference_by_line)]).filter(v => v !== null);
  if (!numbers.every(Number.isFinite)) {
    throw new RefusedInput('the net present value falls outside the numeric range of this screen');
  }
  const warnings = [
    'Losses lower tax in the year they arise (negative tax): this assumes other taxable income in the same country. '
      + 'Loss carry-forward is not offered, because the engine has none.',
    'No case is ranked or recommended: the tool compares the user\'s own numbers only. The first case is the reference.',
  ];
  results.forEach(r => {
    if (r.break_even_price_usd_per_bbl === null) {
      warnings.push(`${r.label}: no break-even price is given: the case has no discounted production or its after-tax costs are not positive.`);
    }
    if (r !== results[0] && r.break_even_recovery_factor === null) {
      warnings.push(`${r.label}: no break-even recovery factor is given: no scale of its production makes it worth what ${results[0].label} is worth.`);
    }
    if (r !== results[0] && r.break_even_recovery_factor !== null && r.break_even_uptime === null) {
      warnings.push(`${r.label}: no break-even uptime is given: matching ${results[0].label} needs an uptime outside (0, 1].`);
    }
  });
  return {
    result: { cases: results },
    method: 'Per case: revenue = price x production x uptime; opex = operating cost + interventions per year x cost of one '
      + 'intervention; capex = host + subsea + wells, all with the same tax terms as after_tax_field_value (expensed share '
      + 'at once, the rest straight-line; losses lower tax at once). Tax is linear in each line, so the mid-year NPV is a '
      + 'sum of one after-tax term per line, and the difference from the first case splits over the lines exactly. '
      + 'Break-even price = after-tax costs / discounted after-tax production. Break-even recovery factor = factor on the '
      + 'case production at which its NPV equals the first case NPV; break-even uptime = that factor x the case uptime, '
      + 'given only inside (0, 1].',
    references: ['worldenergydata.economics.development_case_compare (compare_cases), on worldenergydata.economics.field_valuation '
      + '(tax_deductions, after_tax_cash_flow, mid_year_npv)'],
    assumptions: [
      'All money in USD million of the owner\'s net share, as entered; no royalty, inflation or financing is added.',
      'Flows are annual and taken at mid-year from the valuation date. One flat price for every case and year.',
      `Tax ${args.tax_rate_percent} % on one income tax; ${args.expensed_fraction * 100} % of capex deducted at once, `
        + `the rest over ${args.amortisation_years} years.`,
      'Recovery and uptime scale the whole production profile; costs stay fixed.',
    ],
    validity_range: [
      'A screening comparison on the user\'s own numbers (class 5 to 4); it is not investment advice and selects no concept.',
      `Two to four cases, at most ${MAX_YEARS} years each.`,
    ],
    warnings,
  };
}

// Invented cases. A is the after_tax_field_value example with its capex split over host, subsea and wells;
// B has a host 40 dearer, 10 % more recovery and opex 2 lower a year.
const EXAMPLE = {
  cases: [
    {
      label: 'A', production_mmbbl: [0, 2, 1.5, 1, 0.5], uptime: 1,
      host_capex_usd_million: [100, 0, 0, 0, 0], subsea_capex_usd_million: [30, 0, 0, 0, 0],
      wells_capex_usd_million: [20, 0, 0, 0, 0], opex_usd_million: [0, 20, 18, 16, 14],
      interventions_per_year: [0, 0, 0, 0, 0], intervention_cost_usd_million: 0, abandonment_usd_million: [0, 0, 0, 0, 10],
    },
    {
      label: 'B', production_mmbbl: [0, 2.2, 1.65, 1.1, 0.55], uptime: 1,
      host_capex_usd_million: [140, 0, 0, 0, 0], subsea_capex_usd_million: [30, 0, 0, 0, 0],
      wells_capex_usd_million: [20, 0, 0, 0, 0], opex_usd_million: [0, 18, 16, 14, 12],
      interventions_per_year: [0, 0, 0, 0, 0], intervention_cost_usd_million: 0, abandonment_usd_million: [0, 0, 0, 0, 10],
    },
  ],
  price_usd_per_bbl: 70,
  tax_rate_percent: 21,
  expensed_fraction: 0.85,
  amortisation_years: 5,
  discount_rate_percent: 10,
};

module.exports = {
  name: 'development_type_compare',
  title: 'Development type compare',
  description: 'Two to four development cases side by side: after-tax NPV, break-even price, difference by line. Not investment advice.',
  listDescription: '2 to 4 development cases: after-tax NPV, break-even, split by line. Not investment advice.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks: [],
  portedFrom: ['worldenergydata.economics.development_case_compare.compare_cases'],
  portedPackage: 'worldenergydata',
  source: 'mcp-server/tools/development-type-compare.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand check of the tool example: case A equals the after_tax_field_value example, NPV 58.815 USD million '
        + 'at 10 %; B: NPV 55.146, revenue line +21.885 (0.79 x the mid-year value of 14, 10.5, 7, 3.5), host line -30.329, '
        + 'opex line +4.775; the lines sum to the NPV difference. No published worked example is pinned.',
    },
    known_limits: [
      'Losses lower tax in the year they arise; there is no loss carry-forward, ring fence, royalty or production sharing.',
      'One flat price. Recovery and uptime scale the whole production profile; costs stay fixed.',
      'No ranking, concept selection or list of what each development type usually changes is given.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'development type compare', intro: 'compare development cases after tax' },
    page: {
      summary: 'Two to four development cases of one field side by side: after-tax NPV, break-even price, the difference '
        + 'from the first case split over revenue, host, subsea, wells, opex, interventions and abandonment, and the '
        + 'recovery factor and uptime at which each case is worth what the first is worth.',
      basis: 'worldenergydata development case comparison on the field valuation engine: one income tax, capex expensed in part and amortised straight-line, mid-year discounting',
      example: 'Invented case A spends 100 on the host, 30 on subsea and 20 on wells in year 0 (USD million), then produces '
        + '2, 1.5, 1 and 0.5 MMbbl at full uptime with opex of 20, 18, 16 and 14 and abandonment of 10 in the last year. Case B '
        + 'has a host of 140, production of 2.2, 1.65, 1.1 and 0.55 MMbbl and opex of 18, 16, 14 and 12. At 70 USD/bbl, 21 % '
        + 'tax, a fraction of 0.85 of capex expensed at once and the rest amortised over 5 years, what is the after-tax NPV '
        + 'of each case at 10 % a year, and which lines make the difference?',
    },
  },
};
