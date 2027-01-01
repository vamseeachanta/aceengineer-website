'use strict';

// Fs/Rp punch-through risk zone of a spudcan in strong-over-weak soil. Port of
// digitalmodel.geotechnical.spudcan_punch_through_risk.punch_through_risk_zone (#7713, #8628).
const SOURCE = 'Jack-up conference 2025, Paper 13, Table 1 (zones) and Table 2 (29 case histories)';
const STATUS = 'proposed for ISO 19905-4 and was not accepted by the full ISO committee at publication (abstract note)';
// [zone, risk, inclusive upper Fs bound in hundredths] for Rp <= 1.0; zone 4 is the rest.
const ZONES = [[1, 'High', 100n], [2, 'Moderate to High', 135n], [3, 'Low to Moderate', 150n]];
const LIMITS = [
  'The accuracy of the supplied Qmax and Qmin governs the zone (paper, Cautions).',
  'Geohazards, footprints, boulders, consolidation during a preload halt and dynamic loads are not considered (paper, Cautions).',
  'A High zone is not the sole basis to reject a jack-up (paper, Cautions).',
];

const kn = (description, min) => ({ type: 'number', [min ? 'minimum' : 'exclusiveMinimum']: 0, maximum: 1e6, description });

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['q_max_kn', 'q_min_kn', 'preload_kn'],
  properties: {
    q_max_kn: kn('Peak Qmax, strong layer [kN]'),
    q_min_kn: kn('Minimum Qmin, weak layer [kN]', true),
    preload_kn: kn('Maximum preload VLo [kN]'),
  },
};

// Qmin > Qmax is answered (zone not established, as the engine does), not refused.
const crossCheck = () => null;

// Read the same decimal digits as Decimal(str(load)) in digitalmodel. Give
// all three loads the same scale so the chart comparisons are exact.
function integerLoads(loads) {
  const parts = loads.map(load => {
    const [mantissa, exponent] = load.toExponential().split('e');
    const digits = mantissa.replace('.', '');
    return { digits, places: digits.length - 1 - Number(exponent) };
  });
  const scale = Math.max(...parts.map(p => p.places));
  return parts.map(p => BigInt(p.digits) * 10n ** BigInt(scale - p.places));
}

// Match the engine's 28 significant decimal digits and half-even rounding
// before converting to a JSON number. Never use the rounded value for a zone.
function ratio(load, preload) {
  if (load === 0n) return 0;
  let exponent = load.toString().length - preload.toString().length;
  if (exponent >= 0) preload *= 10n ** BigInt(exponent);
  else load *= 10n ** BigInt(-exponent);
  if (load < preload) {
    load *= 10n;
    exponent -= 1;
  }
  const scaled = load * 10n ** 27n;
  let digits = scaled / preload;
  const twiceRemainder = 2n * (scaled % preload);
  if (twiceRemainder > preload || (twiceRemainder === preload && digits % 2n)) digits += 1n;
  return Number(`${digits}e${exponent - 27}`);
}

function compute(a) {
  const [peak, minimum, preload] = integerLoads([a.q_max_kn, a.q_min_kn, a.preload_kn]);
  const fs = ratio(peak, preload);
  const rp = ratio(minimum, preload);
  const strongOverWeak = minimum <= peak;
  let zone = null;
  let risk = 'not established';
  if (strongOverWeak) {
    zone = 4;
    risk = 'Low';
    if (minimum <= preload) {
      const hit = ZONES.find(([, , upper]) => 100n * peak <= upper * preload);
      if (hit) [zone, risk] = hit;
    }
  }
  const notes = [];
  if (!strongOverWeak) notes.push('Qmin > Qmax: not strong over weak; outside the chart (Fig. 5h).');
  if (5n * peak < 2n * preload) {
    notes.push('Fs below 0.4 is about where the stillwater load falls for most rigs; hull buoyancy then limits '
      + 'punch-through damage (paper).');
  }
  if (5n * minimum < preload) notes.push('Rp below 0.2 represents soil conditions the paper calls unlikely.');
  return {
    result: { fs, rp, zone, risk, strong_over_weak: strongOverWeak, notes },
    method: 'Fs = Qmax / VLo and Rp = Qmin / VLo. For Rp <= 1.0, Table 1 gives zone 1 High for Fs <= 1.00, '
      + 'zone 2 Moderate to High for 1.00 < Fs <= 1.35 and zone 3 Low to Moderate for 1.35 < Fs <= 1.50. '
      + 'Zone 4 Low applies when Fs > 1.50 or Rp > 1.0. Qmin > Qmax falls outside the chart. '
      + `The chart is ${STATUS}.`,
    references: [SOURCE],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: 'main',
      section: 'geotechnical.spudcan_punch_through_risk.punch_through_risk_zone',
      note: 'Research screen. In digitalmodel all 29 Table 2 case histories reproduce the published Fs and Rp within 0.005. '
        + 'Qmax and Qmin are not computed here; they come from a load-penetration curve the caller supplies.',
    }],
    assumptions: [
      'Qmax is the peak capacity of the strong layer, Qmin the minimum capacity of the weak layer below it, and VLo the '
        + 'maximum preload, all on one spudcan; any one force unit gives the same Fs and Rp.',
      'Education only, not site advice.',
    ],
    validity_range: LIMITS,
    warnings: [],
  };
}

// Jack-up conference 2025, Paper 13 Table 2, case history 1: D = 12.1 m, Qmax 27 MN, Qmin 21 MN, VLo 35.5 MN (Fs 0.76, Rp 0.59).
const EXAMPLE = { q_max_kn: 27000, q_min_kn: 21000, preload_kn: 35500 };

module.exports = {
  name: 'spudcan_punch_through_risk_zone',
  listTitle: 'Spudcan punch-through risk zone',
  title: 'Spudcan punch-through risk zone (Fs and Rp)',
  description: 'Spudcan punch-through Fs, Rp and risk zone 1 to 4 from Qmax, Qmin and preload. Jack-up conference 2025, Paper 13, Table 1.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.geotechnical.spudcan_punch_through_risk.punch_through_risk_zone'],
  source: 'mcp-server/tools/spudcan-punch-through-risk-zone.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'published example',
      comparator: 'Jack-up conference 2025, Paper 13, Table 2, cases 1, 5, 6 and 24. In case 1, Fs = 27/35.5 '
        + 'and Rp = 21/35.5 round to 0.76 and 0.59. Table 1 gives zone 1 (High).',
    },
    known_limits: [...LIMITS, 'The paper reports that the full ISO committee had not accepted the proposed zones.'],
  },
  catalog: {
    label: { text: 'spudcan punch-through risk zone (Fs, Rp)', intro: 'rate the punch-through risk of a spudcan from its peak, minimum and preload' },
    page: {
      summary: 'Fs = Qmax/VLo, Rp = Qmin/VLo and the four punch-through risk zones of Jack-up conference 2025, Paper 13 for a jack-up '
        + 'spudcan in strong-over-weak soil. The zones are proposed for ISO 19905-4 and not accepted. Research screen.',
      basis: 'Jack-up conference 2025, Paper 13, Table 1, as implemented by digitalmodel',
      example: 'A spudcan load-penetration curve peaks at 27 MN in the crust and falls to 21 MN in the soft clay. The preload '
        + 'is 35.5 MN. What is the punch-through risk zone?',
    },
  },
};
