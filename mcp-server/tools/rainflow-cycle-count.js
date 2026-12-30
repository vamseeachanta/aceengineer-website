'use strict';

// Rainflow cycle count of a stress history, with a stress-range histogram in the form sn_fatigue_life takes.
// Port of digitalmodel.fatigue.rainflow.rainflow_count (pyLife 2.3 FourPointDetector with flush=False, then the
// residual reversals as half cycles) and digitalmodel.fatigue.rainflow.stress_histogram (numpy.histogram on
// explicit edges). The order of the cycles is the order digitalmodel returns them in.
const { RefusedInput } = require('./common');

const MAX_POINTS = 5000;
const DEFAULT_BINS = 20;
const SN_MAX_BINS = 200; // maxItems of stress_histogram in sn_fatigue_life

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['stress_history_mpa'],
  properties: {
    stress_history_mpa: {
      type: 'array',
      minItems: 2,
      maxItems: MAX_POINTS,
      items: { type: 'number', minimum: -10000, maximum: 10000, description: '[MPa]' },
      description: 'Stress values in time order [MPa]',
    },
    bin_width_mpa: {
      type: 'number', exclusiveMinimum: 0, maximum: 10000,
      description: 'Histogram bin width; bins start at 0. Default: 20 equal bins over the counted ranges [MPa]',
    },
  },
};

/** pylife.stress.rainflow.general.find_turns for a signal without NaN: indices of peaks, valleys and plateau turns. */
function findTurns(samples) {
  const diffs = [];
  for (let i = 1; i < samples.length; i += 1) diffs.push(samples[i] - samples[i - 1]);
  const turn = new Array(Math.max(diffs.length - 1, 0)).fill(false);
  for (let i = 0; i + 1 < diffs.length; i += 1) if (diffs[i] * diffs[i + 1] < 0) turn[i] = true;
  // Plateaus: a run of equal samples between a rise and a fall (or a fall and a rise) turns at its first sample.
  const dup = diffs.map(d => (d === 0 ? 1 : 0));
  let starts = [];
  let ends = [];
  for (let j = 0; j + 1 < dup.length; j += 1) {
    const edge = dup[j + 1] - dup[j];
    if (edge > 0) starts.push(j);
    else if (edge < 0) ends.push(j);
  }
  if (starts.length && ends.length) {
    if (ends[0] < starts[0]) ends = ends.slice(1);
    if (starts[starts.length - 1] > ends[ends.length - 1]) starts = starts.slice(0, -1);
    starts.forEach((s, k) => { if (diffs[s] * diffs[ends[k] + 1] < 0) turn[s] = true; });
  }
  const index = [];
  turn.forEach((t, i) => { if (t) index.push(i + 1); });
  return index;
}

/** pylife fourpoint_loop: closed loops (from, to) and the residual turning points, for one chunk. */
function fourPoint(turns) {
  const loops = [];
  const res = [0, 1].filter(k => k < turns.length);
  let i = 2;
  while (i < turns.length) {
    if (res.length < 3) {
      res.push(i);
      i += 1;
      continue;
    }
    const a = turns[res[res.length - 3]];
    const b = turns[res[res.length - 2]];
    const c = turns[res[res.length - 1]];
    const d = turns[i];
    const bc = Math.abs(b - c);
    if (bc <= Math.abs(a - b) && bc <= Math.abs(c - d)) {
      loops.push([b, c]);
      res.length -= 2;
      continue;
    }
    res.push(i);
    i += 1;
  }
  return { loops, residuals: res.map(k => turns[k]) };
}

/** digitalmodel rainflow_count: rows of range, mean and count (1.0 full, 0.5 half). */
function rainflowCount(history) {
  const turns = [history[0], ...findTurns(history).map(k => history[k]), history[history.length - 1]];
  const { loops, residuals } = fourPoint(turns);
  const rows = loops.map(([from, to]) => ({ range: Math.abs(to - from), mean: (to + from) / 2, count: 1.0 }));
  for (let k = 0; k + 1 < residuals.length; k += 1) {
    const range = Math.abs(residuals[k + 1] - residuals[k]);
    if (range === 0) continue; // a constant history has no reversal (digitalmodel #5965)
    rows.push({ range, mean: (residuals[k] + residuals[k + 1]) / 2, count: 0.5 });
  }
  return { rows, residuals };
}

/** numpy.linspace(lo, hi, n + 1) as numpy computes it. */
function linspace(lo, hi, n) {
  const step = (hi - lo) / n;
  const edges = [];
  for (let k = 0; k <= n; k += 1) edges.push(k * step + lo);
  edges[n] = hi;
  return edges;
}

/** digitalmodel stress_histogram on explicit edges: numpy.histogram, last bin closed, empty bins dropped. */
function histogram(rows, edges) {
  const sums = new Array(edges.length - 1).fill(0);
  const last = edges.length - 1;
  for (const row of rows) {
    if (row.range === 0) continue;
    let bin;
    if (row.range === edges[last]) bin = last - 1;
    else {
      // numpy searchsorted(edges, x, 'right') - 1
      let lo = 0;
      let hi = edges.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (edges[mid] <= row.range) lo = mid + 1; else hi = mid;
      }
      bin = lo - 1;
    }
    sums[bin] += row.count;
  }
  return sums.map((cycles, k) => ({ stress_range_mpa: (edges[k] + edges[k + 1]) / 2, cycles }))
    .filter(bin => bin.cycles > 0);
}

/** Bin edges: from 0 in steps of the width when one is given, else digitalmodel's 20 equal bins. */
function binEdges(ranges, width) {
  const lo = Math.min(...ranges);
  let hi = Math.max(...ranges);
  if (width === undefined) {
    // numpy.isclose(lo, hi) with its default tolerances.
    if (Math.abs(lo - hi) <= 1e-8 + 1e-5 * Math.abs(hi)) hi = lo + 1.0;
    return linspace(lo, hi, DEFAULT_BINS);
  }
  let n = Math.max(1, Math.ceil(hi / width));
  // n x width can round below hi (30 x 4.09 = 122.69999999999999 < 122.7): add the bin that covers it.
  while (n * width < hi) n += 1;
  if (n > 1000) {
    throw new RefusedInput(`bin_width_mpa gives ${n} bins for the largest range; give a bin width of at least `
      + `${hi / 1000} MPa (at most 1000 bins)`);
  }
  const edges = [];
  for (let k = 0; k <= n; k += 1) edges.push(k * width);
  return edges;
}

function compute(args) {
  const history = args.stress_history_mpa;
  const width = args.bin_width_mpa;
  const { rows, residuals } = rainflowCount(history);
  if (!rows.length) {
    throw new RefusedInput('stress_history_mpa has no reversal: give a history with at least two different values');
  }
  const ranges = rows.map(row => row.range);
  const edges = binEdges(ranges, width);
  const bins = histogram(rows, edges);
  const warnings = bins.length > SN_MAX_BINS
    ? [`the histogram has ${bins.length} occupied bins and sn_fatigue_life takes at most ${SN_MAX_BINS} bins: `
      + 'give a larger bin_width_mpa before passing it on']
    : [];
  const fullCycles = rows.filter(row => row.count === 1.0).length;
  const halfCycles = rows.length - fullCycles;
  return {
    result: {
      cycles: rows.map(row => ({ stress_range_mpa: row.range, mean_stress_mpa: row.mean, count: row.count })),
      full_cycles: fullCycles,
      half_cycles: halfCycles,
      total_cycles: fullCycles + 0.5 * halfCycles,
      max_stress_range_mpa: Math.max(...ranges),
      residual_turning_points_mpa: residuals,
      stress_histogram: bins,
      bin_edges_mpa: edges,
    },
    method: 'Turning points of the history, then four-point rainflow counting: each closed loop is one cycle, and '
      + 'the reversals left in the residual are counted as half cycles. The histogram sums the counts by '
      + 'stress range into bins (last bin closed on the right); empty bins are left out.',
    references: [
      'Rainflow counting as digitalmodel fatigue.rainflow.rainflow_count (pyLife 2.3 FourPointDetector), following '
        + 'the rainflow procedure of ASTM E1049-85 (Reapproved 2017), Sec. 5.4.4, and its worked history '
        + '[-2, 1, -3, 5, -1, 3, -4, 4, -2]',
      'Histogram as digitalmodel fatigue.rainflow.stress_histogram',
    ],
    assumptions: [
      'The values are stresses in MPa in time order. The cycle count itself works in any one unit, but the '
        + 'histogram is labelled for sn_fatigue_life, which takes MPa.',
      'Stress ranges only: the mean stress of each cycle is reported but not used in the histogram.',
      'Residual reversals at the end of the history count as half cycles; the history is not repeated or closed.',
    ],
    validity_range: [
      `Tool limits are 2 to ${MAX_POINTS} values between -10,000 and 10,000 MPa, and at most 1,000 histogram bins.`,
      'A bin is represented by its centre: the damage of a histogram depends on the bin width.',
    ],
    warnings,
  };
}

const EXAMPLE = { stress_history_mpa: [-2, 1, -3, 5, -1, 3, -4, 4, -2], bin_width_mpa: 1 };

module.exports = {
  name: 'rainflow_cycle_count',
  title: 'Rainflow cycle count (stress histogram)',
  description: 'Rainflow cycle count of a stress history: range, mean and count per cycle, and a stress-range '
    + 'histogram that sn_fatigue_life takes.',
  inputSchema,
  crossCheck: () => null,
  compute,
  portedFrom: [
    'digitalmodel.fatigue.rainflow.rainflow_count',
    'digitalmodel.fatigue.rainflow.stress_histogram',
  ],
  source: 'mcp-server/tools/rainflow-cycle-count.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'published example',
      comparator: 'ASTM E1049-85 (Reapproved 2017) Sec. 5.4.4 worked history [-2, 1, -3, 5, -1, 3, -4, 4, -2]: '
        + 'range 3: 0.5, 4: 1.5, 6: 0.5, 8: 1.0 and 9: 0.5 cycles, as pinned in digitalmodel (#5054, #5171).',
    },
    known_limits: [
      'Stress ranges only: no mean-stress correction in the histogram.',
      'Residual reversals are half cycles; a repeated block history is not closed.',
    ],
  },
  catalog: {
    label: { text: 'rainflow cycle count', intro: 'count the stress cycles in a stress history' },
    page: {
      summary: 'Rainflow count of a stress history: range, mean and count of each cycle, and a stress-range '
        + 'histogram in the form sn_fatigue_life takes.',
      basis: 'four-point rainflow counting, as implemented by digitalmodel (ASTM E1049 worked example)',
      example: 'A weld sees the stress history -2, 1, -3, 5, -1, 3, -4, 4, -2 MPa. How many cycles of each '
        + 'stress range does rainflow counting give?',
    },
  },
};
