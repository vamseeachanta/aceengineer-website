'use strict';

// Port of digitalmodel.hydrodynamics.diffraction.long_wave_limits.wavenumber.
// Same starting value, Newton step and stopping rule as the Python function.
const { RefusedInput } = require('./common');
const { exceeds, below } = require('../limits');

const GRAVITY = 9.80665;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['period_s', 'water_depth_m'],
  properties: {
    period_s: { type: 'number', minimum: 0.1, maximum: 90000, description: 'Wave period T in seconds [s], not ms, as seen by a fixed observer in still water' },
    water_depth_m: { type: 'number', minimum: 0.01, maximum: 12000, description: 'Still-water depth h [m]' },
    gravity_m_s2: { type: 'number', minimum: 9.7, maximum: 9.9, description: 'Gravitational acceleration g [m/s2]. Default 9.80665' },
  },
};

function waveNumber(omega, depth, gravity) {
  // Solve x tanh(x) = omega^2 h / g for x = k h.
  const target = omega * omega / gravity * depth;
  let x = target < 1 ? Math.sqrt(target) : target;
  for (let i = 0; i < 100; i += 1) {
    const t = Math.tanh(x);
    const step = (x * t - target) / (t + x * (1 - t * t));
    x -= step;
    if (Math.abs(step) <= 1e-15 * Math.max(1, x)) break;
  }
  return x / depth;
}

const unitChecks = [
  {
    field: 'period_s', unit: 's', low: 1, high: 30,
    basis: 'wind waves and swell; infragravity waves, tsunamis and tides are longer, from minutes to a day',
    hint: 'A period in ms must be divided by 1000. For a long wave entered on purpose the result stands.',
  },
];

function compute(args) {
  const { period_s: period, water_depth_m: depth } = args;
  const gravity = args.gravity_m_s2 === undefined ? GRAVITY : args.gravity_m_s2;
  const omega = 2 * Math.PI / period;
  const k = waveNumber(omega, depth, gravity);
  const wavelength = 2 * Math.PI / k;
  const deepWavelength = gravity * period * period / (2 * Math.PI);
  const relativeDepth = depth / wavelength;
  const result = {
    wave_number_rad_per_m: k,
    wavelength_m: wavelength,
    phase_speed_m_s: wavelength / period,
    angular_frequency_rad_s: omega,
    kh: k * depth,
    depth_to_wavelength: relativeDepth,
    deep_water_wavelength_m: deepWavelength,
    wavelength_to_deep_water_wavelength: wavelength / deepWavelength,
    wavelength_to_shallow_water_wavelength: wavelength / (period * Math.sqrt(gravity * depth)),
  };
  if (!Object.values(result).every(v => Number.isFinite(v) && v > 0)) {
    throw new RefusedInput('Wave number or wavelength falls outside the numeric range of this screen');
  }
  let regime = 'intermediate';
  if (exceeds(relativeDepth, 0.5)) regime = 'deep';
  else if (below(relativeDepth, 0.05)) regime = 'shallow';
  result.depth_regime = regime;
  return {
    result,
    method: 'Solve the linear dispersion relation ω² = g k tanh(k h) for k by Newton iteration, with ω = 2π/T. '
      + 'Wavelength L = 2π/k and phase speed c = L/T. The deep-water wavelength is L0 = g T²/(2π) '
      + 'and the shallow-water wavelength is T sqrt(g h).',
    references: ['Linear (Airy) wave theory, dispersion relation ω² = g k tanh(k h) (digitalmodel wavenumber)'],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: 'bb41176db30a370ebfc59edf892e3fd067f7672f',
      section: 'wavenumber',
      note: 'Linear wave theory. Depth regimes use the conventional limits h/L > 1/2 (deep) and h/L < 1/20 (shallow).',
    }],
    assumptions: [
      'Small-amplitude regular wave over a flat bed with no current. The period is the intrinsic period in still water.',
      'Wave height does not enter the calculation. Steep or near-breaking waves are longer than this result.',
    ],
    validity_range: [
      'The wave number holds at any depth within linear theory. The regime label only says which limit applies.',
      'Tool limits are 0.1 to 90000 s period, 0.01 to 12000 m depth and 9.7 to 9.9 m/s2 gravity.',
      'Surface tension is neglected, so the result does not apply to ripples a few centimetres long.',
    ],
    warnings: regime === 'deep' ? [] : [
      'The depth is not deep water (h/L is at most 1/2). Use wavelength_m, not deep_water_wavelength_m.',
    ],
  };
}

module.exports = {
  name: 'wave_number',
  title: 'Wave number and wavelength in finite depth (linear wave theory)',
  description:
    'Solve the linear wave dispersion relation ω² = g k tanh(k h) for a wave period in s and water depth in m. '
    + 'Returns wave number in rad/m, wavelength in m, phase speed in m/s, h/L, the deep, intermediate or shallow regime '
    + 'and the ratios to the deep- and shallow-water wavelengths. Use it instead of g T²/(2π) in finite depth. '
    + 'Wave height, current and breaking are not included. '
    + 'Supply the wave period and the water depth. Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.hydrodynamics.diffraction.long_wave_limits.wavenumber'],
  source: 'mcp-server/tools/wave-number.js',
  links: {},
  example: { period_s: 10, water_depth_m: 20 },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    instructions: {
      text: 'linear-wave wavelength in finite depth',
    },
    label: {
      text: 'wavelength',
      intro: 'find a wavelength in finite water depth',
    },
    page: {
      summary:
        'Wave number, wavelength and phase speed from wave period and water depth. The result includes '
        + 'h/L, the deep, intermediate or shallow regime and the ratio to the deep-water wavelength. '
        + 'Wave height and current are not included.',
      basis: 'Linear wave theory as implemented by digitalmodel',
      example:
        'What are the wavelength and phase speed of a 10 s wave in 20 m of water? How far off is the '
        + 'deep-water wavelength at that depth?',
    },
  },
};
