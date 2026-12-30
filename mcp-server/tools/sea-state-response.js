'use strict';

// Short-term response of a floating unit in one sea state from a table of RAO amplitude against wave period.
// Port of digitalmodel.hydrodynamics.wave_spectra.WaveSpectra (jonswap, pierson_moskowitz, band check and
// renormalisation), the one-sea-state grid of digitalmodel.hydrodynamics.seakeeping.operability_analysis,
// seakeeping.compute_response_spectrum, spectral_moments and significant_amplitude, and
// digitalmodel.orcawave.motion_statistics.short_term_statistics.

const { RefusedInput } = require('./common');

const G = 9.81; // WaveSpectra.g
const STEP_PER_PEAK = 0.01; // seakeeping.SPECTRUM_STEP_PER_PEAK
const REFERENCE_PEAK_MULTIPLE = 50; // wave_spectra._REFERENCE_BAND_PEAK_MULTIPLE
const REFERENCE_POINTS = 20001; // wave_spectra._REFERENCE_BAND_POINTS
const EULER_GAMMA = 0.5772156649015329;
// Tool rule (review of #473): mpm + 0.5772 m0 / mpm is an asymptote in N. It falls with N below N = e^(0.5772/2) = 1.33
// and diverges as N -> 1, so a short exposure would give a larger expected maximum than a long one. digitalmodel
// refuses only N <= 1.
// Tool rule (review of #658, round 3): both forms are large-N approximations of the largest of N independent
// Rayleigh peaks, F_N(x) = (1 - exp(-x^2 / 2 m0))^N. Against the mode and mean of F_N (computed with mpmath) the most
// probable largest is -4.13 % at 10 cycles, -2.63 % at 20, -1.99 % at 33 and -0.48 % at 1,439; the expected largest
// is +1.90 %, +1.49 %, +1.24 % and +0.39 %. Both errors shrink as N grows, and both are within 2 % from 33 cycles
// (the most probable largest crosses -2 % at 32.75), so the tool asks for 33 response cycles and keeps the
// digitalmodel formulas.
const MIN_CYCLES = 33;
const MAX_ERROR_PERCENT = 2;
// Tool rule: digitalmodel rescales the energy in the table's band to Hs, so the response variance is scaled by
// 1 / share. Below 95 % that is more than +5.3 % in variance (+2.6 % in amplitude), so the table is refused.
const MIN_SHARE = 0.95;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['hs_m', 'tp_s', 'spectrum', 'rao', 'rao_unit', 'exposure_hours'],
  properties: {
    hs_m: { type: 'number', exclusiveMinimum: 0, maximum: 25, description: '[m]' },
    tp_s: { type: 'number', minimum: 2, maximum: 30, description: '[s]' },
    spectrum: { enum: ['jonswap', 'pierson_moskowitz'] },
    gamma: { type: 'number', minimum: 1, maximum: 7, description: 'JONSWAP only [dimensionless]' },
    rao: {
      type: 'array', minItems: 3, maxItems: 200,
      items: {
        type: 'object', additionalProperties: false, required: ['period_s', 'amplitude'],
        properties: {
          period_s: { type: 'number', minimum: 1, maximum: 100, description: '[s]' },
          amplitude: { type: 'number', minimum: 0, maximum: 1000, description: '[rao_unit]' },
        },
      },
    },
    rao_unit: { enum: ['m/m', 'deg/m'] },
    exposure_hours: { type: 'number', exclusiveMinimum: 0, maximum: 24, description: '[h]' },
  },
};

const plain = v => String(Number(v.toPrecision(4)));

function crossCheck(args) {
  if (args.spectrum === 'jonswap' && args.gamma === undefined) return 'gamma is required for a JONSWAP spectrum (3.3 is the mean JONSWAP value; 1 gives the Pierson-Moskowitz shape)';
  if (args.spectrum === 'pierson_moskowitz' && args.gamma !== undefined) return 'gamma applies to a JONSWAP spectrum only; omit it for pierson_moskowitz';
  const periods = args.rao.map(r => r.period_s).sort((a, b) => a - b);
  for (let i = 1; i < periods.length; i++) {
    if (periods[i] === periods[i - 1]) return `rao: the period ${plain(periods[i])} s appears twice. Give one amplitude per period`;
  }
  return null;
}

// numpy.linspace: start + i * step, with the last point set to stop.
function linspace(start, stop, n) {
  const step = (stop - start) / (n - 1);
  const out = Array.from({ length: n }, (_, i) => start + i * step);
  out[n - 1] = stop;
  return out;
}

// numpy.trapezoid.
function trapezoid(y, x) {
  let sum = 0;
  for (let i = 1; i < x.length; i++) sum += (x[i] - x[i - 1]) * (y[i] + y[i - 1]) / 2;
  return sum;
}

// numpy.interp on ascending xp (values outside are not asked for: the grids share their end points).
function interp(x, xp, fp) {
  const out = new Array(x.length);
  let j = 0;
  for (let i = 0; i < x.length; i++) {
    while (j < xp.length - 2 && x[i] > xp[j + 1]) j++;
    if (x[i] === xp[j]) out[i] = fp[j];
    else if (x[i] === xp[j + 1]) out[i] = fp[j + 1];
    else out[i] = fp[j] + (fp[j + 1] - fp[j]) * (x[i] - xp[j]) / (xp[j + 1] - xp[j]);
  }
  return out;
}

// 4-point Gauss-Legendre nodes on [-1, 1] and their weights: exact for a polynomial of degree 7.
const GAUSS_NODES = [-0.8611363115940526, -0.3399810435848563, 0.3399810435848563, 0.8611363115940526];
const GAUSS_WEIGHTS = [0.3478548451374538, 0.6521451548625461, 0.6521451548625461, 0.3478548451374538];

// m0, m2 and m4 of S_r = |RAO|^2 S with both factors linear in w between the grid points. On each interval
// w^n |RAO|^2 S has degree n + 3 (at most 7 for m4), so 4-point Gauss-Legendre integrates it exactly.
// The trapezoid rule on the nodes overestimates a narrow resonance: +12.9 % in m0 (+6.3 % in amplitude) for one unit RAO point
// between two zeros (review of #658; digitalmodel seakeeping.operability_analysis integrates m0 exactly).
function responseMoments(grid, rao, wave) {
  const m = [0, 0, 0];
  for (let i = 1; i < grid.length; i++) {
    const a = grid[i - 1], h = grid[i] - a;
    for (let k = 0; k < 4; k++) {
      const t = (GAUSS_NODES[k] + 1) / 2;
      const w = a + t * h;
      const r = rao[i - 1] + t * (rao[i] - rao[i - 1]);
      const s = wave[i - 1] + t * (wave[i] - wave[i - 1]);
      const f = GAUSS_WEIGHTS[k] * h / 2 * r * r * s;
      m[0] += f;
      m[1] += f * w * w;
      m[2] += f * w ** 4;
    }
  }
  return m;
}

// numpy.union1d: sorted values of both, each once.
function union(a, b) {
  const all = [...a, ...b].sort((p, q) => p - q);
  return all.filter((v, i) => i === 0 || v !== all[i - 1]);
}

// WaveSpectra.jonswap / pierson_moskowitz before the band renormalisation.
function rawShape(args) {
  const wp = 2 * Math.PI / args.tp_s;
  const alpha = 5.0 / 16.0 * args.hs_m ** 2 * wp ** 4 / G ** 2;
  const jonswap = args.spectrum === 'jonswap';
  return w => {
    if (!(w > 0)) return 0;
    const pm = alpha * G ** 2 / w ** 5 * Math.exp(-1.25 * (wp / w) ** 4);
    if (!jonswap) return pm;
    const sigma = w <= wp ? 0.07 : 0.09;
    return pm * args.gamma ** Math.exp(-((w - wp) ** 2) / (2 * sigma ** 2 * wp ** 2));
  };
}

function compute(args) {
  const rows = [...args.rao].sort((p, q) => q.period_s - p.period_s);
  const raoFreqs = rows.map(r => 2 * Math.PI / r.period_s);
  const raoAmps = rows.map(r => r.amplitude);
  const wp = 2 * Math.PI / args.tp_s;
  const lo = raoFreqs[0], hi = raoFreqs[raoFreqs.length - 1];
  const tMin = rows[rows.length - 1].period_s, tMax = rows[0].period_s;
  const raw = rawShape(args);

  // Share of the spectrum energy inside the table's band (WaveSpectra._check_band_coverage).
  // Same operation order as operability_analysis: the point count is a ceiling and can sit on an integer.
  const step = STEP_PER_PEAK * 2.0 * Math.PI / args.tp_s;
  const n = Math.max(raoFreqs.length, Math.ceil((hi - lo) / step) + 1);
  const omega = linspace(lo, hi, n);
  const band = omega.map(raw);
  const reference = linspace(0, REFERENCE_PEAK_MULTIPLE * wp, REFERENCE_POINTS);
  const share = trapezoid(band, omega) / trapezoid(reference.map(raw), reference);
  const covered = `The RAO table covers periods ${plain(tMin)} to ${plain(tMax)} s, which hold ${(share * 100).toFixed(1)} % of the spectrum energy`;
  if (!(lo <= wp && wp <= hi)) {
    throw new RefusedInput(`rao: the table covers periods ${plain(tMin)} to ${plain(tMax)} s, which hold ${(share * 100).toFixed(1)} % of the spectrum energy, and misses the spectral peak at Tp = ${plain(args.tp_s)} s. `
      + 'Extend the table to periods on both sides of Tp');
  }
  if (!(share >= MIN_SHARE)) {
    throw new RefusedInput(`rao: the table covers periods ${plain(tMin)} to ${plain(tMax)} s, which hold ${(share * 100).toFixed(1)} % of the spectrum energy; at least ${MIN_SHARE * 100} % is needed. `
      + 'Extend the table to shorter and longer periods; amplitudes outside the table are not extrapolated');
  }

  // Band renormalisation to Hs (WaveSpectra._normalize_to_significant_height).
  const scale = args.hs_m ** 2 / 16.0 / trapezoid(band, omega);
  const sWave = band.map(s => s * scale);
  // One sea state of operability_analysis: both factors interpolated onto the union of the two grids.
  const grid = union(omega, raoFreqs);
  const raoOnGrid = interp(grid, raoFreqs, raoAmps);
  const sOnGrid = interp(grid, omega, sWave);
  const [m0, m2, m4] = responseMoments(grid, raoOnGrid, sOnGrid);
  if (!(m0 > 0 && m2 > 0 && m4 > 0)) {
    throw new RefusedInput('rao: every amplitude in the band of the sea state is zero, so there is no response. Check the table');
  }

  // motion_statistics.short_term_statistics.
  const sigma = Math.sqrt(m0);
  const tz = 2 * Math.PI * Math.sqrt(m0 / m2);
  const epsilon = Math.sqrt(Math.max(0, 1 - m2 ** 2 / (m0 * m4)));
  const durationS = args.exposure_hours * 3600;
  const cycles = durationS / tz;
  if (!(cycles >= MIN_CYCLES)) {
    throw new RefusedInput(`exposure_hours: ${plain(args.exposure_hours)} h holds ${plain(cycles)} response cycles of ${plain(tz)} s; the largest-response `
      + `estimate needs at least ${MIN_CYCLES}, so that its large-sample Rayleigh formulas are within ${MAX_ERROR_PERCENT} % of the `
      + 'finite-sample values. Give a longer exposure');
  }
  const mpm = sigma * Math.sqrt(2 * Math.log(cycles));
  const expected = mpm + EULER_GAMMA * sigma ** 2 / mpm;
  const unit = args.rao_unit === 'm/m' ? 'm' : 'deg';

  const warnings = [];
  if (epsilon > 0.6) {
    warnings.push(`The response is broad-banded (bandwidth ${plain(epsilon)}): the maxima assume Rayleigh peaks of a narrow-band response; check them against a peak distribution for this bandwidth.`);
  }
  return {
    result: {
      significant_amplitude: 2 * sigma,
      significant_double_amplitude: 4 * sigma,
      rms: sigma,
      most_probable_largest: mpm,
      expected_largest: expected,
      response_unit: unit,
      response_period_tz_s: tz,
      exposure_hours: args.exposure_hours,
      response_cycles: cycles,
      bandwidth_epsilon: epsilon,
      response_m0: m0,
      response_m2: m2,
      spectrum_share_covered: share,
      table_period_range_s: [tMin, tMax],
    },
    method: 'S_r(w) = |RAO(w)|^2 S(w) on the union of the RAO frequencies and a spectrum grid of at most 1 % of the peak frequency, '
      + 'both linearly interpolated by frequency; m_n = integral of w^n S_r dw, exact for the two interpolated factors (4-point Gauss-Legendre on each interval). Significant amplitude 2 sqrt(m0); '
      + 'Tz = 2 pi sqrt(m0/m2); N = duration / Tz; most probable largest sqrt(m0) sqrt(2 ln N); '
      + 'expected largest = most probable + 0.5772 m0 / most probable (narrow-band Rayleigh, large N: within '
      + `${MAX_ERROR_PERCENT} % of the finite-sample values from ${MIN_CYCLES} cycles).`,
    references: [
      'DNV-RP-C205, sections 3.5.1 and 3.5.2: Pierson-Moskowitz and JONSWAP spectra, as cited by digitalmodel',
      'Longuet-Higgins, M.S., On the statistical distribution of the heights of sea waves, J. Marine Research 11(3), 1952',
    ],
    assumptions: [
      `${covered}. The spectrum in that band is scaled to Hs = ${plain(args.hs_m)} m (m0 = Hs^2/16), as digitalmodel does; `
        + `this raises the response variance by ${((1 / share - 1) * 100).toFixed(1)} % against a full spectrum with zero RAO outside the table.`,
      `The RAO is the ${unit} per metre of wave amplitude, interpolated linearly in frequency between the rows and not extrapolated.`,
      'Long-crested waves from the one heading of the table; a linear, stationary response with Rayleigh-distributed peaks.',
      `The ${args.spectrum === 'jonswap' ? `JONSWAP spectrum (gamma ${plain(args.gamma)}, sigma 0.07 and 0.09)` : 'Pierson-Moskowitz spectrum'} uses g = 9.81 m/s^2.`,
    ],
    validity_range: [
      'A screening estimate for one sea state and one response. It approves no design and does not replace a motion analysis '
        + 'with the full RAO set, spreading and the operating limits.',
      `Tool limits: Hs to 25 m, Tp 2 to 30 s, 3 to 200 RAO rows of 1 to 100 s, duration to 24 h; the table must hold ${MIN_SHARE * 100} % of the spectrum energy, and the exposure ${MIN_CYCLES} response cycles (below that the large-N maxima differ from the finite-sample values by more than ${MAX_ERROR_PERCENT} %).`,
    ],
    warnings,
  };
}

// Invented heave RAO of a floating unit: small at short periods, rising to 1 m/m at long periods.
const EXAMPLE = {
  hs_m: 3,
  tp_s: 10,
  spectrum: 'jonswap',
  gamma: 3.3,
  rao: [
    { period_s: 3, amplitude: 0.02 }, { period_s: 4, amplitude: 0.05 }, { period_s: 6, amplitude: 0.1 },
    { period_s: 8, amplitude: 0.3 }, { period_s: 10, amplitude: 0.6 }, { period_s: 12, amplitude: 0.85 },
    { period_s: 14, amplitude: 0.95 }, { period_s: 16, amplitude: 1 }, { period_s: 20, amplitude: 1 },
    { period_s: 25, amplitude: 1 }, { period_s: 40, amplitude: 1 },
  ],
  rao_unit: 'm/m',
  exposure_hours: 3,
};

module.exports = {
  name: 'sea_state_response',
  title: 'Response in a sea state from an RAO table',
  description: 'Significant and largest response, Tz, in one JONSWAP or PM sea state from RAO vs period. Refuses a table below 95 % of the energy.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks: [],
  portedFrom: [
    'digitalmodel.hydrodynamics.wave_spectra.WaveSpectra.jonswap',
    'digitalmodel.hydrodynamics.wave_spectra.WaveSpectra.pierson_moskowitz',
    'digitalmodel.hydrodynamics.seakeeping.operability_analysis',
    'digitalmodel.hydrodynamics.seakeeping.compute_response_spectrum',
    'digitalmodel.hydrodynamics.seakeeping.significant_amplitude',
    'digitalmodel.orcawave.motion_statistics.short_term_statistics',
  ],
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  source: 'mcp-server/tools/sea-state-response.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Golden case 2 by hand: a 1 m/m RAO from 3 to 40 s in a Pierson-Moskowitz sea of Hs 3 m, Tp 10 s gives m0 = 3^2/16 '
        + '= 0.5625 m2 and significant amplitude 1.5 m; the band holds exp(-1.25 x 0.3^4) = 0.98993 of the energy; the most '
        + 'probable largest in 1,439 cycles is sqrt(2 x 0.5625 x ln 1439) = 2.860 m and the expected largest 2.974 m (Longuet-Higgins '
        + '1952). The JONSWAP share is checked against a Simpson integral of the DNV-RP-C205 shape. Other values are checked against '
        + 'digitalmodel seakeeping and motion_statistics by parity (7 cases, including the narrow-resonance regression of digitalmodel). No published worked example is pinned.',
    },
    known_limits: [
      'One long-crested sea state and one response; spreading, coupling between motions and the full RAO set are not covered.',
      'Linear RAO interpolation in frequency with no extrapolation: a table below 95 % of the spectrum energy is refused.',
      'The maxima assume narrow-band Rayleigh peaks; for a broad-banded response (warned) they are not established.',
      'The maxima use the large-N Rayleigh forms of digitalmodel: the most probable largest is low by 1.99 % at 33 cycles and 0.48 % at 1,439; the expected largest is high by 1.24 % and 0.39 %. Fewer than 33 cycles is refused.',
    ],
  },
  catalog: {
    label: { text: 'response in a sea state', intro: 'estimate a motion response in one sea state' },
    page: {
      summary: 'Significant amplitude, most probable and expected largest response and the response period of one motion in one '
        + 'JONSWAP or Pierson-Moskowitz sea state, from a table of RAO amplitude against period. A table that holds less than 95 % of '
        + 'the spectrum energy is refused, with the share it holds; the RAO is not extrapolated. Screening only.',
      basis: 'DNV-RP-C205 wave spectra and narrow-band Rayleigh statistics, as implemented by digitalmodel',
      example: 'An invented floating unit has a heave RAO that rises from 0.02 m/m at 3 s to 1 m/m from 16 s. Give its significant '
        + 'and expected largest heave in three hours of a JONSWAP sea with Hs 3 m, Tp 10 s and gamma 3.3.',
    },
  },
};
