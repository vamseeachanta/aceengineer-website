'use strict';

// Port of worldenergydata.bsee.boem_lease_history.mcp_tool: the owner, assignment, operator and status
// records of a US Gulf lease, or of every lease on a block, from the BOEM raw lease files.
//
// The ten BOEM members hold 79 MB, too much to bundle. ../data/bsee_lease_history.jsonl.gz holds every record
// of the leases on a subset of blocks (the rule is in the .json beside it, which pins the file by sha256).
// scripts/mcp/build_bsee_lease_history_snapshot.py writes both. Nothing is downloaded at run time, and a lease
// or block outside the subset is refused, so that a partial history is never returned.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { RefusedInput } = require('./common');
const {
  DATED: OWNER_REMARKS, PRESENT: MAIN, COMPANIES, parseDate, parsePercent, clean, companyName, LeaseHolders, interestFailures,
} = require('../lease-holders');

const DATA_DIR = path.join(__dirname, '..', 'data');
const ROWS_PER_REPLY = 100;
const LEASES = 'SerialRegRawData/mv_serreg_leases.txt';
const OWNERS = 'SerialRegRawData/mv_serreg_lease_owners.txt';
const GROUPS = 'SerialRegRawData/mv_serreg_lease_owner_groups.txt';
const REMARKS = 'SerialRegRawData/mv_serreg_remarks.txt';
const LAB = 'LABRawData/mv_lease_area_block.txt';
const DEEP = 'DeepQualRawData/mv_deep_water_field_leases.txt';
const ASSIGNS = 'SerialRegRawData/mv_serreg_lease_owner_assigns.txt';

const COLUMNS = ['lease_number', 'area_code', 'block_number', 'event_date', 'event', 'assignee', 'company_number', 'share_pct', 'aliquot',
  'effective_date', 'approval_date', 'end_date', 'status', 'sale_number', 'sale_date', 'related_leases', 'field_name_code', 'field_nickname',
  'detail', 'source_file', 'source_record', 'source_sha256', 'joined_records'];
const EVENT_ORDER = {
  lease_effective: 0, owner: 1, operator_designation: 2, segregation: 3, remark: 4, deepwater_field: 5, expired: 6, terminated: 6, relinquished: 6, status: 7,
};
const ENDED_STATUS = { EXPIR: 'expired', TERMIN: 'terminated', RELINQ: 'relinquished' };
const NO_STATUS_DATE = 'Status at retrieval; the source gives no status date';
const OPERATOR = /\bdesignat\w*\s+(.+?)\s+as\s+(?:the\s+)?(?:new\s+)?operator/is;
const LEASE_IN_TEXT = /\b(?:OCS[- ]?)?([GN])[- ]?(\d{4,5})\b/g;

// --- Bundled records -------------------------------------------------------

/** Check the packed records against their description and index them by lease without parsing every line. */
function parseSnapshot(packed, about) {
  if (crypto.createHash('sha256').update(packed).digest('hex') !== about.records_sha256) {
    throw new Error('the BOEM lease records do not match their recorded sha256');
  }
  const [companies, blocks, ...lines] = zlib.gunzipSync(packed).toString('utf8').trimEnd().split('\n');
  const leases = new Map(lines.map(line => [line.slice(2, line.indexOf('"', 2)), line]));
  if (leases.size !== about.coverage.leases || lines.length !== leases.size) {
    throw new Error('the BOEM lease count does not match the description');
  }
  return { about, leases, companies: JSON.parse(companies), blocks: new Map(Object.entries(JSON.parse(blocks))) };
}

let cached = null;
function loadSnapshot() {
  if (!cached) {
    const about = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'bsee_lease_history.json'), 'utf8'));
    cached = parseSnapshot(fs.readFileSync(path.join(DATA_DIR, about.records_file)), about);
  }
  return cached;
}

// --- Field parsing, as the engine does it ----------------------------------

const blockNumber = raw => (/^\d+$/.test(raw.trim()) ? Number(raw.trim()) : null);
const orNull = raw => raw.trim() || null;

function normalizeLease(value) {
  const [, prefix, number] = /^(?:OCS[- ]?)?([A-Z]?)0*(\d{1,6})$/.exec(value.toUpperCase().replace(/\s+/g, ''));
  return `${prefix || 'G'}${String(Number(number)).padStart(5, '0')}`;
}

// --- Rows ------------------------------------------------------------------

/** Every record of one lease as history rows, in the order in which the engine reads the members. */
function buildLease(snapshot, lease) {
  const [, members, shares] = JSON.parse(snapshot.leases.get(lease));
  const [leases, owners, main, ownerRemarks, groups, remarks, lab, deep] = members;
  const rows = [];
  const add = (member, ordinal, event, fields) => rows.push({
    ...Object.fromEntries(COLUMNS.map(column => [column, null])),
    lease_number: lease, event, source_file: member, source_record: ordinal, source_sha256: snapshot.about.members[member].sha256, ...fields,
  });

  for (const [ordinal, effective, expiry, status, sale, saleDate] of leases) {
    const start = parseDate(effective);
    add(LEASES, ordinal, 'lease_effective', {
      event_date: start, effective_date: start, end_date: parseDate(expiry), status: orNull(status), sale_number: orNull(sale),
      sale_date: parseDate(saleDate), detail: expiry.trim() ? 'Primary term ends on end_date' : null,
    });
  }
  for (const [ordinal, seeFile, share, approved, aliquot, effectiveRaw, company] of owners) {
    const effective = parseDate(effectiveRaw);
    let name = seeFile.trim();
    let joined = null;
    if (!name || name.toUpperCase() === 'SEE LEASE FILE') [name, joined] = companyName(snapshot, company.trim(), effective);
    add(OWNERS, ordinal, 'owner', {
      event_date: effective, assignee: name, company_number: orNull(company), share_pct: parsePercent(share), aliquot: orNull(aliquot),
      effective_date: effective, approval_date: parseDate(approved), joined_records: joined,
    });
  }
  for (const [ordinal, company, name, status, aliquot, approved, ended, share, effectiveRaw] of main) {
    const effective = parseDate(effectiveRaw);
    add(MAIN, ordinal, 'owner', {
      event_date: effective, assignee: orNull(name), company_number: orNull(company), share_pct: parsePercent(share), aliquot: orNull(aliquot),
      effective_date: effective, approval_date: parseDate(approved), end_date: parseDate(ended), status: orNull(status),
    });
  }
  for (const [ordinal, aliquot, effectiveRaw, company, approved, share, description] of ownerRemarks) {
    const effective = parseDate(effectiveRaw);
    const [name, joined] = companyName(snapshot, company.trim(), effective);
    add(OWNER_REMARKS, ordinal, 'owner', {
      event_date: effective, assignee: name, company_number: orNull(company), share_pct: parsePercent(share), aliquot: orNull(aliquot),
      effective_date: effective, approval_date: parseDate(approved), detail: clean(description), joined_records: joined,
    });
  }
  for (const [ordinal, approved, group, effectiveRaw, description] of groups) {
    const effective = parseDate(effectiveRaw);
    for (const [shareOrdinal, , company, share] of shares.filter(([, key]) => key.trim() === group.trim())) {
      const [name, joined] = companyName(snapshot, company.trim(), effective);
      add(GROUPS, ordinal, 'owner', {
        event_date: effective, assignee: name, company_number: orNull(company), share_pct: parsePercent(share), effective_date: effective,
        approval_date: parseDate(approved), detail: clean(description), joined_records: [`${ASSIGNS}:${shareOrdinal}`, joined].filter(Boolean).join('; '),
      });
    }
  }
  for (const [ordinal, date, remark] of remarks) {
    const text = clean(remark) || '';
    const operator = OPERATOR.exec(text);
    const fields = { event_date: parseDate(date), detail: text };
    let event = 'remark';
    if (/segregat/i.test(text)) {
      event = 'segregation';
      const others = new Set([...text.matchAll(LEASE_IN_TEXT)].map(([, letter, n]) => `${letter}${String(Number(n)).padStart(5, '0')}`));
      others.delete(lease);
      fields.related_leases = [...others].sort().join(', ') || null;
    } else if (operator) {
      event = 'operator_designation';
      fields.assignee = operator[1].replace(/\s+/g, ' ').replace(/^[ ,.]+|[ ,.]+$/g, '');
    }
    add(REMARKS, ordinal, event, fields);
  }
  for (const [ordinal, , , statusRaw, effective, expiry] of lab) {
    const status = orNull(statusRaw);
    const event = ENDED_STATUS[status] || 'status';
    const ended = parseDate(expiry);
    add(LAB, ordinal, event, {
      event_date: event === 'status' ? null : ended, effective_date: parseDate(effective), end_date: ended, status,
      detail: event === 'status' ? NO_STATUS_DATE : null,
    });
  }
  for (const [ordinal, nickname, , , company, code, discovered, fieldFirst, qualified, leaseFirst, expiry] of deep) {
    const detail = [['company', company], ['discovered', discovered], ['field first production', fieldFirst], ['lease qualified', qualified],
      ['lease first production', leaseFirst]].filter(([, value]) => value.trim()).map(([label, value]) => `${label} ${value.trim()}`);
    add(DEEP, ordinal, 'deepwater_field', {
      event_date: parseDate(qualified), end_date: parseDate(expiry), field_name_code: orNull(code), field_nickname: orNull(nickname),
      detail: detail.join('; ') || null,
    });
  }

  // Area, block and field of the lease, from its first record in each member.
  const place = { area: null, block: null, code: null, nickname: null };
  if (lab.length) Object.assign(place, { area: orNull(lab[0][1]), block: blockNumber(lab[0][2]) });
  if (deep.length) {
    const [, nickname, area, block, , code] = deep[0];
    Object.assign(place, { area: place.area || orNull(area), block: place.block ?? blockNumber(block), code: orNull(code), nickname: orNull(nickname) });
  }
  for (const row of rows) {
    Object.assign(row, { area_code: place.area, block_number: place.block,
      field_name_code: row.field_name_code || place.code, field_nickname: row.field_nickname || place.nickname });
  }
  return rows;
}

const compareText = (a, b) => (a < b ? -1 : Number(a > b));

/** Date order, undated rows last, then lease, event, source member and record. */
function compareRows(a, b) {
  return Number(a.event_date === null) - Number(b.event_date === null)
    || compareText(a.event_date || '', b.event_date || '')
    || compareText(a.lease_number, b.lease_number)
    || EVENT_ORDER[a.event] - EVENT_ORDER[b.event]
    || compareText(a.source_file, b.source_file)
    || a.source_record - b.source_record;
}

/** The whole history, before as_of and first_row are applied. */
function leaseHistory(snapshot, leases) {
  return leases.flatMap(lease => buildLease(snapshot, lease)).sort(compareRows);
}

/** The holders of holders_by_lease in the layout of rows, for the deprecated field holders_as_of. */
function oldHolderRows(rows, answers) {
  const ends = new Map(answers.flatMap(answer => answer.holders).map(holder => [holder.source_record, holder.end_date]));
  return rows.filter(row => row.source_file === OWNER_REMARKS && ends.has(row.source_record))
    .map(row => ({ ...row, end_date: ends.get(row.source_record) }));
}

/** At most ROWS_PER_REPLY holdings from number first on, counted over the leases in order. A shorter list is always given whole. */
function holdingsPart(periods, first) {
  const count = periods.reduce((sum, period) => sum + period.holders.length, 0);
  if (count <= ROWS_PER_REPLY) return { count, periods, warning: null };
  const last = Math.min(first - 1 + ROWS_PER_REPLY, count);
  let number = 0;
  const part = periods.map(period => ({ ...period, holders: period.holders.filter(() => { number += 1; return number >= first && number <= last; }) }));
  return {
    count,
    periods: part,
    warning: `${first > count ? 'This reply holds none' : `This reply holds numbers ${first} to ${last}`} of the ${count} holdings in holder_periods, counted over the leases in `
      + `order. An empty holders list does not mean that a lease had no owner: call again with first_row ${last < count ? last + 1 : 1}.`,
  };
}

/** The BOEM files behind the holders, with their address and retrieval date. */
function holdersSource(about) {
  return [[OWNER_REMARKS, 'dated owner sets'], [MAIN, 'check of the present owners']].map(([member, use]) => ({
    source_file: member, used_for: use, address: about.archives[member.split('/')[0]].source_url, retrieved: about.retrieved_utc.slice(0, 10),
  }));
}

// --- Tool ------------------------------------------------------------------

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    lease: {
      type: 'string', maxLength: 12, pattern: '^([Oo][Cc][Ss][- ]?)?[A-Za-z]? ?[0-9]{1,6}$',
      description: 'BOEM lease number, such as G28148 or OCS-G 28148. A number without a letter is read as a G lease. Give either lease, or area with block',
    },
    area: { type: 'string', maxLength: 2, pattern: '^[A-Za-z]{2}$', description: 'Two-letter BOEM area code, such as MC, GC or WR. Give it with block' },
    block: { type: 'integer', minimum: 1, maximum: 9999, description: 'Block number within the area. A block numbered with a letter, such as HI A 573, can be found only by its lease' },
    as_of: {
      type: 'string', maxLength: 10, pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$',
      description: 'Optional date, YYYY-MM-DD, not after the retrieval date of the records. Keeps the rows dated up to it and adds holders_by_lease: '
        + 'the owners of each lease on that date, also those who have since sold, with share and start and end dates. Where the records do not settle the '
        + 'owners, it gives the reason and no owner. Without a date, holder_periods lists every holding',
    },
    first_row: { type: 'integer', minimum: 1, maximum: 5000, description: `Number of the first row to return, from 1 (default). A reply holds at most ${ROWS_PER_REPLY} rows. Where holder_periods has more holdings than that, first_row counts them too` },
  },
};

function crossCheck(args) {
  if ('lease' in args) return 'area' in args || 'block' in args ? 'lease: give either lease, or area with block, not both' : null;
  const missing = ['area', 'block'].find(field => !(field in args));
  return missing ? `${missing}: give either lease, or area with block` : null;
}

function checkDate(asOf, retrieved) {
  const day = new Date(`${asOf}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== asOf) throw new RefusedInput(`as_of: ${JSON.stringify(asOf)} is not a calendar date. Give a date that exists, as YYYY-MM-DD`);
  if (asOf > retrieved) throw new RefusedInput(`as_of must not be after ${retrieved}, the date on which the BOEM files were retrieved, received ${asOf}. Give a date on or before ${retrieved}, or leave as_of out`);
}

function findLeases(snapshot, args) {
  const { coverage } = snapshot.about;
  const outside = `The records on file cover every lease on ${coverage.blocks} blocks: those with a lease in force, or in BOEM's deepwater qualified `
    + 'field list, on the retrieval date. This does not mean that BOEM has no record';
  if ('lease' in args) {
    const lease = normalizeLease(args.lease);
    if (snapshot.leases.has(lease)) return [lease];
    const hint = /[A-Za-z] ?[0-9]+$/.test(args.lease) ? '' : '. A number without a letter is read as a G lease; find an old lease that has no letter by area and block';
    throw new RefusedInput(`lease: not in the records on file, received ${JSON.stringify(args.lease)}. ${outside}${hint}. Check the lease number, or look the lease up by area and block`);
  }
  const leases = snapshot.blocks.get(`${args.area.toUpperCase()} ${args.block}`);
  if (!leases) throw new RefusedInput(`block: not in the records on file for this area. ${outside}. Check the area code and block number`);
  return leases;
}

function compute(args, snapshot = loadSnapshot()) {
  const { about } = snapshot;
  const retrieved = about.retrieved_utc.slice(0, 10);
  if ('as_of' in args) checkDate(args.as_of, retrieved);
  const leases = findLeases(snapshot, args);
  const all = leaseHistory(snapshot, leases);
  const kept = 'as_of' in args ? all.filter(row => row.event_date !== null && row.event_date <= args.as_of) : all;
  const first = args.first_row ?? 1;
  if (first > 1 && first > kept.length) throw new RefusedInput(`first_row must not be greater than the number of rows, ${kept.length}. Give a first_row from 1 to ${kept.length}`);
  const rows = kept.slice(first - 1, first - 1 + ROWS_PER_REPLY);
  const last = first - 1 + rows.length;

  const query = Object.fromEntries(['lease', 'area', 'block', 'as_of'].filter(key => key in args).map(key => [key, args[key]]));
  if ('area' in query) query.area = query.area.toUpperCase();
  const warnings = [];
  if (rows.length < kept.length) {
    warnings.push(`This reply holds rows ${first} to ${last} of ${kept.length}. The history is not complete without the others: `
      + `${last < kept.length ? `call again with first_row ${last + 1}` : 'call again with first_row 1'}.`);
  }
  const result = {
    query,
    leases: [...new Set(all.map(row => row.lease_number))].sort(),
    row_count: kept.length,
    first_row: first,
    rows,
  };
  if ('as_of' in args && !kept.length) warnings.push('No record on file is dated on or before as_of.');
  const timelines = result.leases.map(lease => new LeaseHolders(snapshot, lease));
  if ('as_of' in args) {
    const answers = timelines.map(timeline => timeline.on(args.as_of));
    result.holders_by_lease = answers;
    result.holders_as_of = oldHolderRows(all, answers);
    const told = answers.filter(answer => answer.message);
    if (told.length) result.holders_message = told.map(answer => answer.message).join(' ');
    warnings.push(...told.filter(answer => answer.status !== 'not_in_force').map(answer => answer.message));
  } else {
    const periods = timelines.map(timeline => timeline.periods());
    const part = holdingsPart(periods, first);
    result.holding_count = part.count;
    result.holder_periods = part.periods;
    if (part.warning) warnings.push(part.warning);
    const open = periods.filter(p => p.gaps.length || p.status === 'not_determinable').map(p => p.lease_number);
    if (open.length) warnings.push(`The records do not settle the owners of ${open.join(', ')} on every date. Read gaps and message in holder_periods.`);
  }
  result.holders_source = holdersSource(about);
  const failures = result.leases.flatMap(lease => interestFailures(snapshot, lease));
  result.interest_check = { flagged_leases: [...new Set(failures.map(f => f.lease_number))].sort(), failures };
  if (failures.length) {
    warnings.push(`BOEM lists owner shares that do not add up to 100 percent for ${result.interest_check.flagged_leases.join(', ')}. Read interest_check.`);
  }
  result.units = { share_pct: 'percent', dates: 'YYYY-MM-DD' };
  result.source = {
    publisher: about.publisher,
    dataset: about.dataset,
    licence: about.licence,
    terms_urls: about.terms_urls,
    retrieved_utc: about.retrieved_utc,
    archives: about.archives,
    coverage: about.coverage,
  };
  return {
    result,
    method: 'Rows are the BOEM records of the lease, one for each dated event, in date order; undated rows (current status) come last. source_file and '
      + 'source_record name the BOEM file and the record number in it, and source_sha256 pins that file. A company name that is not in the record is joined '
      + 'from the BOEM company file by company number and date, and joined_records names that record. Operator designations and segregations are read from '
      + 'the text of BOEM remarks. Holders come from the serial register, which lists the full set of '
      + 'owners after each assignment: the sets are read in order of approval, and the set in force on a date gives its holders. A holder\'s end_date is the day '
      + 'the next assignment took effect or, where end_basis is "lease ended", the last day of the lease. The set still open at retrieval must agree with BOEM\'s '
      + 'file of present owners. No holder is given where the records are undated, incomplete or approved out of order. interest_check lists each owner list '
      + 'whose shares do not add up to 100 percent within 0.01. holders_as_of is deprecated and leaves in version 2.0.0: it repeats the holders of '
      + 'holders_by_lease in the layout of rows.',
    references: ['BOEM Data Center, raw lease files (lease owners, serial register, lease area block, deepwater qualified fields), https://www.data.boem.gov/Main/RawData.aspx'],
    citations: [{
      code_id: 'worldenergydata', publisher: 'worldenergydata', revision: about.worldenergydata_commit,
      section: 'bsee.boem_lease_history.mcp_tool',
      note: 'Listing of public records. No standard is claimed.',
    }],
    assumptions: [
      'The rows are BOEM\'s records as published on the retrieval date. This is not a title opinion or a legal record: BOEM states that its database may contain errors.',
      'Owner rows from different BOEM files are not merged. The same assignment can appear in more than one row, so do not add share_pct over rows.',
      'Rows from lease_owners_main are the owners on the retrieval date, not on an earlier date.',
      'Holder dates are the effective dates of assignments, which can be earlier than the approval. A changed share or portion starts a new holding.',
      'share_pct is the record title share as BOEM lists it, within the aliquot of the row. It is not a net revenue interest.',
      'Event types that come from remarks depend on the wording of the remark. A designation worded another way appears as a remark.',
      'BOEM uses 1/1/1900 as a placeholder. Such a date is returned as null.',
    ],
    validity_range: [
      `${about.coverage.rule}: ${about.coverage.leases} of the ${about.coverage.leases_in_source} leases in the BOEM files, with every record of each. `
        + 'Other leases and blocks are refused.',
      `BOEM files retrieved on ${retrieved}. Later assignments are not included.`,
      `At most ${ROWS_PER_REPLY} rows and ${ROWS_PER_REPLY} holdings in one reply. Lease numbers have up to six digits, blocks run from 1 to 9999 and as_of is not after the retrieval date.`,
    ],
    warnings,
  };
}

module.exports = {
  name: 'bsee_lease_history',
  title: 'BOEM lease ownership and assignment history (US Gulf)',
  description:
    'List the ownership and assignment history of a US Gulf of America (Gulf of Mexico) federal offshore lease, or of every lease on a block, from '
    + 'the BOEM raw lease files: owners with their share in percent and effective and approval dates, operator designations, segregations, remarks, status '
    + 'and deepwater field. Also gives the owners on a date, or every holding with its start and end. Each row names its BOEM file and record. Covers the blocks that have a lease in force or are in BOEM\'s deepwater field list; '
    + `others are refused. Returns at most ${ROWS_PER_REPLY} rows in a reply. Reads records shipped with the server; nothing is fetched at run time. `
    + 'Supply a lease number such as G28148, or an area code and block number such as MC and 252, and an optional date. Not a title opinion. '
    + 'For production volumes use bsee_production_lookup. Screening result only. Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  parseSnapshot,
  loadSnapshot,
  leaseHistory,
  portedPackage: 'worldenergydata',
  portedFrom: ['worldenergydata.bsee.boem_lease_history.mcp_tool', 'worldenergydata.bsee.boem_lease_history.lease_history',
    'worldenergydata.bsee.boem_lease_holders.LeaseHolders', 'worldenergydata.bsee.boem_lease_holders.interest_failures'],
  source: 'mcp-server/tools/bsee-lease-history.js',
  links: {},
  example: { area: 'MC', block: 778 },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    instructions: {
      text: 'BOEM lease ownership and assignment history',
    },
    label: {
      text: 'lease history',
      intro: 'look up who has owned a US Gulf lease',
    },
    page: {
      summary:
        'Owners, shares, assignment dates, operator designations and status of a US Gulf federal lease, or of every lease on a block. Each row names its '
        + 'BOEM file and record. The bundled records cover the blocks with a lease in force or in BOEM\'s deepwater field list, as retrieved on the date in '
        + 'the reply. Other blocks are refused. Not a title opinion.',
      basis: 'BOEM raw lease files',
      example: 'Who has owned the leases on Mississippi Canyon block 778 according to BOEM, and since when?',
    },
  },
};
