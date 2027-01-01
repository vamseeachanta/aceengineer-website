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

describe('direct calls reject incomplete or non-numeric cases before giving a verdict', () => {
  const riser = { ...rec.riser_defaults, ...rec.risers[0].inputs };
  const span = { ...rec.span_defaults, length_m: 34, od_m: 0.2731, wall_m: 0.0127, speed_m_s: 0.1 };
  const invalid = [NaN, Infinity, -Infinity, null, undefined, false, true, '', '1', '0,025', '1+2i',
    new Date(0), new Int32Array([1]), { valueOf: () => 1 }, { value: 1, masked: true }];

  describe.each([['riser', V.riserScreen, riser], ['span', V.spanScreen, span]])('%s', (_, screen, inputs) => {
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
  test('article standard: summary at most 120 words, tool before the folds, main text about 700 words', () => {
    const words = s => s.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
    const summary = html.slice(html.indexOf('<h2 id="summary">Summary</h2>') + 30, html.indexOf('<section aria-labelledby="can-do">'));
    expect(words(summary)).toBeLessThanOrEqual(120);
    const order = ['id="summary"', 'id="can-do"', 'id="tool"', 'id="trust"', 'id="reproduce"', 'id="fold-case"', 'id="s9"', 'id="s10"', 'id="refs"'];
    const at = order.map(k => html.indexOf(k));
    expect(at.every(i => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    let main = html.slice(html.indexOf('<article'), html.indexOf('id="fold-case"'))
      .replace(/<pre[\s\S]*?<\/pre>|<svg[\s\S]*?<\/svg>|<form[\s\S]*?<\/form>|<details class="fold">[\s\S]*?<\/details>/g, ' ');
    expect(words(main)).toBeLessThanOrEqual(720);
  });

  test('every recorded comparison is listed on the page', () => {
    for (const r of rec.risers) expect(html).toContain(`<th scope="row">${r.id}</th>`);
    for (const s of rec.spans) expect(html).toContain(`<th scope="row">${s.id}</th>`);
  });
});
