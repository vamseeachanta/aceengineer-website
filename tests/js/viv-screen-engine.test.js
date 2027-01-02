// PR #264 round 6 (31 December 2026): the tool on the VIV article page.
// The page module (assets/js/viv-screen-engine.js) must give the same verdicts and
// numbers as eleven live calls of the Deckhand tool riser_viv_screen and eight runs of
// the digitalmodel free-span functions. The expected values are recorded in
// fixtures/viv-screen-comparisons.json; none of them is computed by the page.
const fs = require('fs');
const path = require('path');
const V = require('../../assets/js/viv-screen-engine.js');
const rec = require('./fixtures/viv-screen-comparisons.json');

const close = (a, b) => expect(Math.abs(a - b)).toBeLessThanOrEqual(1e-9 * Math.abs(b));

describe('direct calls reject invalid cases before giving a verdict', () => {
  const riser = { ...rec.riser_defaults, ...rec.risers[0].inputs };
  const span = { ...rec.span_defaults, length_m: 34, od_m: 0.2731, wall_m: 0.0127, speed_m_s: 0.1 };
  const invalid = [NaN, Infinity, -Infinity, null, undefined, false, true, '', '1', '0,025', '1+2i',
    new Date(0), new Int32Array([1]), { valueOf: () => 1 }, { value: 1, masked: true }];

  describe.each([['riser', V.riserScreen, riser], ['span', V.spanScreen, span]])('%s', (_, screen, inputs) => {
    test.each(['length_m', 'od_m', 'wall_m', 'youngs_modulus_mpa', 'steel_kg_m3', 'contents_kg_m3'])(
      '%s must be positive', key => {
        for (const value of [0, -1]) expect(() => screen({ ...inputs, [key]: value })).toThrow(key);
      });
    test('wall must leave a positive bore', () => {
      for (const wall_m of [inputs.od_m / 2, inputs.od_m]) {
        expect(() => screen({ ...inputs, wall_m })).toThrow('wall_m');
      }
    });
    test('refuses a wall too thin to distinguish the bore from the outside diameter', () => {
      expect(() => screen({ ...inputs, wall_m: Number.MIN_VALUE })).toThrow('wall_m');
    });
    test('an empty object cannot give a verdict', () => {
      expect(() => screen({})).toThrow(/finite number/);
    });
    test.each(Object.keys(inputs).filter(key => key !== 'profile'))('%s must be a finite number', key => {
      const { [key]: omitted, ...incomplete } = inputs;
      expect(() => screen(incomplete)).toThrow(key);
      for (const value of invalid) {
        expect(() => screen({ ...inputs, [key]: value })).toThrow(key);
      }
    });
  });

  test('span current can be zero but cannot be negative', () => {
    expect(V.spanScreen({ ...span, speed_m_s: 0 }).answer).toBe('clear');
    expect(V.spanScreen({ ...span, speed_m_s: 1 }).answer).toBe('act');
    expect(() => V.spanScreen({ ...span, speed_m_s: -1 })).toThrow('speed_m_s');
  });

  test('riser checks the speed at every station and permits a zero alongside a current', () => {
    expect(V.riserScreen({ ...riser, profile: [[0, 0], [1500, 1]] }).shown.vrLow).toBe(0);
    for (const profile of [[[0, -1]], [[0, 1], [100, -0.1]], [[0, 0]], [[0, 1], [100, 3.1]]]) {
      expect(() => V.riserScreen({ ...riser, profile })).toThrow(/profile/);
    }
  });

  test('riser depths are in range and increase strictly', () => {
    for (const profile of [[[-1, 1]], [[0, 1], [0, 2]], [[100, 1], [0, 2]], [[10001, 1]]]) {
      expect(() => V.riserScreen({ ...riser, profile })).toThrow(/profile/);
    }
  });

  test.each([
    ['tension_kn', -1], ['ca', -1], ['nu_m2_s', 0], ['damping', -1], ['exposure', 0],
    ['exposure', 1.1], ['design_life_years', 0], ['dff', 0], ['power_in', 0], ['power_in', 1],
  ])('riser refuses %s = %s', (key, value) => {
    expect(() => V.riserScreen({ ...riser, [key]: value })).toThrow(key);
  });

  test.each([
    ['gap_m', -1], ['structural_damping', -1], ['hydro_damping', -1], ['gamma_k', 0],
    ['gamma_on_il', 0], ['gamma_on_cf', 0], ['speed_m_s', 3.1], ['length_m', 301],
  ])('span refuses %s = %s', (key, value) => {
    expect(() => V.spanScreen({ ...span, [key]: value })).toThrow(key);
  });

  test.each(['depth', 'speed'])('checks every profile %s, including a fully missing column', column => {
    const i = column === 'depth' ? 0 : 1;
    const missing = riser.profile.map(pair => i === 0 ? [, pair[1]] : [pair[0]]);
    expect(() => V.riserScreen({ ...riser, profile: missing })).toThrow(/profile/);
    for (const value of invalid) {
      const station = [1500, 0.1];
      station[i] = value;
      expect(() => V.riserScreen({ ...riser, profile: [[0, 1], station] })).toThrow(/profile/);
    }
  });

  test.each([
    ['absent', undefined], ['null', null], ['empty', []], ['text', '0 1'],
    ['missing station', [[0, 1], , [100, 0.1]]], ['null station', [null]],
    ['extra column', [[0, 1, 2]]], ['text station', ['01']],
  ])('refuses an invalid profile (%s)', (_, profile) => {
    expect(() => V.riserScreen({ ...riser, profile })).toThrow(/profile.*pair/);
  });
});

describe('page riser screen against live riser_viv_screen calls', () => {
  test.each(rec.risers.map(r => [r.id, r]))('%s', (id, r) => {
    const p = V.riserScreen({ ...rec.riser_defaults, ...r.inputs });
    // The page sends the tool the inputs it derives (mass, mass ratio, bore, number of modes).
    close(p.toolArgs.mass_kg_m, r.tool_args.mass_kg_m);
    close(p.toolArgs.mass_ratio, r.tool_args.mass_ratio);
    expect(p.toolArgs.n_modes).toBe(r.tool_args.n_modes);
    expect(p.status).toBe(r.live.status);
    expect(p.reasons).toEqual(r.live.rules);
    expect(p.modesChecked).toBe(r.live.modes_checked);
    expect(p.lockIn).toBe(r.live.lock_in);
    expect(p.cfCount).toBe(r.live.cf);
    expect(p.ilCount).toBe(r.live.il);
    expect(p.dominantMode).toBe(r.live.dominant_mode);
    if (r.live.stress_range_mpa !== null) close(p.stressRangeMpa, r.live.stress_range_mpa);
    if (r.live.life_years !== null) close(p.lifeYears, r.live.life_years);
  });

  test('the page answer follows the tool verdict', () => {
    const answers = rec.risers.map(r => V.riserScreen({ ...rec.riser_defaults, ...r.inputs }).answer);
    const expected = rec.risers.map(r => ({ pass: 'clear', escalate: 'closer', fail: 'act' })[r.live.status]);
    expect(answers).toEqual(expected);
  });
});

describe('s6 point 1: page rules P1 and P2 on a tool pass', () => {
  const base = { ...rec.riser_defaults, ...rec.risers[0].inputs };
  const run = (L, T, U, extra = {}) => V.riserScreen({ ...base, length_m: L, tension_kn: T, profile: [[0, U]], ...extra });
  // Inputs from the second reader's round 6; the tool's own verdict stays "pass" (parity).
  test.each([[36, 50, 0.72], [36, 0, 0.655], [36, 0, 0.748], [36, 100, 0.712], [36, 100, 0.765], [100, 0, 0.092]])(
    'L %d m, T %d kN, U %d m/s: pass, but a closer look', (L, T, U) => {
      const r = run(L, T, U);
      expect(r.status).toBe('pass');
      expect(r.longPath).toBe(true);
      expect(r.cfCount).toBe(1);
      expect(r.dominantMode).toBeNull();
      expect(r.pageRules).toEqual(['P1', 'P2']);
      expect(r.answer).toBe('closer');
    });
  test('reduced velocity 3.68 and Ks 0.372 at 36 m, 50 kN, 0.72 m/s', () => {
    const r = run(36, 50, 0.72);
    expect(r.shown.vrHigh).toBeCloseTo(3.6845, 3);
    expect(r.ks).toBeCloseTo(0.3717, 4);
    expect(r.ilC205Count).toBe(1);
  });
  test('Ks above 1.8 drops P2 and keeps P1', () => {
    const r = run(36, 50, 0.72, { damping: 0.06 });
    expect(r.ks).toBeCloseTo(2.2305, 3);
    expect(r.pageRules).toEqual(['P1']);
    expect(r.answer).toBe('closer');
  });
  test('no page rule on a non-pass, and a pass with no locked mode stays clear', () => {
    expect(run(35, 50, 0.72).pageRules).toEqual([]);
    const r = run(30, 2500, 0.3);
    expect([r.status, r.answer, r.pageRules.length]).toEqual(['pass', 'clear', 0]);
  });
});

describe('page span screen against digitalmodel SpanOnsetScreening', () => {
  test.each(rec.spans.map(s => [s.id, s]))('%s', (id, s) => {
    const i = s.inputs;
    const p = V.spanScreen({ ...rec.span_defaults, length_m: i.span_length_m, od_m: i.od_m, wall_m: i.wt_m,
      speed_m_s: i.current_velocity_ms, gap_m: i.seabed_gap_m ?? rec.span_defaults.gap_m });
    close(p.fn, s.engine.fn);
    close(p.mass, s.engine.m_e);
    close(p.ks, s.engine.Ks);
    close(p.vr, s.engine.Ur);
    close(p.onsetVrIL, s.engine.on_il);
    close(p.onsetVrCF, s.engine.on_cf);
    expect(p.ilOnset).toBe(s.engine.il);
    expect(p.cfOnset).toBe(s.engine.cf);
  });

  test('answers: cross-flow onset acts, in-line onset or within 10 % of it looks closer', () => {
    const ans = Object.fromEntries(rec.spans.map(s => [s.id, V.spanScreen({ ...rec.span_defaults,
      length_m: s.inputs.span_length_m, od_m: s.inputs.od_m, wall_m: s.inputs.wt_m, speed_m_s: s.inputs.current_velocity_ms,
      gap_m: s.inputs.seabed_gap_m ?? rec.span_defaults.gap_m }).answer]));
    expect(ans).toEqual({ S1: 'closer', S2: 'act', S3: 'closer', S4: 'clear', S5: 'closer', S6: 'act', S7: 'closer', S8: 'act' });
  });
});

describe('article page carries the tool and the comparisons', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../content/blog/vortex-induced-vibration-screening-risers-free-spans.html'), 'utf8');
  test('the page loads the engine and the page script, and states the notice at the tool', () => {
    expect(html).toContain('assets/js/viv-screen-engine.js');
    expect(html).toContain('assets/js/viv-screen-page.js');
    const tool = html.slice(html.indexOf('id="tool"'), html.indexOf('id="trust"'));
    expect(tool).toContain('Screening result. Verify with a qualified engineer before use.');
    expect(tool).toMatch(/value="riser"[^>]*checked/);
  });
  // Article standard of 1 January 2027: short factual title everywhere, a summary of at most
  // 120 words with one graphic under it, main text of about 700 words, then lettered appendices
  // with "Reproduce it with Deckhand" last, and references after them.
  test('article standard: one short factual title in page, head, structured data and links', () => {
    const title = 'Vortex-induced vibration of risers and free spans';
    expect(html).toContain(`<title>${title}</title>`);
    expect(html).toContain(`<h1>${title}</h1>`);
    expect(html).toContain(`<meta property="og:title" content="${title}">`);
    expect(html).toContain(`"headline": "${title}"`);
    expect(html).not.toMatch(/Does the current make/i);
    const index = fs.readFileSync(path.join(__dirname, '../../content/blog/index.html'), 'utf8');
    expect(index).toContain(`free-spans.html">${title}</a>`);
    expect(index).not.toMatch(/Does the current make/i);
  });

  test('article standard: summary at most 120 words, graphic under it, main text about 700 words', () => {
    const words = s => s.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
    const start = html.indexOf('<h2 id="summary">Executive summary</h2>');
    const end = html.indexOf('</section>', start);
    expect(start).toBeGreaterThan(0);
    expect(words(html.slice(start, end).replace(/<h2[\s\S]*?<\/h2>/, ''))).toBeLessThanOrEqual(120);
    expect(html.slice(end, end + 80)).toMatch(/^<\/section>\s*<script type="application\/json" data-article-part="schematic">/);
    const order = ['id="summary"', 'id="can-do"', 'id="tool"', 'id="example"', 'id="trust"', 'id="lim-h"', 'id="s10"',
      'data-article-part="series"', 'id="appendices"', 'id="refs"'];
    const at = order.map(k => html.indexOf(k));
    expect(at.every(i => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    const main = html.slice(html.indexOf('<article'), html.indexOf('id="appendices"'))
      .replace(/<pre[\s\S]*?<\/pre>|<svg[\s\S]*?<\/svg>|<form[\s\S]*?<\/form>|<script[\s\S]*?<\/script>|<details[\s\S]*?<\/details>/g, ' ');
    expect(words(main)).toBeLessThanOrEqual(770);
  });

  test('article standard: checks as range bars, worked case and detail in lettered appendices A to J', () => {
    const trust = html.slice(html.indexOf('id="trust"'), html.indexOf('id="lim-h"'));
    expect(trust).toContain('data-article-part="range"');
    expect(trust).not.toContain('<table');
    const letters = [...html.matchAll(/data-article-part="appendix">\s*\{"letter":"([A-Z])"/g)].map(m => m[1]);
    expect(letters).toEqual('ABCDEFGHIJ'.split(''));
    const appendices = html.slice(html.indexOf('id="appendices"'), html.indexOf('id="refs"'));
    for (const id of ['fold-case', 'fold-calls', 'fold-span', 'fold-decision', 'fold-repeat', 'id="s9"', 'Table F1.', 'Table H1.']) {
      expect(appendices).toContain(id);
    }
    const last = appendices.slice(appendices.lastIndexOf('<details class="ap-appendix"'));
    expect(last).toContain('"title":"Reproduce it with Deckhand"');
    expect(last).toContain('Called on 1 January 2027');
    expect(last).toContain('href="/mcp/"');
  });

  test('every recorded comparison is listed on the page', () => {
    for (const r of rec.risers) expect(html).toContain(`<th scope="row">${r.id}</th>`);
    for (const s of rec.spans) expect(html).toContain(`<th scope="row">${s.id}</th>`);
  });
});
