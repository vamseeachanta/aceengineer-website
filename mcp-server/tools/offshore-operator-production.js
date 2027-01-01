'use strict';

// Offshore output of each operator in the US Gulf, Brazil or Norway for one year, with rank and share (issue #921).
// ../data/offshore_operator_production.csv is a cut of the worldenergydata table
// data/modules/offshore_value_chain/curated/offshore_production_by_operator.csv (loaded by
// worldenergydata.offshore_value_chain.production.load_operated): every row and value unchanged, the long notes moved
// to the sidecar offshore_operator_production.json. scripts/mcp/build_offshore_operator_production.py makes the cut.
// worldenergydata has no rank or share function, so this tool ranks the operator rows itself and divides by the
// calculated region total row. Nothing is downloaded at run time, and a missing or altered table raises.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { validate } = require('../validate');
const { RefusedInput } = require('./common');

const DATA_DIR = path.join(__dirname, '..', 'data');
const HEADER = 'region,operator,row_type,year,liquids_kbd,gas_mmcfd,gas_kboed,total_kboed,boe_rule,months_covered,'
  + 'source_url,source_locator,access_date,note_id';
const REGIONS = ['US Gulf', 'Brazil', 'Norway'];
const ROW_TYPES = new Set(['operator', 'other', 'region_total']);
const VOLUMES = ['liquids_kbd', 'gas_mmcfd', 'gas_kboed', 'total_kboed'];
let cached = null;

// One CSV record per line; quoted fields may hold commas and doubled quotes.
function cells(line) {
  return [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)]
    .map(m => (m[1] === undefined ? m[2] : m[1].replace(/""/g, '"')));
}

function volume(text) {
  const v = Number(text);
  if (text === '' || !Number.isFinite(v) || v < 0) throw new Error('invalid volume in the operator production table');
  return v;
}

function loadTable() {
  if (cached) return cached;
  const description = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'offshore_operator_production.json'), 'utf8'));
  // Undo a CRLF checkout so the hash holds on every platform.
  const text = fs.readFileSync(path.join(DATA_DIR, description.csv), 'utf8').replace(/\r\n/g, '\n');
  if (crypto.createHash('sha256').update(text, 'utf8').digest('hex') !== description.csv_sha256) {
    throw new Error(`${description.csv} does not match its recorded sha256`);
  }
  const [head, ...lines] = text.trimEnd().split('\n');
  if (head !== HEADER) throw new Error(`unexpected header in ${description.csv}`);
  if (lines.length !== description.rows) throw new Error(`${description.csv} row count does not match`);
  const names = head.split(',');
  const rows = lines.map(line => {
    const values = cells(line);
    if (values.length !== names.length) throw new Error(`invalid row in ${description.csv}`);
    const r = Object.fromEntries(names.map((n, i) => [n, values[i]]));
    if (!REGIONS.includes(r.region) || !ROW_TYPES.has(r.row_type) || !/^\d{4}$/.test(r.year)
        || !/^\d+$/.test(r.months_covered) || !(r.note_id in description.notes)) {
      throw new Error(`invalid row in ${description.csv}`);
    }
    return {
      ...r,
      year: Number(r.year),
      months_covered: Number(r.months_covered),
      ...Object.fromEntries(VOLUMES.map(k => [k, volume(r[k])])),
    };
  });
  const keys = new Set();
  for (const r of rows) {
    const key = `${r.region}:${r.year}:${r.row_type}:${r.operator}`;
    if (keys.has(key)) throw new Error(`repeated row ${key}`);
    keys.add(key);
  }
  for (const region of REGIONS) {
    for (const year of new Set(rows.filter(r => r.region === region).map(r => r.year))) {
      const totals = rows.filter(r => r.region === region && r.year === year && r.row_type === 'region_total');
      if (totals.length !== 1) throw new Error(`${region} ${year} needs one region total row`);
    }
  }
  cached = { description, rows };
  return cached;
}

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['region', 'year'],
  properties: {
    region: {
      type: 'string',
      enum: REGIONS,
      description: 'US Gulf (BSEE, federal OCS waters), Brazil (ANP offshore) or Norway (Sodir). One region per call: '
        + 'the boe rules differ, so regions are never added together',
    },
    year: { type: 'integer', minimum: 1900, maximum: 2100, description: 'Calendar year' },
    operator: {
      type: 'string',
      minLength: 1,
      maxLength: 120,
      description: 'Operator name as the regulator lists it (case is ignored). Omit for every listed operator',
    },
    top_n: { type: 'integer', minimum: 1, maximum: 25, description: 'Return only the first N operators by rank [dimensionless]' },
  },
};

const pick = (r, extra = {}) => ({
  ...extra,
  liquids_kbd: r.liquids_kbd,
  gas_mmcfd: r.gas_mmcfd,
  gas_kboed: r.gas_kboed,
  total_kboed: r.total_kboed,
  months_covered: r.months_covered,
  source_url: r.source_url,
  source_locator: r.source_locator,
});

// One listed region and covered integer year, optionally a listed name and an integer limit (1–25).
// The server validates first. Direct calls must pass the same schema before filtering or slicing.
function compute(args) {
  const invalid = validate(inputSchema, args);
  if (invalid) throw new RefusedInput(invalid);
  const { description, rows } = loadTable();
  const { region, year } = args;
  const inRegion = rows.filter(r => r.region === region);
  const years = [...new Set(inRegion.map(r => r.year))].sort((a, b) => a - b);
  const covered = `${region} covers ${years[0]} to ${years[years.length - 1]}`;
  if (!years.includes(year)) throw new RefusedInput(`year: ${year} is outside the table: ${covered}`);
  const sel = inRegion.filter(r => r.year === year);
  const total = sel.find(r => r.row_type === 'region_total');
  const other = sel.find(r => r.row_type === 'other');
  const ranked = sel.filter(r => r.row_type === 'operator')
    .sort((a, b) => b.total_kboed - a.total_kboed || a.operator.localeCompare(b.operator))
    .map((r, i) => pick(r, {
      operator: r.operator,
      note: description.notes[r.note_id],
      rank: i + 1,
      share_of_region_pct: Math.round((1000 * r.total_kboed) / total.total_kboed) / 10,
    }));
  let operators = ranked;
  if (args.operator !== undefined) {
    const want = args.operator.trim().toLowerCase();
    operators = ranked.filter(o => o.operator.toLowerCase() === want);
    if (!operators.length) {
      const words = want.split(/[^a-z0-9]+/).filter(w => w.length > 2);
      const near = [...new Set(inRegion.filter(r => r.row_type === 'operator').map(r => r.operator))]
        .filter(n => words.some(w => n.toLowerCase().includes(w)));
      throw new RefusedInput(`operator: ${args.operator} is not a listed ${region} operator in ${year}. `
        + (near.length ? `Near matches: ${near.join('; ')}` : `Listed: ${ranked.map(o => o.operator).join('; ')}`));
    }
  }
  if (args.top_n !== undefined) operators = operators.slice(0, args.top_n);
  const terms = description.regions[region];
  const basis = region === 'Norway'
    ? 'operated: net saleable production before equity division. Each field’s full year is assigned to its operator '
      + `on 31 December ${year}, without grouping by parent company.`
    : description.basis;
  const conversion = region === 'US Gulf'
    ? 'BSEE publishes oil and gas volumes. To calculate operator and region totals, worldenergydata assumes 6 Mcf per boe.'
    : `worldenergydata converts gas using the table’s rule for ${region} (${total.boe_rule}).`;
  const assumptions = [basis, conversion];
  const warnings = [];
  const listed = sel.filter(r => r.row_type !== 'region_total').reduce((s, r) => s + r.total_kboed, 0);
  if (Math.abs(listed - total.total_kboed) > 0.0005) {
    warnings.push(`The listed operators plus all other operators give ${Math.round(listed * 1000) / 1000} kboe/d; the `
      + `calculated region total is ${total.total_kboed} kboe/d. Shares use the region total.`);
  }
  if (region === 'Norway') {
    warnings.push('After a transfer, the 31 December operator receives credit for production before the takeover.');
  } else if (region === 'Brazil' && year <= 2023) {
    assumptions.push('ANP monthly records identify the operator of each well in each month.');
  } else if (region === 'Brazil') {
    warnings.push('Brazil operators are matched per field using the December 2023 ANP well file and, for missing '
      + 'fields, the ANP register. A transfer can assign production to the wrong operator.');
  }
  if (/to confirm/.test(terms.terms)) warnings.push(`Reuse terms for ${region}: ${terms.terms}.`);
  const source = {
    publisher: terms.publisher,
    terms: terms.terms,
    ...(terms.attribution ? { required_attribution: terms.attribution } : {}),
    retrieved: total.access_date,
    table: `worldenergydata ${description.derived_from} at ${description.worldenergydata_commit.slice(0, 12)}`,
    csv_sha256: description.csv_sha256,
  };
  return {
    result: {
      region,
      year,
      basis,
      boe_rule: total.boe_rule,
      operators,
      n_operators_listed: ranked.length,
      all_other_operators: other ? pick(other, { note: description.notes[other.note_id] }) : null,
      region_total: pick(total),
      region_total_note: description.notes[total.note_id],
      source,
    },
    method: `${conversion} The tool ranks listed operators by total_kboed (liquids plus gas in boe) from the pinned `
      + 'table. Each share is the operator total divided by the calculated region total, in percent to one decimal.',
    references: [
      `${terms.publisher}: ${total.source_url} (${total.source_locator}; retrieved ${total.access_date})`,
      `Operator rows: ${sel.find(r => r.row_type === 'operator').source_url} (retrieved ${total.access_date})`,
      `Table: worldenergydata ${description.derived_from}, loaded by worldenergydata.offshore_value_chain.production.load_operated`,
    ],
    assumptions,
    validity_range: [
      `${covered}, retrieved ${total.access_date}. Years outside the table are refused.`,
      'Only the operators the table lists are ranked; the rest are in all_other_operators. One region per call.',
    ],
    warnings,
  };
}

function crossCheck() {
  return null;
}

module.exports = {
  name: 'offshore_operator_production',
  title: 'Offshore output, rank and share of operators (US Gulf, Brazil, Norway)',
  description: 'Liquids, gas and total output of each listed offshore operator in the US Gulf (BSEE), Brazil (ANP) or '
    + 'Norway (Sodir) for one year from 2019 to 2025, with rank and share of the calculated region total. Operated '
    + 'volumes are allocated before equity division. Norway assigns net saleable output to the year-end operator.',
  inputSchema,
  crossCheck,
  compute,
  loadTable,
  portedFrom: ['worldenergydata.offshore_value_chain.production.load_operated'],
  portedPackage: 'worldenergydata',
  source: 'mcp-server/tools/offshore-operator-production.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'scripts/mcp/build_offshore_operator_production.py, which reads the worldenergydata table with Python '
        + 'csv and ranks it (issue 921 golden rows): Brazil 2025 rank 1 liquids 3,347.831 kb/d, gas 5,284.5 MMcf/d, '
        + 'total 4,289.046 kboe/d, 92.2 % of 4,654.191 kboe/d; rank 2 79.570 kboe/d.',
    },
    known_limits: [
      'Full production by operator before equity division, without grouping by parent company.',
      'US Gulf totals use the worldenergydata assumption of 6 Mcf per boe for BSEE oil and gas volumes.',
      'Norway assigns each field’s net saleable production for the full year to its 31 December operator, even after a transfer.',
      'Brazil uses monthly well operators in 2019–2023. Field matching in 2024–2025 can misattribute production after a transfer.',
      'The boe rules differ by region, so regions are never added together.',
      'ANP and Sodir reuse terms are not recorded in worldenergydata and are to be confirmed before release.',
    ],
  },
  example: { region: 'Brazil', year: 2025, top_n: 2 },
  catalog: {
    label: { text: 'offshore operator output', intro: 'rank offshore operators by output in a region and year' },
    page: {
      summary: 'Liquids, gas and total output of offshore operators in the US Gulf, Brazil or Norway for one year, with '
        + 'rank and share of the region total, from the regulators\' files.',
      basis: 'BSEE rank files, ANP offshore production files and Sodir FactPages, pinned worldenergydata snapshot',
      example: 'Which 2 operators produced the most offshore in Brazil in 2025, and what share of the region did each have?',
    },
  },
};
