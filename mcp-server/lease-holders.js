'use strict';

// Port of worldenergydata.bsee.boem_lease_holders: who held a US Gulf lease on a date, and the 100 % check.
//
// Two BOEM files list owners. lease_owners_main lists only the present owners, with no end dates. The serial
// register file serreg_lease_owner_remarks lists the full set of owners after each assignment, with effective
// and approval dates. This module replays the second file in approval order. The first one only confirms the
// set that is still open at retrieval. Where the records do not settle the owners on a date, the answer is
// not_determinable with the reason and no owner. Nothing is inferred.

const DATED = 'SerialRegRawData/mv_serreg_lease_owner_remarks.txt';
const PRESENT = 'LeaseOwnerRawData/mv_lease_owners_main.txt';
const COMPANIES = 'SerialRegRawData/mv_serreg_companies.txt';

// Shares are published to five decimals; 0.01 covers rounding over many owners.
const SHARE_TOLERANCE = 0.01;
const WHOLE_LEASE = '1';
const ENDED = new Set(['EXPIR', 'TERMIN', 'RELINQ', 'CANCEL', 'CONSOL']);
const NOT_ISSUED = new Set(['REJECT', 'NO-ISS', 'NO-EXE']);

// --- Field parsing, as the engine does it ----------------------------------

/** M/D/YYYY with an optional time, as an ISO date. Blank and the BOEM placeholder 1/1/1900 are null. */
function parseDate(raw) {
  const text = raw.trim();
  if (!text) return null;
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.split(' ', 1)[0]);
  if (!match) throw new Error('unrecognised BOEM date');
  const iso = `${match[3]}-${match[1].padStart(2, '0')}-${match[2].padStart(2, '0')}`;
  return iso === '1900-01-01' ? null : iso;
}

/** An approval date with its time part, which orders approvals of the same day. The text sorts in time order. */
function parseApproval(raw) {
  const day = parseDate(raw);
  if (day === null) return null;
  const text = raw.trim();
  if (!text.includes(' ')) return `${day}T00:00:00`;
  const match = /^\S+ +(\d{1,2}):(\d{2}):(\d{2}) +([AP])M$/i.exec(text);
  if (!match || Number(match[1]) < 1 || Number(match[1]) > 12) throw new Error('unrecognised BOEM approval time');
  const hour = (Number(match[1]) % 12) + (match[4].toUpperCase() === 'P' ? 12 : 0);
  return `${day}T${String(hour).padStart(2, '0')}:${match[2]}:${match[3]}`;
}

function parsePercent(raw) {
  const text = raw.replaceAll('%', '').trim();
  if (!text) return null;
  const value = Number(text);
  if (!(value >= 0 && value <= 100)) throw new Error('BOEM assignment percentage outside 0 to 100');
  return value;
}

const clean = raw => raw.replace(/\s+/g, ' ').trim() || null;

/** Name of a company number on a date, and the record that gives it. */
function companyName(snapshot, number, on) {
  const entries = (snapshot.companies[number] || []).map(([ordinal, start, name]) => ({ ordinal, start: parseDate(start), name }));
  if (!entries.length) return [null, null];
  entries.sort((a, b) => (a.start || '').localeCompare(b.start || ''));
  let chosen = entries[0];
  for (const entry of entries) if (on === null || entry.start === null || entry.start <= on) chosen = entry;
  return [chosen.name.trim(), `${COMPANIES}:${chosen.ordinal}`];
}

// --- Owner sets ------------------------------------------------------------

const compareText = (a, b) => (a < b ? -1 : Number(a > b));
const round5 = value => Number(value.toFixed(5));
const total = rows => rows.reduce((sum, row) => sum + (row.share || 0), 0);
const addsUp = sum => Math.abs(sum - 100) <= SHARE_TOLERANCE;
const approvalDay = set => set.approved && set.approved.slice(0, 10);
const hasInterest = row => row.share !== 0;
const shareKeys = rows => [...new Set(rows.map(row => `${row.company} ${round5(row.share || 0)}`))].sort().join('|');
const hasAll = (codes, wanted) => [...wanted].every(code => codes.has(code));

function groupBy(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}

/** The records of one lease that the owner lists use, from its line in the snapshot. */
function readLease(snapshot, lease) {
  const [, [register, , main, dated, , , lab]] = JSON.parse(snapshot.leases.get(lease));
  // raw is the whole record without its number, to find repeated records.
  const present = main.filter(record => record[3].trim() === 'C').map(record => ({
    company: record[1].trim(), share: parsePercent(record[7]), aliquot: record[4].trim(), raw: JSON.stringify(record.slice(1)),
  }));
  return {
    register: register.map(([, effective, , status]) => ({ effective, status: status.trim() })),
    lab: lab.map(([, , , status, effective, expiry]) => ({ effective, expiry, status: status.trim() })),
    present: groupBy(present, row => row.aliquot),
    sets: ownerSets(dated, lab),
  };
}

// Only strip a location that identifies the lease's sole block. Keep any further land qualifiers.
const AREA_CODES = {
  'MISSISSIPPI CANYON': 'MC', 'GARDEN BANKS': 'GB', 'EAST BREAKS': 'EB', 'GREEN CANYON': 'GC',
  'WALKER RIDGE': 'WR', 'ALAMINOS CANYON': 'AC', 'KEATHLEY CANYON': 'KC', 'VIOSCA KNOLL': 'VK',
  'SHIP SHOAL': 'SS', 'EUGENE ISLAND': 'EI', 'MAIN PASS': 'MP', 'SOUTH TIMBALIER': 'ST',
};

function portion(description, lab) {
  let text = (description || '').toUpperCase();
  const location = / OF BLOCK (\d+)(?:, ([A-Z ]+?)(?: AREA)?)?\.?$/.exec(text);
  if (location && lab.length) {
    const [, block, name] = location;
    const area = AREA_CODES[name];
    if (!lab.some(([, code, number]) => Number(number) === Number(block) && (!area || code.trim() === area))) {
      const blocks = lab.map(([, code, number]) => `${code.trim()} ${number.trim()}`).join(', ');
      return { conflict: `the owner description "${description}" conflicts with the lease area and block (${blocks})` };
    }
    if (lab.length === 1 && (!name || area)) text = text.slice(0, location.index);
  }
  return { wording: text.replace(/[^A-Z0-9]/g, '') };
}

/** Every dated owner set of a lease, one for each portion (aliquot) and assignment, in approval order. */
function ownerSets(records, lab) {
  const rows = records.map(([ordinal, aliquot, effective, company, approved, share, description]) => ({
    ordinal, company: company.trim(), share: parsePercent(share), description: clean(description),
    aliquot: aliquot.trim(), effective: parseDate(effective), approved: parseApproval(approved),
  }));
  return [...groupBy(rows, row => JSON.stringify([row.aliquot, row.effective, row.approved])).values()]
    .map(group => {
      const { aliquot, effective, approved, description } = group[0];
      const portions = group.map(row => portion(row.description, lab));
      const conflict = portions.find(p => p.conflict)?.conflict;
      return {
        aliquot, effective, approved, description, wording: portions[0].wording, conflict,
        rows: group.filter(hasInterest), total: total(group),
      };
    })
    .sort((a, b) => compareText(a.approved || '', b.approved || '')
      || compareText(a.effective || '', b.effective || '') || compareText(a.aliquot, b.aliquot));
}

/** Owner sets in force on a date, one for each portion, or why they are unclear. */
function setsOn(sets, on) {
  const unclear = problem => ({ sets: [], problem });
  if (!sets.some(s => s.effective <= on)) {
    return unclear(`the first dated owner record is effective ${sets.map(s => s.effective).sort()[0]}`);
  }
  let state = new Map();
  let seen = new Set();
  let problem = null;
  for (const [approved, batch] of groupBy(sets, approvalDay)) {
    const current = batch.filter(s => s.effective <= on);
    const letters = new Set(batch.map(s => s.aliquot).filter(a => a !== WHOLE_LEASE));
    const before = new Map([...state].filter(([aliquot]) => aliquot !== WHOLE_LEASE));
    const named = new Set(current.map(s => s.aliquot));
    // This approval restates every portion.
    if (current.length && (named.has(WHOLE_LEASE) || hasAll(named, before.keys()))) problem = null;
    if (!hasAll(seen, letters) && current.length && current.length < batch.length) {
      problem = `the division into portions approved ${approved} takes effect on more than one date`;
    }
    seen = batch.some(s => s.aliquot === WHOLE_LEASE) ? letters : new Set([...letters, ...seen]);
    for (const same of groupBy(current, s => s.approved).values()) {
      const codes = new Set(same.map(s => s.aliquot));
      if (codes.has(WHOLE_LEASE) && codes.size > 1) {
        problem = `the approval of ${approved} lists owners both for the whole lease and for a portion of it`;
      }
    }
    const redrawn = current.some(s => before.has(s.aliquot) && s.wording !== before.get(s.aliquot).wording);
    if (redrawn && !named.has(WHOLE_LEASE) && !hasAll(named, before.keys())) {
      problem = `the approval of ${approved} redraws one portion and does not restate the others`;
    }
    for (const s of current) {
      if (s.aliquot === WHOLE_LEASE) state = new Map();
      else state.delete(WHOLE_LEASE);
      state.set(s.aliquot, s);
    }
  }
  if (problem) return unclear(problem);
  if (state.size === 1 && !state.has(WHOLE_LEASE)) {
    return unclear(`owners are listed for portion ${[...state.keys()][0]} only, not for the rest of the lease`);
  }
  for (const chosen of state.values()) {
    if (chosen.conflict) return unclear(chosen.conflict);
    for (const other of sets) {
      const sameGround = chosen.aliquot === other.aliquot || chosen.aliquot === WHOLE_LEASE || other.aliquot === WHOLE_LEASE;
      if (sameGround && other.effective > on && other.approved < chosen.approved) {
        return unclear(`the assignment effective ${chosen.effective} was approved after the one effective ${other.effective}, `
          + 'so the record does not show the owners between those dates');
      }
    }
  }
  return { sets: [...state.values()].sort((a, b) => compareText(a.aliquot, b.aliquot)), problem: null };
}

/** Why the owner sets still open at retrieval disagree with the present-owner file, or null. */
function presentMismatch(sets, present) {
  const same = sets.length === present.size
    && sets.every(s => present.has(s.aliquot) && shareKeys(s.rows) === shareKeys(present.get(s.aliquot).filter(hasInterest)));
  return same ? null : 'the last dated owner record differs from the present-owner table, which lists no date for the change';
}

// --- Holders over time -----------------------------------------------------

const holdingKey = (set, row) => JSON.stringify([set.aliquot, set.wording, row.company, round5(row.share || 0)]);

/** Holders over time of one lease in the snapshot. */
class LeaseHolders {
  constructor(snapshot, lease) {
    this.snapshot = snapshot;
    this.lease = lease;
    this.refusal = null; // [status, message] when no date can be answered
    this.start = null;
    this.end = null;
    this.intervals = []; // { start, sets, problem, keys }: spans of dates over which the recorded owners do not change
    this.build(readLease(snapshot, lease));
  }

  refuse(status, message) {
    this.refusal = [status, message];
  }

  build({ register, lab, present, sets }) {
    const statuses = (lab.length ? lab : register).map(row => row.status);
    const all = codes => statuses.length > 0 && statuses.every(status => codes.has(status));
    if (all(NOT_ISSUED)) return this.refuse('not_in_force', 'the lease was never issued');
    if (!sets.length) return this.refuse('not_determinable', `${DATED} has no owner record`);
    if (sets.some(s => s.effective === null || s.approved === null)) {
      return this.refuse('not_determinable', 'an owner record of this lease has no effective or approval date, so its place in the sequence is unknown');
    }
    this.start = (register.length ? register : lab).map(row => parseDate(row.effective)).filter(Boolean).sort()[0] ?? null;
    if (this.start === null) return this.refuse('not_determinable', 'the source gives no lease effective date');
    const ended = all(ENDED);
    if (ended) this.end = lab.map(row => parseDate(row.expiry)).filter(Boolean).sort().at(-1) ?? null;

    const points = new Set([this.start, ...sets.map(s => s.effective).filter(day => day > this.start)]);
    for (const start of [...points].sort()) {
      if (this.end !== null && start > this.end) break;
      this.intervals.push({ start, ...setsOn(sets, start) });
    }
    const last = this.intervals.at(-1);
    if (this.end === null && last.problem === null) {
      last.problem = ended ? 'the lease has ended but the source gives no end date' : presentMismatch(last.sets, present);
      if (last.problem) last.sets = [];
    }
    for (const interval of this.intervals) interval.keys = new Set(interval.sets.flatMap(s => s.rows.map(row => holdingKey(s, row))));
    return undefined;
  }

  /** First and last day of a holding that is in the interval at index. */
  span(key, index) {
    let first = index;
    let last = index;
    while (first > 0 && this.intervals[first - 1].keys.has(key)) first -= 1;
    while (last + 1 < this.intervals.length && this.intervals[last + 1].keys.has(key)) last += 1;
    let { start } = this.intervals[first];
    let startBasis = first === 0 ? 'lease effective date' : 'assignment effective date';
    if (first > 0 && this.intervals[first - 1].problem) {
      const opens = this.intervals[first].sets.some(s => s.effective === start && s.rows.some(row => holdingKey(s, row) === key));
      if (!opens) [start, startBasis] = [null, 'not determinable'];
    }
    const next = this.intervals[last + 1];
    let end = [null, 'present owner at retrieval'];
    if (next) end = next.problem ? [null, 'not determinable'] : [next.start, 'next assignment effective date'];
    else if (this.end !== null) end = [this.end, 'lease ended'];
    return { start_date: start, start_basis: startBasis, end_date: end[0], end_basis: end[1] };
  }

  holder(set, row, index) {
    const [name, nameRecord] = companyName(this.snapshot, row.company, set.effective);
    return {
      assignee: name,
      company_number: row.company || null,
      share_pct: row.share,
      aliquot: set.aliquot || null,
      aliquot_description: set.description,
      ...this.span(holdingKey(set, row), index),
      effective_date: set.effective,
      approval_date: approvalDay(set),
      source_file: DATED,
      source_record: row.ordinal,
      source_sha256: this.snapshot.about.members[DATED].sha256,
      joined_records: nameRecord,
    };
  }

  answer(status, message, holders = []) {
    let text = message;
    if (status === 'not_determinable' || status === 'not_in_force') text = `No holder is given for ${this.lease}: ${message}.`;
    else if (message) text = `${this.lease}: ${message}; this is not a full owner list.`;
    return { lease_number: this.lease, status, message: text, holders };
  }

  /** The holders on a date, or a status and message that says why none is given. */
  on(when) {
    if (this.refusal) return this.answer(...this.refusal);
    if (when < this.start) return this.answer('not_in_force', `the lease took effect on ${this.start}`);
    if (this.end !== null && when > this.end) return this.answer('not_in_force', `the lease ended on ${this.end}`);
    const index = this.intervals.filter(interval => interval.start <= when).length - 1;
    const { sets, problem } = this.intervals[index];
    if (problem) return this.answer('not_determinable', problem);
    const holders = sets.flatMap(s => s.rows.map(row => this.holder(s, row, index)));
    const wrong = sets.filter(s => !addsUp(s.total));
    if (!wrong.length) return this.answer('listed', null, holders);
    const totals = wrong.map(s => `portion ${s.aliquot}: ${Number(round5(s.total).toPrecision(6))} %`).join(', ');
    return this.answer('shares_do_not_add_up', `the listed shares do not add up to 100 % (${totals})`, holders);
  }

  /** Every recorded holding with its dates, and the spans of dates that cannot be answered. */
  periods() {
    if (this.refusal) return { ...this.answer(...this.refusal), gaps: [] };
    const holders = [];
    const gaps = [];
    this.intervals.forEach(({ start, sets, problem }, index) => {
      if (problem) {
        const after = this.intervals[index + 1];
        gaps.push({ start_date: start, end_date: after ? after.start : this.end, message: problem });
        return;
      }
      const earlier = index ? this.intervals[index - 1].keys : new Set();
      for (const s of sets) for (const row of s.rows) if (!earlier.has(holdingKey(s, row))) holders.push(this.holder(s, row, index));
    });
    const wrong = this.intervals.some(interval => interval.sets.some(s => !addsUp(s.total)));
    const message = wrong ? 'on some dates the listed shares do not add up to 100 %' : null;
    return { ...this.answer(wrong ? 'shares_do_not_add_up' : 'listed', message, holders), gaps };
  }
}

// --- 100 % check -----------------------------------------------------------

/** Owner lists of a lease, by portion, whose shares do not add up to 100 %, with the reason. */
function interestFailures(snapshot, lease) {
  const { present, sets } = readLease(snapshot, lease);
  const found = [];
  const add = (member, aliquot, effective, approved, sum, reason) => found.push({
    lease_number: lease, source_file: member, aliquot, effective_date: effective, approval_date: approved, total_pct: round5(sum), reason,
  });
  for (const [aliquot, rows] of [...present].sort(([a], [b]) => compareText(a, b))) {
    if (addsUp(total(rows))) continue;
    const unique = [...new Map(rows.map(row => [row.raw, row])).values()];
    const repeated = unique.length < rows.length && addsUp(total(unique));
    add(PRESENT, aliquot, null, null, total(rows), repeated ? 'source repeats identical owner records' : 'source shares do not add up');
  }
  for (const s of sets) {
    if (addsUp(s.total)) continue;
    const parts = sets.filter(p => p.aliquot === s.aliquot && approvalDay(p) === approvalDay(s) && !addsUp(p.total));
    const split = parts.length > 1 && addsUp(parts.reduce((sum, p) => sum + p.total, 0));
    add(DATED, s.aliquot, s.effective, approvalDay(s), s.total,
      split ? 'source records one owner list in parts with different dates' : 'source shares do not add up');
  }
  return found;
}

module.exports = {
  DATED, PRESENT, COMPANIES, parseDate, parseApproval, parsePercent, clean, companyName, LeaseHolders, interestFailures,
};
