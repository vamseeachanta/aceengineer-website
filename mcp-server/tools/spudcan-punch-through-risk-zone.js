'use strict';

// Fs/Rp punch-through risk zone of a spudcan in strong-over-weak soil. Port of
// digitalmodel.geotechnical.spudcan_punch_through_risk.punch_through_risk_zone (#8628).
// Fs = Qmax / VLo, Rp = Qmin / VLo and the four zones of Hossain, Menzies, Bhardwaj and Wong (2025) Table 1.

// spudcan_punch_through_risk.SOURCE, STATUS, ZONES and LIMITS.
const SOURCE = 'Hossain, Menzies, Bhardwaj and Wong (2025), Jack-up conference 2025, Paper 13, Table 1 (zones) and Table 2 '
  + '(29 case histories)';
const STATUS = 'proposed for ISO 19905-4; not accepted by the full ISO committee (paper, abstract note)';
// [zone, risk, inclusive upper Fs bound in hundredths] for Rp <= 1.0; zone 4 is the rest.
const ZONES = [[1, 'High', 100n], [2, 'Moderate to High', 135n], [3, 'Low to Moderate', 150n]];
const LIMITS = [
  'Qmax and Qmin are inputs; their accuracy governs the zone (paper, Cautions).',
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

// Match digitalmodel's Decimal(str(load)). Cross-multiply in common decimal units so
// an exact threshold and a load just above it stay distinct even if division rounds.
function loadUnits(loads) {
  const parts = loads.map(load => {
    const [digits, exponent = 0] = String(load).split('e');
    const [whole, fraction = ''] = digits.split('.');
    return { units: BigInt(whole + fraction), places: fraction.length - exponent };
  });
  const scale = Math.max(...parts.map(p => p.places));
  return parts.map(p => p.units * 10n ** BigInt(scale - p.places));
}

function compute(a) {
  const [peak, minimum, preload] = loadUnits([a.q_max_kn, a.q_min_kn, a.preload_kn]);
  const hit = ZONES.find(([, , upper]) => 100n * peak <= upper * preload);
  const fs = hit && 100n * peak === hit[2] * preload ? Number(hit[2]) / 100 : a.q_max_kn / a.preload_kn;
  const rp = a.q_min_kn / a.preload_kn;
  const strongOverWeak = a.q_min_kn <= a.q_max_kn;
  let zone = null;
  let risk = 'not established';
  if (strongOverWeak) {
    zone = 4;
    risk = 'Low';
    if (minimum <= preload && hit) [zone, risk] = hit;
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
    method: 'Fs = Qmax / VLo and Rp = Qmin / VLo (Hossain et al. 2025, modifying the McClelland Engineers 1983 and Senner '
      + '1993 charts). Table 1: zone 1 High Fs <= 1.00 and Rp <= 1.0; zone 2 Moderate to High 1.00 < Fs <= 1.35 and '
      + 'Rp <= 1.0; zone 3 Low to Moderate 1.35 < Fs <= 1.50 and Rp <= 1.0; zone 4 Low Fs > 1.50 and/or Rp > 1.0. '
      + `Status: ${STATUS}.`,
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

// Hossain et al. (2025) Table 2, case history 1: D = 12.1 m, Qmax 27 MN, Qmin 21 MN, VLo 35.5 MN (Fs 0.76, Rp 0.59).
const EXAMPLE = { q_max_kn: 27000, q_min_kn: 21000, preload_kn: 35500 };

module.exports = {
  name: 'spudcan_punch_through_risk_zone',
  listTitle: 'Spudcan punch-through risk zone',
  title: 'Spudcan punch-through risk zone (Fs and Rp)',
  description: 'Spudcan punch-through Fs, Rp and risk zone 1 to 4 from Qmax, Qmin and preload, Hossain et al. (2025).',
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
      comparator: 'Hossain et al. (2025), Paper 13, Table 2 case 1 gives Fs 0.76 and Rp 0.59, zone 1 by Table 1. '
        + 'Hand checks cover the inclusive Fs limits of 1.00, 1.35 and 1.50.',
    },
    known_limits: [STATUS, ...LIMITS],
  },
  catalog: {
    label: { text: 'spudcan punch-through risk zone (Fs, Rp)', intro: 'rate the punch-through risk of a spudcan from its peak, minimum and preload' },
    page: {
      summary: 'Fs = Qmax/VLo, Rp = Qmin/VLo and the four punch-through risk zones of Hossain et al. (2025) for a jack-up '
        + 'spudcan in strong-over-weak soil. The zones are proposed for ISO 19905-4 and not accepted. Research screen.',
      basis: 'Hossain, Menzies, Bhardwaj and Wong (2025), Jack-up conference, Paper 13, Table 1, as implemented by digitalmodel',
      example: 'A spudcan load-penetration curve peaks at 27 MN in the crust and falls to 21 MN in the soft clay; the preload '
        + 'is 35.5 MN. What is the punch-through risk zone?',
    },
  },
};
