'use strict';

// Cases per 200,000 employee-hours (the US BLS incidence-rate convention behind TRIR and LTIR), with optional
// quartiles of peer rates the user supplies. Port of worldenergydata.hse.incidence_rate.incidence_rate and
// worldenergydata.hse.peer_quartiles.peer_quartiles (vamseeachanta/aceengineer-website#913).

const BASE_HOURS = 200000; // BLS page last modified 2025-03-10: 100 employees x 40 h/week x 50 weeks/year
const MIN_PEERS = 10; // peer_quartiles._MIN_CELL_SIZE (worldenergydata #425)
const MAX_PEERS = 10000;
const BLS_URL = 'https://www.bls.gov/iif/overview/compute-nonfatal-incidence-rates.htm';

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['incident_count', 'hours_worked'],
  properties: {
    incident_count: {
      type: 'integer', minimum: 0, maximum: 1000000000,
      description: 'Cases the user chose to count (for example recordables) [count]',
    },
    hours_worked: {
      type: 'number', exclusiveMinimum: 0, maximum: 1e12,
      description: 'Actual employee-hours of the same people and period, no paid leave [h]',
    },
    peer_rates: {
      type: 'array', minItems: MIN_PEERS, maxItems: MAX_PEERS,
      items: { type: 'number', minimum: 0, maximum: 1000000, description: 'Peer rate [cases/200000 h]' },
      description: 'Rates of a peer group, at least 10, for quartiles [cases/200000 h]',
    },
  },
};

/** incidence_rate: N x 200,000 / EH. N x 200,000 is exact below 2^53, so the quotient is rounded once, as in Python. */
function incidenceRate(count, hours) {
  return (count * BASE_HOURS) / hours;
}

/** peer_quartiles: inclusive linear interpolation at zero-based rank (n - 1) p of the sorted rates. */
function peerQuartiles(rates) {
  const values = [...rates].sort((a, b) => a - b);
  const quantile = p => {
    const rank = (values.length - 1) * p;
    const lower = Math.trunc(rank);
    const fraction = rank - lower;
    return values[lower] + fraction * (values[lower + 1] - values[lower]);
  };
  return { q1: quantile(0.25), median: quantile(0.5), q3: quantile(0.75) };
}

function position(rate, q) {
  if (rate <= q.q1) return 'at or below q1';
  if (rate <= q.median) return 'between q1 and the median';
  if (rate <= q.q3) return 'between the median and q3';
  return 'above q3';
}

const grouped = x => x.toLocaleString('en-US', { maximumFractionDigits: 6 });

/**
 * The rate as shown in the formula: 5 significant digits, or more when 5 would put the shown value on the other
 * side of a peer quartile than the rate itself. 17 significant digits reproduce any binary64 value exactly.
 */
function shownRate(rate, quartiles) {
  for (let digits = 5; ; digits += 1) {
    const text = rate.toLocaleString('en-US', { maximumSignificantDigits: digits });
    if (digits >= 17 || quartiles === null) return text;
    if (position(Number(text.replace(/,/g, '')), quartiles) === position(rate, quartiles)) return text;
  }
}

function compute(args) {
  const count = args.incident_count;
  const hours = args.hours_worked;
  const rate = incidenceRate(count, hours);
  const quartiles = args.peer_rates === undefined ? null : peerQuartiles(args.peer_rates);
  const warnings = [];
  if (hours < BASE_HOURS) {
    warnings.push(`${grouped(hours)} h is less than the 200,000 h base: one case moves the rate by `
      + `${grouped(BASE_HOURS / hours)}, so the rate of a small group is a noisy measure.`);
  }
  return {
    result: {
      rate_per_200000_hours: rate,
      formula: `${grouped(count)} x 200,000 / ${grouped(hours)} = ${shownRate(rate, quartiles)}`,
      base_hours: BASE_HOURS,
      incident_count: count,
      hours_worked: hours,
      peer_quartiles: quartiles,
      peer_position: quartiles === null ? null : position(rate, quartiles),
    },
    method: 'Incidence rate = N x 200,000 / EH: N the cases counted, EH the employee-hours actually worked by the same '
      + 'people in the same period, 200,000 the hours of 100 full-time employees in a year (BLS). Peer quartiles: '
      + 'inclusive linear interpolation at zero-based rank (n - 1) p of the sorted peer rates, p = 0.25, 0.5 and 0.75.',
    references: [
      `BLS, How To Compute Your Firm's Incidence Rate for Safety Management, Last Modified Date March 10, 2025, `
        + `formula and the ABC Company example, ${BLS_URL} (US Government work, public domain)`,
      'Cal/OSHA, Brief Guide to Recordkeeping Requirements, p. 5, "Calculating Injury and Illness '
        + 'Incidence Rates", https://www.dir.ca.gov/dosh/dosh_publications/RecKeepOverview.pdf',
    ],
    assumptions: [
      'The user classifies the cases (for example OSHA recordable, or days away, restricted or transferred) and gives '
        + 'the hours of the same people and period.',
      'No data are bundled: every number is the user\'s own; peer rates are anonymous and in the same unit and period.',
    ],
    validity_range: [
      'The tool gives no acceptance threshold or compliance verdict.',
      'To combine groups, add their cases and their hours first and compute one rate; never average the rates.',
      `Quartiles need at least ${MIN_PEERS} peer rates; tool limits are at most 1,000,000,000 cases, 1e12 h and `
        + `${grouped(MAX_PEERS)} peer rates.`,
    ],
    warnings,
  };
}

const EXAMPLE = { incident_count: 3, hours_worked: 412000 };

module.exports = {
  name: 'safety_incidence_rate',
  title: 'Safety incidence rate (cases per 200,000 hours)',
  description: 'Cases per 200,000 employee-hours (BLS, TRIR/LTIR basis) with optional peer quartiles. No verdict.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks: [],
  portedFrom: [
    'worldenergydata.hse.incidence_rate.incidence_rate',
    'worldenergydata.hse.peer_quartiles.peer_quartiles',
  ],
  portedPackage: 'worldenergydata',
  source: 'mcp-server/tools/safety-incidence-rate.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'published example',
      comparator: 'BLS worked example (ABC Company, page last modified March 10, 2025, read 1 Jan 2027): '
        + '(7 x 200,000) / 400,000 = 3.5 for all cases and (3 x 200,000) / 400,000 = 1.5 for the cases with days away, '
        + 'restriction or transfer; the tool gives 3.5 and 1.5 exactly (mcp-tool-safety-incidence-rate.test.js). '
        + 'Closed form of the BLS formula: 3 x 200,000 / 412,000 = 1.4563, 3 x 200,000 / 1,200,000 = 0.5 '
        + 'and 0 x 200,000 / 100,000 = 0, the golden cases of the issue checked against the worldenergydata engine; '
        + 'quartiles of the rates 0 to 9 at ranks 2.25, 4.5 and 6.75 (worldenergydata hand case). '
        + 'Parity with worldenergydata hse.incidence_rate and hse.peer_quartiles.',
    },
    known_limits: [
      'The user classifies the cases; the tool cannot check that they are recordable or that the hours match.',
      'No acceptance threshold or compliance verdict is given.',
      'Rates of small groups are noisy: one case in fewer than 200,000 h moves the rate by more than 1.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'safety incidence rate', intro: 'compute a safety incidence rate per 200,000 hours' },
    page: {
      summary: 'Cases per 200,000 employee-hours, the US BLS incidence-rate method behind TRIR and LTIR, with the '
        + 'formula and, when peer rates are given, their quartiles and where the rate falls.',
      basis: 'BLS incidence-rate formula, page last modified March 10, 2025',
      example: 'A crew had 3 recordable cases in 412,000 hours worked. What is its incidence rate by the BLS method?',
    },
  },
};
