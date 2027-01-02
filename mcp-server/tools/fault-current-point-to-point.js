'use strict';

// Three-phase bolted fault current at a transformer secondary bus (transformer and utility source in series).
// Port of digitalmodel.power.protection.fault_current.fault_current_point_to_point (#8079, part of
// digitalmodel#8056), with the same order of arithmetic. Conductor runs, motor contribution and arc flash are
// not computed; X/R only from the caller's %R and %X.

const { atMost } = require('../limits');

const ROOT_THREE = Math.sqrt(3.0);

const REFERENCES = [
  'James Phillips, "Short-circuit calculations using transformer and source impedance", '
    + 'IAEI Magazine, July/August 2018: SCA_secondary = 100 FLA_secondary / (%Z_transformer + %Z_source); '
    + '%Z_source = 100 kVA_transformer / kVA_short-circuit',
  'IEEE 141 and IEEE 551 point-to-point method (locators not held here; the free article above is the comparator)',
  'Transformer impedance, utility short-circuit current and equipment ratings: caller supplied',
];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['transformer_kva', 'transformer_percent_z', 'secondary_volts_ll'],
  properties: {
    transformer_kva: { type: 'number', minimum: 1, maximum: 1e6, title: '[kVA]', description: 'Transformer rating [kVA]' },
    transformer_percent_z: { type: 'number', minimum: 0.01, maximum: 100, title: '[%]', description: 'Transformer impedance [%]' },
    secondary_volts_ll: { type: 'number', minimum: 1, maximum: 1e6, title: '[V]', description: 'Secondary L-L voltage [V]' },
    primary_volts_ll: {
      type: 'number', minimum: 1, maximum: 1e6,
      title: 'With utility current [V]', description: 'Primary L-L voltage [V], with the utility current',
    },
    primary_short_circuit_a: {
      type: 'number', minimum: 1, maximum: 1e7,
      title: '[A]', description: 'Utility fault current at primary [A]',
    },
    transformer_percent_r: {
      type: 'number', minimum: 0.001, maximum: 100,
      title: '[%]', description: 'Transformer resistance [%]',
    },
    transformer_percent_x: { type: 'number', minimum: 0.001, maximum: 100, title: '[%]', description: 'Transformer reactance [%]' },
    equipment_rating_a: {
      type: 'number', minimum: 1, maximum: 1e7,
      title: '[A]', description: 'Interrupting rating [A]',
    },
  },
};

function crossCheck(a) {
  if ((a.primary_volts_ll === undefined) !== (a.primary_short_circuit_a === undefined)) {
    return 'primary_volts_ll: give both primary_volts_ll and primary_short_circuit_a, or neither';
  }
  if ((a.transformer_percent_r === undefined) !== (a.transformer_percent_x === undefined)) {
    return 'transformer_percent_r: give both transformer_percent_r and transformer_percent_x, or neither';
  }
  return null;
}

function compute(a) {
  const kva = a.transformer_kva;
  const percentZ = a.transformer_percent_z;
  const fla = kva * 1000.0 / (ROOT_THREE * a.secondary_volts_ll);

  const warnings = [];
  let percentSource = null;
  let shortCircuitKva = null;
  let total = percentZ;
  if (a.primary_volts_ll === undefined) {
    warnings.push('source impedance not established (no utility short-circuit current); the bus '
      + 'fault current is the infinite-bus value, which is the higher figure');
  } else {
    shortCircuitKva = ROOT_THREE * a.primary_volts_ll * a.primary_short_circuit_a / 1000.0;
    percentSource = 100.0 * kva / shortCircuitKva;
    total = percentZ + percentSource;
    warnings.push('The fault current and rating margin assume equal impedance angles. '
      + 'The utility angle is unknown and the actual current may be higher.');
  }

  const fault = 100.0 * fla / total;
  const infinite = 100.0 * fla / percentZ;

  let xOverR = null;
  let stated = null;
  if (a.transformer_percent_r === undefined) {
    warnings.push('X/R not established: percent impedance alone does not give the resistance and '
      + 'reactance split, so no asymmetrical (momentary) current is reported');
  } else {
    const r = a.transformer_percent_r;
    const x = a.transformer_percent_x;
    xOverR = x / r;
    stated = Math.hypot(r, x);
    if (Math.abs(stated - percentZ) > 0.05 * percentZ) {
      warnings.push(`the stated %R and %X give |Z| = ${stated.toFixed(3)} %, more than 5 % from the `
        + `${percentZ.toFixed(3)} % entered; X/R is reported, the fault current uses %Z as entered`);
    }
  }

  let margin = null;
  let satisfied = null;
  if (a.equipment_rating_a === undefined) {
    warnings.push('no equipment rating given; the interrupting-rating check is not made');
  } else {
    margin = a.equipment_rating_a - fault;
    // digitalmodel#7106 F14: the rating check uses within_limit (equality to 1e-9 relative); atMost is its port.
    if (!atMost(fault, a.equipment_rating_a)) {
      satisfied = false;
    } else if (!atMost(infinite, a.equipment_rating_a)) {
      warnings.push('Rating adequacy is not established below the infinite-bus current.');
    } else if (stated !== null && !atMost(100.0 * fla / stated, a.equipment_rating_a)) {
      // Even a small discrepancy can reverse the check. Require both transformer descriptions to pass.
      warnings.push('Reconcile transformer %Z with %R and %X. The split gives an infinite-bus current '
        + 'above the rating, so rating adequacy is indeterminate.');
    } else {
      satisfied = true;
    }
  }

  warnings.push('screening value from the caller\'s data: motor contribution, transformer impedance '
    + 'tolerance, conductor runs to downstream buses, and single-phase, line-to-ground and '
    + 'arcing faults are not included; this is not a short-circuit study');

  return {
    result: {
      full_load_current_a: fla,
      source_percent_impedance: percentSource,
      total_percent_impedance: total,
      fault_current_a: fault,
      fault_current_infinite_source_a: infinite,
      short_circuit_kva: shortCircuitKva,
      x_over_r: xOverR,
      rating_margin_a: margin,
      rating_satisfied: satisfied,
    },
    method: 'Per-unit on the transformer base, voltages in V and currents in A. Secondary full-load current '
      + 'I_FL = 1000 kVA / (sqrt(3) V_LL). Utility source impedance %Z_source = 100 kVA / kVA_sc, '
      + 'with kVA_sc = sqrt(3) V_LL,primary I_SC,primary / 1000. For equal impedance angles the bolted three-phase '
      + 'fault current is I_SC = 100 I_FL / (%Z_transformer + %Z_source). The margin is the rating less this estimate. '
      + 'An adequate rating must cover the infinite-bus current I_SC = 100 I_FL / %Z_transformer '
      + 'using both entered %Z and the %R and %X split if given. x_over_r is the transformer X/R only.',
    references: [...REFERENCES],
    citations: [{
      code_id: 'IAEI Magazine', publisher: 'International Association of Electrical Inspectors', revision: 'July/August 2018',
      section: 'J. Phillips, "Short-circuit calculations using transformer and source impedance", worked example',
      note: 'Method and comparator as ported by digitalmodel power.protection.fault_current (#8079); no impedance or rating values held.',
    }],
    assumptions: [
      'Bolted three-phase fault at the transformer secondary terminals; no conductor run to the bus.',
      'Transformer %Z as entered, with no impedance tolerance band; no motor contribution.',
    ],
    validity_range: [
      'Screening of the available fault current at one secondary bus; not a short-circuit study and no equipment is qualified by it.',
      'Conductor runs (the f-factor step), single-phase, line-to-ground and arcing faults and arc-flash energy are not established here.',
      'The infinite-bus bound assumes passive resistive-inductive impedances. Circuit X/R and asymmetrical current are unknown.',
    ],
    warnings,
  };
}

// IAEI Magazine July/August 2018 worked example: 1500 kVA, 480 V, 5.75 % on a 13.2 kV primary with 6740 A available.
const EXAMPLE = { transformer_kva: 1500, transformer_percent_z: 5.75, secondary_volts_ll: 480, primary_volts_ll: 13200, primary_short_circuit_a: 6740 };

module.exports = {
  name: 'fault_current_point_to_point',
  listTitle: 'Fault current',
  title: 'Fault current at a transformer secondary bus (point-to-point, transformer and source)',
  description: 'Estimate 3-phase bolted fault current at a transformer secondary from kVA, %Z and utility current. Optional interrupting rating check. Transformer X/R is not established without %R and %X.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.power.protection.fault_current.fault_current_point_to_point'],
  source: 'mcp-server/tools/fault-current-point-to-point.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'published example',
      comparator: 'J. Phillips, "Short-circuit calculations using transformer and source impedance", IAEI Magazine, '
        + 'July/August 2018, worked example (the tool example): 26,835 A against the published 26,845 A, which the '
        + 'article reaches from rounded intermediates; 31,378 A with an infinite bus against 31,374 A '
        + '(review basis of the golden case).',
    },
    known_limits: [
      'Bolted fault at the secondary terminals: the conductor run to a downstream bus is not included, so the current at such a bus is lower than this result.',
      'No motor contribution: where motors feed the fault, the current is higher than this result.',
      'Transformer %Z as entered: a %Z below nameplate within its tolerance gives a higher current than this result.',
      'X/R and the asymmetrical current are not established without the transformer %R and %X.',
    ],
  },
  catalog: {
    label: { text: 'fault current at a transformer secondary bus', intro: 'check the available fault current against an equipment interrupting rating' },
    page: {
      summary: 'Secondary full-load current, utility source impedance on the transformer base, and the bolted three-phase '
        + 'fault current at the transformer secondary bus with the source and with an infinite bus, with an optional '
        + 'margin against the equipment interrupting rating the caller gives.',
      basis: 'point-to-point method, transformer and source impedance in series (IAEI Magazine, July/August 2018), as ported by digitalmodel',
      example: 'A 1500 kVA, 480 V transformer with 5.75 % impedance is fed from a 13200 V system with 6740 A of available '
        + 'short-circuit current. What is the fault current at the secondary bus, with the source and with an infinite bus?',
    },
  },
};
