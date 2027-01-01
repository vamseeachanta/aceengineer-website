// Exact calculation for one pipe through the live Deckhand tools.
//
// The page's table answers between table sizes by interpolation. When the
// reader asks, this module asks the read-only Deckhand server
// (same origin, /api/mcp) for the checks it has tools for, and finds the wall at
// which each tool's own utilisation is 1. Starting from the interpolated wall,
// a log-log secant step (utilisation ~ t^-n) converges in two to four calls.
//
// Covered: API RP 1111 burst (pipe_burst), API RP 1111 collapse and its ASME
// repeats (pipe_collapse, seamless f_o 0.70), API RP 1111 propagation and its
// ASME repeats (propagating_buckle), DNV pressure containment
// (pipe_pressure_containment_dnv), DNV collapse (ovality_collapse, with the
// page applying gamma_SC 1.14 and gamma_m 1.15), ASME B31.4 and B31.8 pressure
// (pipe_wall_thickness, which gives the wall directly).
// Not covered: DNV propagation. No live tool gives it yet.
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LinePipeExact = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ENDPOINT = '/api/mcp';
  const RHO_G = 1025 * 9.81 / 1e6; // MPa per metre of seawater, as in the table
  const externalFactor = pipe => pipe.safety === 'high' ? 1.26 : 1.14;
  const TOLERANCE = 5e-7; // stop when the tool's utilisation is within this of 1
  const MAX_CALLS = 6;

  const NOT_COVERED = [{ index: 5, code: 'DNV-ST-F101', state: 'propagation' }];

  // A tools/call over HTTP. Returns the tool's `result` object or throws.
  function httpCaller(fetchImpl, endpoint = ENDPOINT) {
    let id = 0;
    return async function call(name, args) {
      id += 1;
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }),
      });
      let body = null;
      try { body = await response.json(); } catch (e) { body = null; }
      if (response.status === 429) {
        const wait = body && body.error && body.error.data ? body.error.data.retry_after_s : null;
        throw new Error('The Deckhand server is busy (rate limit). Try again' + (wait ? ' in ' + wait + ' s.' : ' in a minute.'));
      }
      if (!body || body.error) throw new Error((body && body.error && body.error.message) || 'HTTP ' + response.status);
      const result = body.result || {};
      if (result.isError) {
        const text = (result.content && result.content[0] && result.content[0].text) || 'the tool refused the input';
        throw new Error(text.slice(0, 300));
      }
      const content = result.structuredContent || JSON.parse(result.content[0].text);
      return content;
    };
  }

  // Utilisation of wall t_mm for each ratio check, as the tool reports it.
  function ratioChecks(pipe) {
    const D = pipe.od_mm / 1000;
    const pe = RHO_G * pipe.depth_m;
    return [
      {
        indices: [0], code: 'API-RP-1111', state: 'pressure', tool: 'pipe_burst', exponent: 1,
        args: t => ({ outside_diameter_m: D, wall_thickness_m: t / 1000, smys_mpa: pipe.smys_mpa,
          smts_mpa: pipe.smts_mpa, burst_design_factor: 0.9, net_internal_pressure_mpa: pipe.pressure_mpa,
          pressure_type: 'design_pressure' }),
        ratio: out => out.result.utilisation,
      },
      {
        indices: [1, 7, 10], code: 'API-RP-1111', state: 'collapse', tool: 'pipe_collapse', exponent: 2.5,
        args: t => ({ outside_diameter_m: D, wall_thickness_m: t / 1000, smys_mpa: pipe.smys_mpa,
          youngs_modulus_mpa: 207000, poisson_ratio: 0.3, manufacturing: 'seamless', water_depth_m: pipe.depth_m }),
        ratio: out => out.result.utilisation,
      },
      {
        indices: [2, 8, 11], code: 'API-RP-1111', state: 'propagation', tool: 'propagating_buckle', exponent: 2.4,
        args: t => ({ outside_diameter_m: D, wall_thickness_m: t / 1000, smys_mpa: pipe.smys_mpa,
          water_depth_m: pipe.depth_m, seawater_density_kg_m3: 1025 }),
        ratio: out => out.result.external_to_arrestor_limit_ratio,
      },
      {
        indices: [3], code: 'DNV-ST-F101', state: 'pressure', tool: 'pipe_pressure_containment_dnv', exponent: 1,
        args: t => ({ outside_diameter_m: D, wall_thickness_m: t / 1000, smys_mpa: pipe.smys_mpa,
          smts_mpa: pipe.smts_mpa, safety_class: pipe.safety || 'normal', fabrication_tolerance_pct: 12.5,
          design_pressure_mpa: pipe.pressure_mpa }),
        ratio: out => out.result.design_pressure_to_maop,
      },
      {
        indices: [4], code: 'DNV-ST-F101', state: 'collapse', tool: 'ovality_collapse', exponent: 2.5,
        // System collapse on t1, the wall less 12.5 % fabrication tolerance.
        args: t => ({ outside_diameter_m: D, wall_thickness_m: 0.875 * t / 1000, smys_mpa: pipe.smys_mpa,
          youngs_modulus_mpa: 207000, poisson_ratio: 0.3, ovality_fraction: 0.005 }),
        ratio: out => pe * externalFactor(pipe) * 1.15 / out.result.collapse_pressure_mpa,
      },
    ].filter(check => check.state === 'pressure' ||
      (pipe.component !== 'inner' && !(pipe.arrestors && check.state === 'propagation')));
  }

  async function solve(call, check, start, od) {
    const lo = check.tool === 'ovality_collapse' ? 1 / 0.875 : 1; // the tools take walls from 1 mm
    const hi = od / 2 - 0.5;
    const clamp = t => Math.min(hi, Math.max(lo, t));
    const steps = [];
    let t = clamp(start);
    let prev = null;
    for (let n = 0; n < MAX_CALLS; n++) {
      const out = await call(check.tool, check.args(t));
      const r = check.ratio(out);
      if (!(r > 0) || !Number.isFinite(r)) throw new Error(check.tool + ' gave no utilisation');
      steps.push({ wall_mm: t, utilisation: r, commit: out.code && out.code.commit });
      if (Math.abs(r - 1) <= TOLERANCE) break;
      let exponent = check.exponent;
      if (prev && prev.wall_mm !== t && prev.utilisation !== r) {
        const fitted = -Math.log(r / prev.utilisation) / Math.log(t / prev.wall_mm);
        if (fitted > 0.1 && fitted < 10) exponent = fitted;
      }
      prev = { wall_mm: t, utilisation: r };
      const next = clamp(t * r ** (1 / exponent));
      if (next === t) break; // at a tool limit
      t = next;
    }
    const last = steps[steps.length - 1];
    return { wall_mm: last.wall_mm, utilisation: last.utilisation, converged: Math.abs(last.utilisation - 1) <= TOLERANCE,
      calls: steps.length, steps, commit: last.commit };
  }

  // pipe: {od_mm, smys_mpa, smts_mpa, pressure_mpa, depth_m}; starts: required
  // walls by check index from the table (null where it has none).
  async function exact(call, pipe, starts = []) {
    const results = [];
    const startFor = indices => {
      const known = indices.map(i => starts[i]).find(v => typeof v === 'number' && v > 0);
      return known || pipe.od_mm / 30;
    };
    for (const check of ratioChecks(pipe)) {
      try {
        const solved = await solve(call, check, startFor(check.indices), pipe.od_mm);
        results.push({ indices: check.indices, code: check.code, state: check.state, tool: check.tool, ...solved });
      } catch (error) {
        results.push({ indices: check.indices, code: check.code, state: check.state, tool: check.tool, error: error.message });
      }
    }
    try {
      const out = await call('pipe_wall_thickness', {
        design_pressure_mpa: pipe.pressure_mpa, outside_diameter_mm: pipe.od_mm, corrosion_allowance_mm: 0,
        mill_undertolerance_fraction: 0, smys_mpa: pipe.smys_mpa,
        b31_4: { design_factor: 0.72, joint_factor: 1 },
        b31_8: { design_factor: 0.72, joint_factor: 1, temperature_derating_factor: 1 },
      });
      for (const [code, index] of [['ASME B31.4', 6], ['ASME B31.8', 9]]) {
        const row = out.result.codes.find(c => c.code === code);
        results.push({ indices: [index], code: code.replace(' ', '-'), state: 'pressure', tool: 'pipe_wall_thickness',
          wall_mm: row.nominal_thickness_mm, utilisation: 1, converged: true, calls: index === 6 ? 1 : 0,
          commit: out.code && out.code.commit });
      }
    } catch (error) {
      for (const [code, index] of [['ASME-B31.4', 6], ['ASME-B31.8', 9]]) {
        results.push({ indices: [index], code, state: 'pressure', tool: 'pipe_wall_thickness', error: error.message });
      }
    }
    // The tools solve for zero loss. Apply the same reserve as the map,
    // retaining the actual wall at which the tool reported utilisation.
    if (pipe.ca) {
      for (const r of results) {
        if (r.error) continue;
        r.base_mm = r.wall_mm;
        r.wall_mm += pipe.ca / (r.code === 'DNV-ST-F101' ? 0.875 : 1);
        if (r.wall_mm >= pipe.od_mm / 2) {
          r.error = 'No bore remains after the loss reserve.';
          delete r.wall_mm;
        }
      }
    }
    return { results, not_covered: pipe.component === 'inner' || pipe.arrestors ? [] : NOT_COVERED, calls: results.reduce((n, r) => n + (r.calls || 0), 0) };
  }

  // A prompt the reader can paste into an AI assistant connected to Deckhand.
  function prompt(pipe) {
    const n = v => String(Number(v.toPrecision(6)));
    const inner = pipe.component === 'inner';
    const label = pipe.component ? 'pipe-in-pipe ' + pipe.component + ' pipe' : 'single pipe';
    return [
      'Using Deckhand, check this seamless ' + label + ' with',
      `outside diameter ${n(pipe.od_mm)} mm, grade ${pipe.grade} (SMYS ${n(pipe.smys_mpa)} MPa, SMTS ${n(pipe.smts_mpa)} MPa),`,
      `${pipe.component === 'carrier' ? 'annulus ' : ''}design pressure ${n(pipe.pressure_mpa)} MPa against zero gauge pressure.`,
      'Find the walls for API RP 1111 burst (burst design factor 0.90 at design pressure),',
      `DNV pressure containment (${pipe.safety || 'normal'} safety class, 12.5% fabrication tolerance),`,
      'ASME B31.4 and B31.8 (F 0.72, joint and temperature factors 1).',
      inner ? 'Dry annulus. Omit sea loads on the inner pipe.' :
        `Check empty collapse at ${n(pipe.depth_m)} m (1025 kg/m3, E 207 GPa, Poisson 0.3), API seamless and DNV ovality_collapse on 87.5% wall with 0.5% ovality, dividing resistance by ${externalFactor(pipe)} x 1.15.`,
      inner || pipe.arrestors ? 'Exclude propagation.' : 'Check API propagating buckle with arrestor factor 0.80.',
      `Solve at zero loss, then add a ${pipe.ca || 0} mm reserve (divide the reserve by 0.875 for DNV pressure and collapse).`,
      'Report each wall in mm and utilisation. Say which checks no tool covers.',
    ].join(' ');
  }

  return { exact, prompt, httpCaller, ratioChecks, NOT_COVERED, ENDPOINT };
}));
