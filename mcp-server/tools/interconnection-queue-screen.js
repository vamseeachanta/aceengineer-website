'use strict';

// Interconnection queue screen: nearby queue entries, active MW, median queue-to-agreement duration, withdrawal share
// and a headroom flag, all from the queue records the caller supplies.
// Port of digitalmodel.economics.interconnection_queue_screen.interconnection_queue_screen (#8411, part of
// digitalmodel#8068):
//   selection = same iso, state or county equal to state_or_county (case ignored), same resource_type by default
//   withdrawal share of exited = withdrawn / (withdrawn + operational); of matched = withdrawn / matched
//   study duration = agreement_date - queue_date [days]; remaining headroom = headroom_mw - active MW of every
//   resource type in that ISO and place, withheld when a capacity is incomplete or a county match is ambiguous
// No queue data is held: queue_basis and retrieval_date read "not established" unless the caller names them.
const { RefusedInput } = require('./common');
const { atMost } = require('../limits');

const NOT_ESTABLISHED = 'not established';
const MAX_ENTRIES = 2000;
const DATE = '^\\d{4}-\\d\\d-\\d\\d$';
const SCREENING_NOTICE = 'Screening summary of the caller\'s own queue records. It is not a '
  + 'system impact study, a cost allocation or a queue position forecast.';

const REFERENCES = [
  'Selection, withdrawal share, queue-to-agreement duration and headroom as defined in digitalmodel '
    + 'economics.interconnection_queue_screen (this screen\'s definitions, not a published queue statistic\'s)',
  'Queue records and headroom: caller supplied with their source and retrieval date (no ISO, RTO, FERC or LBNL data held)',
];

// Text lengths are checked in crossCheck, which keeps the listed schema short.
const MAX_TEXT = 80;
const text = { type: 'string' };
const date = { type: 'string', pattern: DATE }; // the pattern states YYYY-MM-DD
const mw = { type: 'number', minimum: 0, description: '[MW]' };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['iso', 'state_or_county', 'mw_requested', 'resource_type', 'queue_entries'],
  properties: {
    iso: text,
    state_or_county: text,
    mw_requested: { type: 'number', exclusiveMinimum: 0, maximum: 100000, description: '[MW]' },
    resource_type: text,
    queue_entries: {
      type: 'array',
      maxItems: MAX_ENTRIES,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['iso', 'state', 'resource_type', 'mw', 'status', 'queue_date'],
        properties: {
          iso: text,
          state: text,
          county: text,
          resource_type: text,
          mw,
          status: { enum: ['active', 'withdrawn', 'operational'] },
          queue_date: date,
          agreement_date: date,
          mw_complete: { type: 'boolean' },
        },
      },
    },
    same_resource_type_only: { type: 'boolean' },
    headroom_mw: mw,
    queue_basis: text,
    retrieval_date: date,
  },
};

// Days since 1970-01-01 of a YYYY-MM-DD text, or null when it is not a calendar date.
function dayNumber(value) {
  const [y, m, d] = value.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== m - 1 || back.getUTCDate() !== d) return null;
  return t / 86400000;
}

function crossCheck(a) {
  for (const key of ['iso', 'state_or_county', 'resource_type', 'queue_basis']) {
    if (a[key] !== undefined && !a[key].trim()) return `${key}: must be non-empty text`;
    const most = key === 'queue_basis' ? 300 : MAX_TEXT;
    if (a[key] !== undefined && a[key].length > most) return `${key}: at most ${most} characters`;
  }
  if (a.retrieval_date !== undefined && dayNumber(a.retrieval_date) === null) {
    return 'retrieval_date: must be a calendar date YYYY-MM-DD';
  }
  for (const [i, e] of a.queue_entries.entries()) {
    for (const key of ['iso', 'state', 'county', 'resource_type']) {
      if (e[key] !== undefined && !e[key].trim()) return `queue_entries.${i}.${key}: must be non-empty text`;
      if (e[key] !== undefined && e[key].length > MAX_TEXT) return `queue_entries.${i}.${key}: at most ${MAX_TEXT} characters`;
    }
    for (const key of ['queue_date', 'agreement_date']) {
      if (e[key] !== undefined && dayNumber(e[key]) === null) return `queue_entries.${i}.${key}: must be a calendar date YYYY-MM-DD`;
    }
    if (e.agreement_date !== undefined && dayNumber(e.agreement_date) < dayNumber(e.queue_date)) {
      return `queue_entries.${i}.agreement_date: ${e.agreement_date} is before its queue_date ${e.queue_date}`;
    }
  }
  return null;
}

function median(values) {
  const s = [...values].sort((x, y) => x - y);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// The schema and crossCheck have validated the records and optional headroom.
// Sum and subtract their decimal MW values at a common scale before converting
// back to Number. Rounding the total first can lose a small remainder entirely.
function activeCapacity(nearbyActive, matchedActive, headroom) {
  const parts = [headroom ?? 0, ...nearbyActive.map(e => e.mw)].map(value => {
    const [mantissa, exponent] = value.toExponential().split('e');
    const digits = mantissa.replace('.', '');
    return { digits, places: digits.length - 1 - Number(exponent) };
  });
  const scale = Math.max(0, ...parts.map(p => p.places));
  const [capacity, ...ratings] = parts.map(p => BigInt(p.digits) * 10n ** BigInt(scale - p.places));
  const selected = new Set(matchedActive);
  let all = 0n;
  let matched = 0n;
  for (const [i, record] of nearbyActive.entries()) {
    all += ratings[i];
    if (selected.has(record)) matched += ratings[i];
  }
  const toMw = value => Number(`${value}e-${scale}`);
  const activeMwAnyType = toMw(all);
  if (!Number.isFinite(activeMwAnyType)) throw new RefusedInput('queue_entries: the active MW total is not finite');
  return { activeMw: toMw(matched), activeMwAnyType, difference: headroom === null ? null : toMw(capacity - all) };
}

// Accepts the server's validated inputSchema object after crossCheck.
function compute(a) {
  const lower = v => (v === undefined ? null : v.trim().toLowerCase());
  const region = lower(a.iso);
  const place = lower(a.state_or_county);
  const kind = lower(a.resource_type);
  const sameType = a.same_resource_type_only ?? true;
  const nearby = a.queue_entries.filter(e => lower(e.iso) === region && (lower(e.state) === place || lower(e.county) === place));
  const matched = sameType ? nearby.filter(e => lower(e.resource_type) === kind) : nearby;
  const withdrawn = matched.filter(e => e.status === 'withdrawn').length;
  const exited = withdrawn + matched.filter(e => e.status === 'operational').length;
  const active = matched.filter(e => e.status === 'active');
  const durations = matched.filter(e => e.agreement_date !== undefined)
    .map(e => dayNumber(e.agreement_date) - dayNumber(e.queue_date)).sort((x, y) => x - y);

  // Headroom counts every active request in the same ISO and place, whatever its resource type.
  const nearbyActive = nearby.filter(e => e.status === 'active');
  const headroom = a.headroom_mw ?? null;
  const { activeMw, activeMwAnyType, difference } = activeCapacity(nearbyActive, active, headroom);
  const incomplete = nearbyActive.some(e => e.mw_complete === false);
  // Count every county match, even when the state has the same name.
  const countyStates = [...new Set(nearby.filter(e => lower(e.county) === place).map(e => lower(e.state)))].sort();
  // A statewide selection already includes requests without a county.
  const missingCounty = countyStates.length > 0 && a.queue_entries.some(e => lower(e.iso) === region
    && countyStates.includes(lower(e.state)) && lower(e.state) !== place && e.status === 'active' && e.county === undefined);

  const warnings = [];
  if (!matched.length) warnings.push('no queue entry matches the ISO, place and resource type given');
  else if (!durations.length) warnings.push('no matched entry has an agreement_date: study duration is not established');
  if (durations.length > 0 && durations.length < 5) warnings.push(`median study duration rests on ${durations.length} entries`);
  if (incomplete) warnings.push('active MW across all resource types is incomplete because a component capacity is unknown');
  if (missingCounty) warnings.push('an active request in the same ISO and state has no county and may affect headroom');
  if (countyStates.length > 1) {
    warnings.push(`the county name matches entries in ${countyStates.length} states (${countyStates.join(', ')}); the sample spans separate places`);
  }
  if (!a.queue_basis) warnings.push('queue_basis not given: the queue source is not established; cite the file and its retrieval date');

  let remaining = null;
  let flag;
  if (headroom === null) flag = `${NOT_ESTABLISHED}: no headroom_mw given`;
  else if (countyStates.length > 1) flag = `${NOT_ESTABLISHED}: county name in more than one state`;
  else if (missingCounty && matched.length) flag = `${NOT_ESTABLISHED}: missing county for an active request`;
  else if (!matched.length || incomplete) flag = `${NOT_ESTABLISHED}: ${!matched.length ? 'no matching entries' : 'incomplete active MW'}`;
  else {
    remaining = difference;
    flag = atMost(a.mw_requested, remaining) ? 'within headroom' : 'exceeds headroom';
  }

  return {
    result: {
      iso: a.iso.trim(),
      state_or_county: a.state_or_county.trim(),
      resource_type: a.resource_type.trim(),
      mw_requested: a.mw_requested,
      nearby_entries_any_type: nearby.length,
      active_mw_any_type: activeMwAnyType,
      matched_entries: matched.length,
      active_entries: active.length,
      active_mw: activeMw,
      withdrawn_entries: withdrawn,
      withdrawal_share_of_exited: exited ? withdrawn / exited : null,
      withdrawal_share_of_matched: matched.length ? withdrawn / matched.length : null,
      study_durations_days: durations,
      median_study_duration_days: durations.length ? median(durations) : null,
      headroom_mw: headroom,
      remaining_headroom_mw: remaining,
      headroom_flag: flag,
      queue_basis: a.queue_basis ? a.queue_basis.trim() : NOT_ESTABLISHED,
      retrieval_date: a.retrieval_date ?? NOT_ESTABLISHED,
    },
    method: 'Selection by ISO and state or county (case ignored), and by resource type unless same_resource_type_only is '
      + 'false; withdrawal share of exited entries = withdrawn / (withdrawn + operational); study duration = agreement_date '
      + '- queue_date in days, median over the entries that have both; remaining headroom = headroom_mw - active MW '
      + 'across all resource types in that ISO and place. MW totals and differences use decimal arithmetic. '
      + 'The request fits when mw_requested <= remaining headroom under the shared limit comparison. '
      + 'Headroom is not established without headroom_mw or a matching entry, with an incomplete active capacity '
      + '(mw_complete false), with an '
      + 'active request lacking a county in a county selection, or with a county name in more than one state. These are this screen\'s definitions, not a published '
      + 'statistic\'s. ' + SCREENING_NOTICE,
    references: [...REFERENCES],
    assumptions: [
      'Each record\'s status is the caller\'s mapping of the source queue status to active, withdrawn or operational.',
      'Every record and the headroom are the supplied values; none is held by the tool.',
    ],
    validity_range: [
      'Screening of a queue position; not a system impact study, a cost allocation or a queue position forecast.',
      `Up to ${MAX_ENTRIES} queue records per call.`,
    ],
    warnings,
  };
}

// Hand check of the digitalmodel #8068 engine test: queue to agreement 366 days (2020 is a leap year) and 730 days,
// median 548; one of the two exited entries withdrew (0.5); 500 MW headroom less 350 MW active leaves 150 MW.
const EXAMPLE = {
  iso: 'ISO-A',
  state_or_county: 'TX',
  mw_requested: 120,
  resource_type: 'solar',
  queue_entries: [
    { iso: 'ISO-A', state: 'TX', county: 'Alpha', resource_type: 'solar', mw: 100, status: 'operational',
      queue_date: '2020-01-01', agreement_date: '2021-01-01' },
    { iso: 'ISO-A', state: 'TX', county: 'Beta', resource_type: 'solar', mw: 200, status: 'active',
      queue_date: '2021-03-01', agreement_date: '2023-03-01' },
    { iso: 'ISO-A', state: 'TX', county: 'Alpha', resource_type: 'solar', mw: 50, status: 'withdrawn', queue_date: '2019-06-01' },
    { iso: 'ISO-A', state: 'TX', county: 'Alpha', resource_type: 'solar', mw: 150, status: 'active', queue_date: '2024-01-01' },
    { iso: 'ISO-A', state: 'TX', county: 'Alpha', resource_type: 'storage', mw: 80, status: 'withdrawn', queue_date: '2022-01-01' },
  ],
  headroom_mw: 500,
};

module.exports = {
  name: 'interconnection_queue_screen',
  title: 'Interconnection queue screen (study duration, withdrawals, headroom)',
  listTitle: 'Interconnection queue',
  description: 'Queue-to-agreement days, withdrawal share, headroom flag of your queue records; no data held.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.economics.interconnection_queue_screen.interconnection_queue_screen'],
  source: 'mcp-server/tools/interconnection-queue-screen.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The tool example (five invented ISO-A records in TX, solar, 500 MW headroom, 120 MW request), worked by hand: '
        + 'queue to agreement 366 days (2020 is a leap year) and 730 days, median (366 + 730) / 2 = 548 days; one of two '
        + 'exited solar entries withdrew, 0.5; active MW of every type 200 + 150 = 350 (the storage record is withdrawn), '
        + 'remaining headroom 500 - 350 = 150 MW, so 120 MW is within headroom. The parity cases use '
        + 'digitalmodel economics.interconnection_queue_screen at 46ec05b5. No published queue statistic is reproduced.',
    },
    known_limits: [
      'Every record, its status mapping and the headroom are the caller\'s; no ISO, RTO, FERC or LBNL data is held.',
      'Headroom subtracts the reported active MW of every type in the place; a hybrid whose second capacity is unknown (mw_complete false) leaves it not established.',
      'County selection is by name: a missing county on an active request, or a name in two states, leaves headroom not established.',
      'Study duration is agreement date less queue date; requests still pending have no agreement date and do not enter the median, '
        + 'so it can be biased either way: one agreement after 1,096 days with ten pending gives 1,096 days, and 365 days if those ten later agree after 365 days each.',
    ],
  },
  catalog: {
    label: { text: 'interconnection queue study duration, withdrawals and headroom', intro: 'screen a grid connection request against the queue' },
    page: {
      summary: 'Selects the queue records the caller supplies in one ISO and one state or county, and gives the number '
        + 'and active MW of nearby entries, the median days from queue entry to agreement, the share of exited entries '
        + 'that withdrew and a flag for whether the requested MW fits the caller\'s headroom.',
      basis: 'counts, a median and a headroom difference over the caller\'s records, as ported by digitalmodel',
      example: 'A 120 MW solar request in ISO-A, Texas. The caller has five queue records in the state and a 500 MW '
        + 'headroom from its own study. How long did nearby solar projects take to reach an agreement, how many withdrew, '
        + 'and does the request fit the headroom?',
    },
  },
};
