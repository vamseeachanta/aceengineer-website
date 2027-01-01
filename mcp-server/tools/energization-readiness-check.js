'use strict';

// Energization readiness screen for one piece of data-center electrical or mechanical equipment.
// Port of digitalmodel.power.datacenter.commissioning.energization_readiness_check (#8082, #8249; part of
// digitalmodel#8066), with the same gates, gap texts and order. A ready verdict is a screening result, not a release to
// energize and not a sign-off. Locators are given to document and section name only: the engine holds no clause,
// section or table numbers, and no standard text, checklist table or test form is reproduced.
const { validate } = require('../validate');
const { RefusedInput } = require('./common');

// Source strings as digitalmodel main holds them (#9722): the contents of each document are assumed, because no table of
// contents or scope page was confirmed.
const ASHRAE_0 = 'ASHRAE Guideline 0, The Commissioning Process (phase structure and construction '
  + 'checklists; title and structure assumed, table of contents not confirmed)';
const ASHRAE_11 = 'ASHRAE Guideline 1.1, HVAC&R Technical Requirements for the Commissioning Process '
  + '(title and content assumed, table of contents not confirmed)';
const NETA_ATS = 'ANSI/NETA ATS, Standard for Acceptance Testing Specifications for Electrical Power '
  + 'Equipment and Systems (field acceptance tests; the visual and mechanical inspection '
  + 'and electrical test categories are assumed, table of contents not confirmed)';
const NFPA_70E = 'assumed project screening rule informed by NFPA 70E, Standard for Electrical '
  + 'Safety in the Workplace (electrically safe work condition, approach boundaries)';

// Assumed screening limit pending confirmation of the governing project limit (digitalmodel
// GROUND_RESISTANCE_THRESHOLD_OHM).
const GROUND_RESISTANCE_THRESHOLD_OHM = 5.0;

// Equipment type -> [discipline, acceptance records the energization gate requires], as digitalmodel holds them.
const EQUIPMENT = {
  switchgear: ['electrical', ['visual_and_mechanical_inspection', 'insulation_resistance', 'contact_resistance', 'protective_device_test', 'ground_resistance']],
  transformer: ['electrical', ['visual_and_mechanical_inspection', 'insulation_resistance', 'turns_ratio', 'ground_resistance']],
  ups: ['electrical', ['visual_and_mechanical_inspection', 'insulation_resistance', 'battery_acceptance', 'ground_resistance']],
  generator: ['electrical', ['visual_and_mechanical_inspection', 'insulation_resistance', 'protective_device_test', 'ground_resistance']],
  automatic_transfer_switch: ['electrical', ['visual_and_mechanical_inspection', 'insulation_resistance', 'contact_resistance', 'ground_resistance']],
  chiller: ['mechanical', ['visual_and_mechanical_inspection', 'motor_insulation_resistance', 'rotation_check', 'safety_interlock_test']],
  pump: ['mechanical', ['visual_and_mechanical_inspection', 'motor_insulation_resistance', 'rotation_check']],
  cooling_tower: ['mechanical', ['visual_and_mechanical_inspection', 'motor_insulation_resistance', 'rotation_check', 'safety_interlock_test']],
  air_handling_unit: ['mechanical', ['visual_and_mechanical_inspection', 'motor_insulation_resistance', 'rotation_check', 'safety_interlock_test']],
  crah: ['mechanical', ['visual_and_mechanical_inspection', 'motor_insulation_resistance', 'rotation_check']],
};
const TYPES = Object.keys(EQUIPMENT).sort();
const KNOWN_RECORDS = [...new Set(Object.values(EQUIPMENT).flatMap(([, records]) => records))].sort();

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['equipment_type', 'records_present', 'protection_set', 'as_builts'],
  properties: {
    equipment_type: { enum: TYPES },
    records_present: {
      type: 'array', maxItems: 32,
      items: { enum: KNOWN_RECORDS },
      title: 'Records on hand', description: 'Acceptance records on hand',
    },
    ground_ohm: {
      type: 'number', minimum: 0, maximum: 1e6,
      title: 'Measured, if any [ohm]', description: 'Measured ground resistance; omit if none [ohm]',
    },
    protection_set: {
      type: 'boolean', title: 'Applied', description: 'Protection or interlock settings applied',
    },
    as_builts: { type: 'boolean', title: 'With one-line, issued', description: 'As-builts and one-line issued' },
    ground_limit_ohm: {
      type: 'number', exclusiveMinimum: 0, maximum: 1e6,
      title: 'Default 5 [ohm]', description: 'Project limit, default 5 [ohm]',
    },
    safe_work_confirmed: {
      type: 'boolean', default: false,
      title: 'NFPA 70E, electrical; default false', description: 'NFPA 70E safe work condition confirmed (electrical), default false',
    },
  },
};

// math.isclose(a, b, rel_tol=1e-9) with abs_tol 0, as in digitalmodel.
const isClose = (a, b) => a === b || Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));

// Python f"{x:g}" for x >= 0 (and -0, which Python prints as -0): six significant digits rounded half to even on the exact binary value (toFixed rounds an
// exact tie up), trailing zeros removed, exponent form below 1e-4 or from 1e6.
function fmtG(x) {
  if (x === 0) return Object.is(x, -0) ? '-0' : '0';
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  const bits = view.getBigUint64(0);
  const biased = Number((bits >> 52n) & 0x7ffn);
  let mant = bits & ((1n << 52n) - 1n);
  let pow2 = biased - 1075;
  if (biased === 0) pow2 = -1074; else mant |= 1n << 52n;
  // x = digits / 10^places exactly.
  let digits;
  let places;
  if (pow2 >= 0) { digits = (mant << BigInt(pow2)).toString(); places = 0; } else {
    digits = (mant * 5n ** BigInt(-pow2)).toString(); places = -pow2;
  }
  let e = digits.length - 1 - places;
  let kept = digits.slice(0, 6);
  const rest = digits.slice(6);
  if (rest.length) {
    const half = '5'.padEnd(rest.length, '0');
    const up = rest > half || (rest === half && Number(kept[kept.length - 1]) % 2 === 1);
    if (up) {
      kept = (BigInt(kept) + 1n).toString();
      if (kept.length > 6) { kept = kept.slice(0, 6); e += 1; }
    }
  }
  kept = kept.padEnd(6, '0');
  const trim = t => (t.includes('.') ? t.replace(/0+$/, '').replace(/\.$/, '') : t);
  if (e < -4 || e >= 6) return `${trim(kept[0] + '.' + kept.slice(1))}e${e < 0 ? '-' : '+'}${String(Math.abs(e)).padStart(2, '0')}`;
  if (e < 0) return trim('0.' + '0'.repeat(-e - 1) + kept);
  return trim(kept.slice(0, e + 1) + '.' + kept.slice(e + 1));
}

// Direct calls take the inputSchema object: a known equipment type, up to 32 known records,
// boolean settings and as-builts flags, and an optional boolean safe-work flag. Ground inputs
// are finite numbers in ohms, reading [0, 1e6] and limit (0, 1e6]. Like the engine, direct
// calls treat null as omitted for these two fields only. The server rejects null before compute.
function compute(args) {
  const a = { ...args };
  if (a.ground_ohm == null) delete a.ground_ohm;
  if (a.ground_limit_ohm == null) delete a.ground_limit_ohm;
  // The schema walker uses forEach, which skips holes in a direct caller's sparse array.
  if (Array.isArray(a.records_present) && a.records_present.length <= inputSchema.properties.records_present.maxItems) {
    a.records_present = [...a.records_present];
  }
  const invalid = validate(inputSchema, a);
  if (invalid) throw new RefusedInput(invalid.replace(/^Input refused\. /, ''));

  const [discipline, required] = EQUIPMENT[a.equipment_type];
  const electrical = discipline === 'electrical';
  const present = new Set(a.records_present);
  const rGround = a.ground_ohm === undefined ? null : a.ground_ohm;
  const callerLimit = a.ground_limit_ohm !== undefined;
  const limit = callerLimit ? a.ground_limit_ohm : GROUND_RESISTANCE_THRESHOLD_OHM;
  const limitBasis = callerLimit ? 'caller: project specification' : 'screening default: assumed pending project confirmation';
  const safeWork = a.safe_work_confirmed === true;

  const recordSource = electrical ? NETA_ATS : ASHRAE_11;
  const gaps = [];
  const screeningWarnings = [];
  const sources = new Set([recordSource, ASHRAE_0]);
  const screensGround = required.includes('ground_resistance');

  for (const record of required) {
    if (present.has(record)) continue;
    if (record === 'ground_resistance') {
      gaps.push({ gap: 'ground_resistance: no ground resistance measurement record for this equipment', source: limitBasis });
      sources.add(limitBasis);
    } else {
      gaps.push({ gap: `${record}: acceptance record not present`, source: recordSource });
    }
  }

  if (!screensGround) {
    // The record set of this type has no ground resistance record, so the grounding screen does not apply: the value is
    // recorded only (digitalmodel #9722).
    if (rGround !== null) {
      screeningWarnings.push(`measured ground resistance ${fmtG(rGround)} ohm recorded but not screened: `
        + `the ${a.equipment_type} record set has no ground_resistance record`);
    }
  } else if (rGround === null && present.has('ground_resistance')) {
    // The record name alone leaves the criterion unevaluated; without the measured value the verdict cannot be ready.
    gaps.push({
      gap: `ground_resistance: no measured ground resistance value given, so the ${fmtG(limit)} ohm screen cannot be evaluated`,
      source: limitBasis,
    });
    sources.add(limitBasis);
  } else if (rGround !== null && rGround > limit && !isClose(rGround, limit)) {
    gaps.push({
      gap: `measured ground resistance ${fmtG(rGround)} ohm exceeds the screening limit of ${fmtG(limit)} ohm (${limitBasis})`,
      source: limitBasis,
    });
    sources.add(limitBasis);
  }

  if (!a.protection_set) {
    gaps.push({
      gap: electrical ? 'protective-device settings not applied from the approved coordination study'
        : 'safety and interlock set points not applied',
      source: recordSource,
    });
  }
  if (!a.as_builts) {
    gaps.push({ gap: 'as-built drawings and the one-line diagram not issued for this scope', source: ASHRAE_0 });
  }

  const energizedWorkGate = electrical
    ? 'assumed project screening rule: establish an electrically safe work condition and post the approach boundaries before any work inside the enclosure'
    : 'stored energy shall be isolated and the equipment locked out before any work inside the enclosure';
  if (electrical && !safeWork) {
    gaps.push({ gap: `safe_work_condition: not confirmed: ${energizedWorkGate}`, source: NFPA_70E });
  }
  if (electrical) sources.add(NFPA_70E);

  const notEstablished = [];
  if (rGround === null) {
    notEstablished.push('measured ground resistance value: not given, so the resistance screen was not performed');
  }
  if (!callerLimit) {
    notEstablished.push('project ground-resistance limit: not established. The assumed '
      + `${fmtG(limit)} ohm default needs confirmation against the project specification `
      + 'and the requirements of the authority having jurisdiction. A supporting '
      + 'standard edition and clause are not established.');
  }
  notEstablished.push('section, clause and table numbers of the cited standards: not checked in this run; add them from the governing edition');

  const methodReferences = [...sources].sort();
  const warnings = gaps.length
    ? [`not ready: ${gaps.length} gap${gaps.length === 1 ? '' : 's'} named in result.readiness_gaps`]
    : ['ready is a screening verdict on the records and gates given; it is not a release to energize and not a sign-off'];
  warnings.push(...screeningWarnings);
  warnings.push(...notEstablished.map(s => `not established: ${s}`));

  return {
    result: {
      equipment_type: a.equipment_type,
      discipline,
      required_records: [...required],
      missing_records: required.filter(r => !present.has(r)),
      ground_resistance_threshold_ohm: limit,
      ground_resistance_limit_basis: limitBasis,
      ready: gaps.length === 0,
      readiness_gaps: gaps,
      screening_warnings: screeningWarnings,
      energized_work_gate: energizedWorkGate,
      safe_work_gate_applies: electrical,
      sign_off: false,
      not_established: notEstablished,
    },
    method: 'Gate screen for one piece of equipment: each acceptance record the equipment type requires must be present '
      + '(credited to NETA ATS for electrical equipment, its test categories assumed, and to ASHRAE Guideline 1.1 for '
      + 'mechanical equipment, its content assumed); where the type requires a ground resistance record, the measured '
      + 'value must be given and must not exceed the project limit (an assumed 5 ohm screening default, pending project '
      + 'confirmation, when none is given; equal within a relative 1e-9 passes); for a type with no ground resistance '
      + 'record a measured value is recorded but not screened, with a warning; protective-device or interlock settings '
      + 'must be applied (credited to NETA ATS for electrical and ASHRAE Guideline 1.1 for mechanical equipment, an '
      + 'assumed attribution); as-builts must be issued (ASHRAE Guideline 0, its content assumed); for electrical equipment the '
      + 'electrically safe work condition (an assumed project rule informed by NFPA 70E) must be confirmed. Ready means no gap is named.',
    references: methodReferences,
    assumptions: [
      'Each record named as present is an accepted record for this piece of equipment; the tool does not read the records.',
      'Acceptance values other than the ground resistance limit come from the project and the manufacturer and are not held.',
    ],
    validity_range: [
      'Screening of one piece of equipment before first energization; not a sign-off, not a commissioning authority\'s '
        + 'approval and not a substitute for the project commissioning plan.',
      'Equipment types: ' + TYPES.join(', ') + '.',
    ],
    warnings,
  };
}

// Synthetic switchgear with every record, a 2.4 ohm reading, settings applied, as-builts issued and the gate confirmed.
const EXAMPLE = {
  equipment_type: 'switchgear',
  records_present: ['visual_and_mechanical_inspection', 'insulation_resistance', 'contact_resistance', 'protective_device_test', 'ground_resistance'],
  ground_ohm: 2.4,
  protection_set: true,
  as_builts: true,
  safe_work_confirmed: true,
};

module.exports = {
  name: 'energization_readiness_check',
  title: 'Energization readiness screen (commissioning gates)',
  listTitle: 'Energization readiness',
  listDescription: 'Ready to energize one item or not, each gap named. Not a sign-off.',
  description: 'Ready or not ready to energize one switchgear, transformer, UPS, generator, ATS, chiller, pump, cooling tower, AHU or CRAH, with each missing record or gate named. Not a sign-off.',
  inputSchema,
  crossCheck: () => null,
  compute,
  portedFrom: ['digitalmodel.power.datacenter.commissioning.energization_readiness_check'],
  source: 'mcp-server/tools/energization-readiness-check.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The golden cases worked against the engine gate list by hand: switchgear needs visual and mechanical inspection, '
        + 'insulation resistance, contact resistance, protective-device test and ground resistance; with all five, 2.4 ohm '
        + 'against the assumed 5 ohm default, settings applied, as-builts issued and the safe work condition confirmed, no gap '
        + 'is named and the verdict is ready; leaving the confirmation at its default names one gap; a transformer at 7.5 ohm '
        + 'names the 7.5 > 5 ohm gap; a chiller at 7.5 ohm, which has no ground record, is ready with a recorded-but-not-screened '
        + 'warning. The golden values are digitalmodel power.datacenter.commissioning.energization_readiness_check at the '
        + 'commit named in the parity fixture. No published worked example is pinned.',
    },
    known_limits: [
      'The ground limit defaults to an assumed 5 ohm pending project confirmation; no standard edition or clause supports it.',
      'Records named as present are taken as passed; the tool does not read the records or their measured values.',
      'Acceptance values other than the ground resistance come from the project and the manufacturer and are not held.',
      'Clause, section and table numbers of the cited documents are not established.',
    ],
  },
  catalog: {
    label: { text: 'energization readiness of commissioning equipment', intro: 'list the records and gates still open before first energization' },
    page: {
      summary: 'Ready or not ready for one piece of data-center equipment, with a gap list naming each missing acceptance '
        + 'record, an unevaluated or exceeded ground resistance, unapplied settings, missing as-builts and an unconfirmed '
        + 'NFPA 70E safe work condition, each with its source document. A measured ground resistance on a type with no ground '
        + 'record (chiller, pump, cooling tower, air handling unit, CRAH) is recorded but not screened.',
      basis: 'ASHRAE Guideline 0 and Guideline 1.1 (content assumed), NETA ATS (test categories assumed) and NFPA 70E, cited by document name, with an assumed 5 ohm ground screen, as ported by digitalmodel',
      example: 'A switchgear line-up has its visual and mechanical, insulation resistance, contact resistance, protective '
        + 'device and ground resistance records, measures 2.4 ohm to ground, has its settings applied and its as-builts issued, and the '
        + 'electrically safe work condition is confirmed. Is it ready to energize?',
    },
  },
};
