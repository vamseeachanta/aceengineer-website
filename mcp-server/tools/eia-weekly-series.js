'use strict';

// One EIA weekly series (US crude and product stocks, refinery runs, supply, natural gas storage) between two
// dates. Port of worldenergydata.eia.weekly_series.mcp_tool and weekly_series (issue #923, worldenergydata #2384).
// The two tables in ../data are byte copies of the worldenergydata snapshot data/modules/eia/weekly/, pinned by
// the sha256 and row count in eia_weekly_series.json. Nothing is downloaded at run time, and a missing or altered
// table raises. The engine states the snapshot age in days from the system date; no tool in this server reads
// the clock, so this tool states the release and retrieval dates and the last week on file instead.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { RefusedInput } = require('./common');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DATE_COLUMN = 'week_ending';
const MAX_WEEKS = 530; // just over ten years, as in the engine
const DAY_MS = 86400000;
const ISO_DAY = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const ENGINE_URL = 'https://github.com/vamseeachanta/worldenergydata/blob/main/packages/worldenergydata-eia/src/worldenergydata/eia/weekly_series.py';

const STOCK = 'Thousand Barrels';
const RATE = 'Thousand Barrels per Day';
const BCF = 'Billion Cubic Feet';

// feed -> series id -> [EIA series name, EIA unit], as the engine's SERIES lists them (bulk files of 16 and
// 17 December 2026). The column order of each table follows this order; the loader checks it.
const SERIES = {
  petroleum_weekly: {
    WCESTUS1: ['U.S. Ending Stocks excluding SPR of Crude Oil, Weekly', STOCK],
    WCSSTUS1: ['U.S. Ending Stocks of Crude Oil in SPR, Weekly', STOCK],
    W_EPC0_SAX_YCUOK_MBBL: ['Cushing, OK Ending Stocks excluding SPR of Crude Oil, Weekly', STOCK],
    WCESTP31: ['Gulf Coast (PADD 3) Ending Stocks excluding SPR of Crude Oil, Weekly', STOCK],
    WGTSTUS1: ['U.S. Ending Stocks of Total Gasoline, Weekly', STOCK],
    WDISTUS1: ['U.S. Ending Stocks of Distillate Fuel Oil, Weekly', STOCK],
    WKJSTUS1: ['U.S. Ending Stocks of Kerosene-Type Jet Fuel, Weekly', STOCK],
    WRESTUS1: ['U.S. Ending Stocks of Residual Fuel Oil, Weekly', STOCK],
    // EIA's name holds only from the week ending 2015-01-02; DEFINITION_CHANGES gives the earlier definition.
    WPRSTUS1: ['U.S. Propane and Propylene Ending Stocks Excluding Propylene at Terminal, Weekly', STOCK],
    WTTSTUS1: ['U.S. Ending Stocks of Crude Oil and Petroleum Products, Weekly', STOCK],
    WCRFPUS2: ['U.S. Field Production of Crude Oil, Weekly', RATE],
    WCRRIUS2: ['U.S. Refiner Net Input of Crude Oil, Weekly', RATE],
    WGIRIUS2: ['U.S. Gross Inputs into Refineries, Weekly', RATE],
    WPULEUS3: ['U.S. Percent Utilization of Refinery Operable Capacity, Weekly', 'Percent'],
    WGFRPUS2: ['U.S. Refiner and Blender Adjusted Net Production of Finished Motor Gasoline, Weekly', RATE],
    WDIRPUS2: ['U.S. Refiner and Blender Net Production of Distillate Fuel Oil, Weekly', RATE],
    WCRIMUS2: ['U.S. Imports of Crude Oil, Weekly', RATE],
    WCREXUS2: ['U.S. Exports of Crude Oil, Weekly', RATE],
    WTTNTUS2: ['U.S. Net Imports of Crude Oil and Petroleum Products, Weekly', RATE],
    WRPUPUS2: ['U.S. Product Supplied of Petroleum Products, Weekly', RATE],
    WGFUPUS2: ['U.S. Product Supplied of Finished Motor Gasoline, Weekly', RATE],
    WDIUPUS2: ['U.S. Product Supplied of Distillate Fuel Oil, Weekly', RATE],
    WKJUPUS2: ['U.S. Product Supplied of Kerosene-Type Jet Fuel, Weekly', RATE],
  },
  gas_storage_weekly: Object.fromEntries([
    ['SWO_R48', 'Lower 48 States'],
    ['SWO_R31', 'East Region'],
    ['SWO_R32', 'Midwest Region'],
    ['SWO_R33', 'South Central Region'],
    ['SSO_R33', 'Salt Region'],
    ['SNO_R33', 'Nonsalt Region'],
    ['SWO_R34', 'Mountain Region'],
    ['SWO_R35', 'Pacific Region'],
  ].map(([code, region]) => [`NW2_EPG0_${code}_BCF`, [`Weekly ${region} Natural Gas Working Underground Storage, Weekly`, BCF]])),
};

// EIA's 2020-04-10 revision removed terminal propylene from propane stocks and totals back to 2015-01-02.
// Only propane has a separate inclusive history to confirm the basis of the earlier observations.
const PROPANE_NOTE_URL = 'https://www.eia.gov/dnav/pet/pet_sum_sndw_a_epllpz_sae_mbbl_w.htm';
const TOTAL_STOCK_NOTE_URL = 'https://www.eia.gov/dnav/pet/pet_stoc_wstk_dcu_nus_w.htm';
const DEFINITION_CHANGES = {
  WPRSTUS1: {
    from_week_ending: '2015-01-02',
    before: 'Propane and propylene stocks including propylene held at terminals (EIA did not remove terminal '
      + 'propylene before the week ending 2015-01-02; these weeks equal EIA series W_EPLLPZ_SAE_NUS_MBBL)',
    after: 'Propane and propylene stocks excluding propylene held at terminals (EIA removed terminal propylene '
      + 'back to the week ending 2015-01-02)',
    beforeWarning: 'These weeks are before 2015-01-02: they include propylene held at terminals, '
      + 'although the EIA series name says excluding; see inventory_definitions.',
    crossing: 'The range crosses EIA\'s change of definition at the week ending 2015-01-02: earlier weeks include '
      + 'propylene held at terminals, later weeks exclude it, so the change between 2014-12-26 and 2015-01-02 is not '
      + 'a change in stocks alone. On 2015-01-02 EIA\'s inclusive series W_EPLLPZ_SAE_NUS_MBBL gives 75650 and this '
      + 'series 72005 thousand barrels, a difference of 3645. Compare weeks on one side of the change, or use the inclusive series.',
    reference: `U.S. Energy Information Administration, Weekly Supply Estimates, stocks of propane/propylene, note on propylene held at terminals, ${PROPANE_NOTE_URL}`,
  },
  WTTSTUS1: {
    from_week_ending: '2015-01-02',
    before: 'U.S. crude oil and petroleum product stocks including propylene held at terminals '
      + "(assumed from the start date of EIA's revision)",
    after: 'U.S. crude oil and petroleum product stocks excluding propylene held at terminals',
    beforeWarning: 'WTTSTUS1 totals before 2015-01-02 are assumed to include propylene held at terminals.',
    crossing: "The range crosses EIA's change to WTTSTUS1 on 2015-01-02. Earlier totals are assumed to include "
      + 'propylene held at terminals. EIA excludes it from that week on. Compare changes within each period.',
    reference: `U.S. Energy Information Administration, U.S. Stocks of Crude Oil and Petroleum Products, note on propylene held at terminals, ${TOTAL_STOCK_NOTE_URL}`,
  },
};

// EIA confirms a change to commercial crude reporting, but does not attribute this total-stock outlier to it.
const TOTAL_STOCK_WEEK = '2016-09-30';
const TOTAL_STOCK_WARNING = `WTTSTUS1 for the week ending ${TOTAL_STOCK_WEEK} may use a different basis from adjacent weeks. `
  + 'The assumed cause is a change in how EIA counted crude oil lease stocks. Avoid interpreting either weekly '
  + 'difference as a stock draw or build alone.';

// The inventory definition of each period of the returned weeks, oldest first.
function definitionPeriods(series, name, rows) {
  const change = DEFINITION_CHANGES[series];
  const span = (list, definition) => ({
    first_week_ending: list[0].week_ending, last_week_ending: list[list.length - 1].week_ending, definition,
  });
  if (!change) return [span(rows, name)];
  const before = rows.filter(r => r.week_ending < change.from_week_ending);
  const after = rows.filter(r => r.week_ending >= change.from_week_ending);
  return [...(before.length ? [span(before, change.before)] : []), ...(after.length ? [span(after, change.after)] : [])];
}

let cached = null;

const sha256 = text => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const dayNumber = iso => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;
const isoOf = n => new Date(n * DAY_MS).toISOString().slice(0, 10);

function loadSnapshot() {
  if (cached) return cached;
  const sidecar = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'eia_weekly_series.json'), 'utf8'));
  const values = {};
  for (const [feed, listed] of Object.entries(SERIES)) {
    const entry = sidecar.feeds[feed];
    // Undo a CRLF checkout so the hash holds on every platform.
    const text = fs.readFileSync(path.join(DATA_DIR, entry.csv), 'utf8').replace(/\r\n/g, '\n');
    if (sha256(text) !== entry.csv_sha256) throw new Error(`${entry.csv} does not match its recorded sha256`);
    const [header, ...lines] = text.trimEnd().split('\n');
    const columns = header.split(',');
    if (lines.length !== entry.rows || columns.join(',') !== [DATE_COLUMN, ...Object.keys(listed)].join(',')) {
      throw new Error(`${entry.csv} rows or columns differ from eia_weekly_series.json`);
    }
    const table = Object.fromEntries(Object.keys(listed).map(id => [id, new Map()]));
    for (const line of lines) {
      const cells = line.split(',');
      if (cells.length !== columns.length || !ISO_DAY.test(cells[0])) throw new Error(`invalid row in ${entry.csv}`);
      const day = dayNumber(cells[0]);
      columns.slice(1).forEach((id, i) => {
        const cell = cells[i + 1];
        if (cell === '') return;
        const value = Number(cell);
        if (!Number.isFinite(value) || !/^-?\d+(\.\d+)?$/.test(cell)) throw new Error(`invalid value in ${entry.csv}`);
        table[id].set(day, value);
      });
    }
    for (const [id, weeks] of Object.entries(table)) {
      if (!weeks.size) throw new Error(`${entry.csv} column ${id} has no values`);
    }
    values[feed] = table;
  }
  cached = { values, sidecar };
  return cached;
}

function isoDay(field, text) {
  const n = dayNumber(text);
  if (!Number.isFinite(n) || isoOf(n) !== text) throw new RefusedInput(`${field}: ${JSON.stringify(text)} is not a calendar date`);
  return n;
}

// start_date and end_date share one schema, so the discovery listing states it once.
const dateField = () => ({
  type: 'string',
  maxLength: 10,
  pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$',
  description: `Day, inclusive; end at most ${MAX_WEEKS} weeks after start`,
});

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['feed', 'series', 'start_date', 'end_date'],
  properties: {
    feed: {
      type: 'string',
      enum: Object.keys(SERIES),
      description: 'EIA feed',
    },
    series: {
      type: 'string',
      enum: Object.values(SERIES).flatMap(Object.keys),
      description: 'EIA series id; the result gives its name and unit',
    },
    start_date: dateField(),
    end_date: dateField(),
  },
};

// The server validates the four strings against inputSchema. Check feed membership before parsing
// calendar dates here. The engine parses dates first. Both use the same bounds and week stepping.
function compute(args) {
  const { values, sidecar } = loadSnapshot();
  const { feed, series } = args;
  if (!Object.prototype.hasOwnProperty.call(SERIES[feed], series)) {
    throw new RefusedInput(`series: ${series} is not held for ${feed}; held: ${Object.keys(SERIES[feed]).join(', ')}`);
  }
  const start = isoDay('start_date', args.start_date);
  const end = isoDay('end_date', args.end_date);
  const held = values[feed][series];
  const days = [...held.keys()];
  const first = Math.min(...days);
  const last = Math.max(...days);
  const covered = { first_week_ending: isoOf(first), last_week_ending: isoOf(last) };
  const span = `${covered.first_week_ending} to ${covered.last_week_ending}`;
  if (end < start) throw new RefusedInput('end_date: end_date is before start_date');
  for (const [field, day] of [['start_date', start], ['end_date', end]]) {
    if (day < first || day > last) {
      throw new RefusedInput(`${field}: ${field} ${isoOf(day)} is outside the weeks held for ${series}: ${span}`);
    }
  }
  if (end - start > MAX_WEEKS * 7) throw new RefusedInput(`end_date: range is longer than ${MAX_WEEKS} weeks`);
  // Week-ending days step back from the last one in whole weeks.
  const rows = [];
  const gaps = [];
  for (let day = last - Math.floor((last - start) / 7) * 7; day <= end; day += 7) {
    if (held.has(day)) rows.push({ week_ending: isoOf(day), value: held.get(day) });
    else gaps.push(isoOf(day));
  }
  if (!rows.length) throw new RefusedInput(`end_date: the range holds no published week; ${series} covers ${span}`);

  const [name, unit] = SERIES[feed][series];
  const entry = sidecar.feeds[feed];
  const lastOnFile = entry.last_week_ending;
  const warnings = [];
  if (rows[rows.length - 1].week_ending === lastOnFile) {
    warnings.push(`The range ends at the last week on file (${lastOnFile}), released ${entry.released_at.slice(0, 10)} and `
      + `retrieved ${entry.retrieved_at_utc.slice(0, 10)}. EIA publishes a new week each week and may revise recent weeks.`);
  }
  const includesStockBreak = series === 'WTTSTUS1' && args.start_date <= TOTAL_STOCK_WEEK && TOTAL_STOCK_WEEK <= args.end_date;
  if (includesStockBreak) warnings.push(TOTAL_STOCK_WARNING);
  const definitions = definitionPeriods(series, name, rows);
  const change = DEFINITION_CHANGES[series];
  if (change && rows[0].week_ending < change.from_week_ending) {
    warnings.push(definitions.length > 1 ? change.crossing : change.beforeWarning);
  }
  if (gaps.length) warnings.push(`${gaps.length} week(s) in the range have no published value; they are listed in weeks_without_value, not filled.`);
  return {
    result: {
      feed,
      series,
      series_name: name,
      unit,
      start_date: args.start_date,
      end_date: args.end_date,
      covered,
      n_weeks: rows.length,
      weeks: rows,
      weeks_without_value: gaps,
      inventory_definitions: definitions,
      source: {
        publisher: sidecar.source_authority,
        address: entry.source_url,
        release_date: entry.released_at,
        retrieved_utc: entry.retrieved_at_utc,
        last_week_on_file: lastOnFile,
        file_sha256: entry.source_sha256,
        csv_sha256: entry.csv_sha256,
        licence: sidecar.licence,
        licence_url: sidecar.licence_url,
      },
    },
    method: 'Rows are read from the pinned EIA snapshot without change. Week-ending days step back in whole weeks from the '
      + 'last week held for the series; each one inside the inclusive range is returned oldest first, or listed in '
      + 'weeks_without_value when EIA gives no value for it.',
    references: [
      `U.S. Energy Information Administration, bulk file ${entry.source_url}, series ${series} (${name}), released ${entry.released_at}`,
      `worldenergydata.eia.weekly_series (engine), ${ENGINE_URL}`,
      ...(change ? [change.reference] : []),
      ...(includesStockBreak ? ['EIA, change in commercial crude oil inventories, https://www.eia.gov/TODAYinenergy/detail.php?id=28292'] : []),
    ],
    assumptions: [
      'Values are as EIA published them on the release date, in EIA\'s unit; no unit conversion, smoothing or seasonal adjustment.',
      'A week with no published value is reported as missing, never interpolated.',
      'inventory_definitions distinguishes weeks before 2015-01-02 from later weeks for WPRSTUS1 and WTTSTUS1. '
        + 'Earlier totals are assumed to include propylene held at terminals. Other series use the EIA name. '
        + 'A consistent definition is assumed where the history has not been checked. See warnings before comparing weeks.',
    ],
    validity_range: [
      `${series} covers ${span} in the snapshot retrieved ${entry.retrieved_at_utc.slice(0, 10)}. Dates outside it are refused; nothing is forecast.`,
      'EIA may revise earlier weeks after the release date; the snapshot is not updated at call time.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'eia_weekly_series',
  title: 'EIA weekly US petroleum and gas storage series',
  description: 'One EIA weekly series as published: US petroleum stocks, refinery runs, supply '
    + 'or gas storage. Pinned snapshot, no forecast.',
  inputSchema,
  crossCheck: () => null,
  compute,
  loadSnapshot,
  SERIES,
  DEFINITION_CHANGES,
  portedFrom: ['worldenergydata.eia.weekly_series.mcp_tool', 'worldenergydata.eia.weekly_series.weekly_series'],
  portedPackage: 'worldenergydata',
  source: 'mcp-server/tools/eia-weekly-series.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'worldenergydata.eia.weekly_series.mcp_tool run on the same snapshot (worldenergydata 5eb09c52): '
        + 'WCESTUS1 2026-11-20 to 2026-12-11 = 418906, 422194, 424555, 422481 thousand barrels; Lower 48 working gas '
        + '2026-11-27 to 2026-12-11 = 3834, 3811, 3756 Bcf; WRPUPUS2 has no value for week 1991-05-03.',
    },
    known_limits: [
      'Values as published on the release date; EIA revisions after the retrieval date are not on file.',
      'The snapshot ends at the last week retrieved; it goes stale until the weekly extract is refreshed.',
      'WPRSTUS1 changes definition at the week ending 2015-01-02 (propylene at terminals removed from that week on); '
        + 'earlier weeks are kept as published and labelled, and a range across the change is warned.',
      'WTTSTUS1 excludes propylene held at terminals from 2015-01-02. Earlier totals are assumed to include it. '
        + 'Compare weekly changes within each period.',
      TOTAL_STOCK_WARNING,
      `Only the ${Object.values(SERIES).flatMap(Object.keys).length} listed series; a range is at most ${MAX_WEEKS} weeks.`,
    ],
  },
  example: { feed: 'petroleum_weekly', series: 'WCESTUS1', start_date: '2026-11-20', end_date: '2026-12-11' },
  catalog: {
    label: { text: 'EIA weekly series', intro: 'look up an EIA weekly stock, refinery or gas storage series' },
    page: {
      summary: 'One EIA weekly series between two dates as published: US crude and product stocks, refinery runs, '
        + 'production, trade and product supplied, or working gas in underground storage, with the release and retrieval dates.',
      basis: 'US Energy Information Administration weekly bulk files, pinned snapshot',
      example: 'What were US commercial crude oil stocks each week from 20 November to 11 December 2026?',
    },
  },
};
