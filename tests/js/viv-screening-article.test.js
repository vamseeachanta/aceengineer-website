// PR #264 review, round 3: digitalmodel replaced its 4 to 8 and 1.0 to 3.5
// bands with the DNV-RP-C205 riser ranges (cross-flow 3 to 16, in-line 1.0 to
// 4.5; viv_lock_in_bands.py). The article, its figure and the blog index must
// use those bands, with depths and a mode count recomputed here.
const fs = require('fs');
const path = require('path');

const file = process.env.VIV_ARTICLE ||
  path.join(__dirname, '../../content/blog/vortex-induced-vibration-screening-risers-free-spans.html');
const html = fs.readFileSync(file, 'utf8');
const index = fs.readFileSync(path.join(__dirname, '../../content/blog/index.html'), 'utf8');
const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

// Table 1 inputs and Table 2 profile.
const D = 0.3556, t = 0.0254, L = 1500, T = 2.5e6;
const d = D - 2 * t;
const EI = 200e9 * Math.PI * (D ** 4 - d ** 4) / 64;
const m = Math.PI / 4 * (7850 * (D ** 2 - d ** 2) + 1025 * (d ** 2 + D ** 2));
const profile = [[0, 1.5], [50, 1.3], [100, 1.0], [500, 0.5], [1000, 0.3], [1500, 0.1]];
const freq = n => { const k = n * Math.PI / L; return Math.sqrt((EI * k ** 4 + T * k ** 2) / m) / (2 * Math.PI); };
const vr = (n, u) => u / (freq(n) * D);
const crossing = (n, edge) => {
  for (let i = 0; i + 1 < profile.length; i += 1) {
    const [z0, u0] = profile[i], [z1, u1] = profile[i + 1];
    const a = vr(n, u0), b = vr(n, u1);
    if (Math.min(a, b) <= edge && edge < Math.max(a, b)) return z0 + (z1 - z0) * (edge - a) / (b - a);
  }
  return null;
};
const fmt = z => Math.round(z).toLocaleString('en-US');
const speeds = profile.map(p => p[1]);
const overlaps = (n, lo, hi) => vr(n, Math.min(...speeds)) <= hi && vr(n, Math.max(...speeds)) >= lo;

const modes = [];
for (let n = 1; vr(n, Math.max(...speeds)) >= 1; n += 1) {
  if (overlaps(n, 3, 16) || overlaps(n, 1, 4.5)) modes.push(n);
}
const cf = modes.filter(n => overlaps(n, 3, 16));
const il = modes.filter(n => overlaps(n, 1, 4.5));
const x = v => 80 + 30 * v; // Figure 1 axes
const y = z => 80 + 0.24 * z;

describe('VIV screening article, response ranges', () => {
  test('workflow bands are the current digitalmodel (C205) bands', () => {
    expect(text).toMatch(/lock-in bands of 3\.0 to 16\.0 cross-flow or 1\.0 to 4\.5 in-line/);
    expect(text).toMatch(/workflow’s lock-in bands, in-line \(IL, 1 to 4\.5\) and cross-flow \(CF, 3 to 16\)/);
    expect(text).not.toMatch(/4\.0 to 8\.0 cross-flow|1\.0 to 3\.5 in-line|narrower|284 and 787|101 distinct/);
  });

  test('ref [1] pins the bands module of the current workflow', () => {
    expect(html).toContain('digitalmodel/blob/4a17bad22ac4dc6ee0afd2fd70dd4f8e472b7594/src/digitalmodel/viv_lock_in_bands.py');
    expect(html).not.toMatch(/d413b3dc[0-9a-f]*\//);
    expect(html).not.toMatch(/5b20ebaf[0-9a-f]*\/src\/digitalmodel\/viv_screening\/workflow\.py/);
  });

  test('DNV-RP-C205 riser ranges are stated and cited', () => {
    expect(text).toMatch(/cross-flow vibration over reduced velocity 3 to 16/);
    expect(text).toMatch(/1\.0 to 4\.5 when/);
    expect(html).toContain('id="ref5"');
    expect(html).toContain('https://rules.dnv.com/docs/pdf/DNVPM/codes/docs/2010-10/RP-C205.pdf');
  });

  test('crossing depths match the article', () => {
    expect(vr(10, 1.5)).toBeLessThan(16); // surface is inside 3 to 16
    expect(crossing(10, 16)).toBeNull();
    expect(text).toContain(`≈ ${fmt(crossing(10, 3))} m`); // 1,028
    expect(text).toContain(`in-line range of 1.0 to 4.5 at ${fmt(crossing(10, 4.5))} m`); // 666
    expect(text).toContain(`cross-flow range from the surface to ${fmt(crossing(20, 3))} m and in the in-line range from ${fmt(crossing(20, 4.5))} to ${fmt(crossing(20, 1))} m`); // 429, 194, 1,259
  });

  test('mode count and Table 7 match the article', () => {
    expect(text).toContain(`identifies ${modes.length} distinct candidate modes`); // 102
    expect(text).toContain(`Cross-flow 3 to 16 covers modes ${cf[0]} through ${cf[cf.length - 1]}`); // 1 through 46
    expect(text).toContain(`in-line 1.0 to 4.5 covers modes ${il[0]} through ${il[il.length - 1]}`); // 3 through 102
    expect(html).toContain(`<td>3.0 to 16.0</td><td>${cf[0]} through ${cf[cf.length - 1]}</td>`);
    expect(html).toContain(`<td>1.0 to 4.5</td><td>${il[0]} through ${il[il.length - 1]}</td>`);
  });

  test('Figure 1 shades the bands and marks the mode 10 crossing', () => {
    expect(html).toContain(`<rect x="${x(3)}" y="80" width="${x(16) - x(3)}" height="360" fill="#ccebe7"/>`);
    expect(html).toContain(`<rect x="${x(1)}" y="80" width="${x(4.5) - x(1)}" height="360"`);
    expect(html).toContain(`<circle cx="${x(3)}" cy="${y(crossing(10, 3)).toFixed(2)}" r="5"/>`);
    expect(html).toContain(`0 to ${fmt(crossing(10, 3))} m</text>`);
  });

  test('blog index excerpt uses the current figures', () => {
    expect(index).toContain(`from the surface to ${fmt(crossing(10, 3))} m, and the screen flags ${modes.length} modes`);
    expect(index).not.toMatch(/284 and 787/);
  });
});

// PR #264 round 4 (31 December 2026): one worked case through four Deckhand
// tools. Each number is recomputed here from the inputs by hand formulas, not
// copied from a tool reply.
describe('VIV screening article, worked case through the tools', () => {
  const g = 9.81, rhoS = 7850, rhoW = 1025;
  const steelArea = Math.PI / 4 * (D ** 2 - d ** 2);
  const weight = (rhoS - rhoW) * g * steelArea * L / 1000; // kN in water
  const slipRing = weight * 1.05;
  const setting = slipRing * 6 / (0.9 * 5);
  const drag = 0.5 * rhoW * 1.2 * D * 1.5 ** 2;
  let dragTotal = 0;
  for (let i = 0; i + 1 < profile.length; i += 1) {
    const [z0, u0] = profile[i], [z1, u1] = profile[i + 1];
    dragTotal += 0.5 * rhoW * 1.2 * D * (z1 - z0) * (u0 * u0 + u0 * u1 + u1 * u1) / 3;
  }
  const ks = Math.PI ** 2 * 3.77 * 0.01;
  const aOverD = Math.exp(-0.15 * ks);
  const unitStress = 200000 * (D / 2) * D * (19 * Math.PI / L) ** 2; // MPa
  const range = 2 * unitStress * aOverD;
  const cycles = freq(19) * 31557600;
  const tf = (25.4 / 25) ** 0.25;
  const allowCycles = 10 ** 14.832 / (range * tf) ** 5;
  const damage20 = 20 * cycles / allowCycles;
  const allowable = (0.1 * 10 ** 14.832 / (20 * cycles)) ** 0.2 / tf;
  const fmt1 = v => v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fmt2 = v => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  test('top tension step matches the hand check', () => {
    expect(text).toContain(`weight in water is (7,850 − 1,025) × 9.81 × 0.026349 × 1,500 = ${fmt1(weight)} kN`);
    expect(text).toContain(`${fmt1(weight)} × 1.05 = ${fmt1(slipRing)} kN`);
    expect(text).toContain(`${fmt1(slipRing)} × 6 / (0.9 × 5) = ${fmt1(setting)} kN`);
    expect(text).toContain(`about ${Math.round(slipRing - weight)} kN would remain at the bottom`);
  });

  test('drag step matches the hand check and the profile integral', () => {
    expect(text).toContain(`= ${fmt2(drag)} N/m`);
    expect(text).toContain(`The sum over the riser is ${fmt1(dragTotal / 1000)} kN`);
  });

  test('long-riser stress, damage and allowable range match', () => {
    expect(text).toContain(`exp(−0.15 × ${ks.toFixed(3)}) = ${aOverD.toFixed(3)} diameters`);
    expect(text).toContain(`(19π/1,500)² = ${fmt2(unitStress)} MPa`);
    expect(text).toContain(`2 × ${unitStress.toFixed(3)} × ${aOverD.toFixed(4)} = ${fmt2(range)} MPa`);
    expect(2 * Number(unitStress.toFixed(3)) * Number(aOverD.toFixed(4))).toBeCloseTo(range, 2); // printed factors give the printed range
    expect(text).toContain(`${fmt2(cycles / 1e6)} million cycles a year`);
    expect(text).toContain(`or ${damage20.toFixed(1)} over 20 years`);
    expect(text).toContain(`/ 1.0040 = ${allowable.toFixed(1)} MPa`);
    expect(text).toMatch(/stay below about 11\.5 MPa/);
  });

  test('free-span onset speeds and depths on the profile', () => {
    const fn = 0.42709444736336416, Ds = 0.2731; // SpanNaturalFrequency, digitalmodel main
    const uIL = (1.0 / 1.1) * fn * Ds, uCF = (3.0 / 1.3) * fn * Ds;
    const depthAt = u => {
      for (let i = 0; i + 1 < profile.length; i += 1) {
        const [z0, u0] = profile[i], [z1, u1] = profile[i + 1];
        if (Math.min(u0, u1) <= u && u <= Math.max(u0, u1)) return z0 + (z1 - z0) * (u - u0) / (u1 - u0);
      }
      return null;
    };
    expect(text).toContain(`= ${uIL.toFixed(3)} m/s, which the profile reaches at ${fmt(depthAt(uIL))} m`);
    expect(text).toContain(`= ${uCF.toFixed(3)} m/s, reached at ${fmt(depthAt(uCF))} m`);
    expect(text).toContain(`= ${fmt(depthAt(0.8))} m`);
  });

  test('report structure: tool calls, limits and continual improvement', () => {
    for (const tool of ['riser_top_tension', 'current_drag', 'riser_viv_screen', 'sn_fatigue_life']) {
      expect(html).toContain(`docs/mcp/tools/${tool}.md`);
    }
    expect(html).toContain('<caption>Table 5. Deckhand calls for the riser, in order</caption>');
    expect(html).toContain('<caption>Table 8. Known limits of the tools used</caption>');
    expect(html).toMatch(/<h2 id="s10">10\. Continual improvement<\/h2>/);
    expect(text).not.toMatch(/0\.55180/);
  });
});

// PR #264 round 5 (31 December 2026): the second reader's points on the
// public text of the tool walk-through.
describe('VIV screening article, tool questions and limits', () => {
  const rows = [...html.matchAll(/<tr><th scope="row">(\d)<\/th>([\s\S]*?)<\/tr>/g)]
    .reduce((acc, r) => ({ ...acc, [r[1]]: r[2] }), {});
  const question = step => (rows[step].match(/<td>[\s\S]*?<\/td><td>([\s\S]*?)<\/td>/) || [])[1] || '';

  test('references are listed in citation order, so [7] and [8] land on the right source', () => {
    const refs = html.slice(html.indexOf('<h2 id="refs">'));
    const ids = [...refs.matchAll(/<li id="(ref\d+)"/g)].map(r => r[1]);
    expect(ids).toEqual(['ref1', 'ref2', 'ref3', 'ref4', 'ref5', 'ref6', 'ref7', 'ref8']);
    expect(refs).not.toMatch(/<li[^>]* value=/);
  });

  test('step 3 question carries every required input of riser_viv_screen', () => {
    const q = question('3');
    for (const s of ['1,500 m', '0.3556 m', '0.3048 m', '200,000 MPa', '383.43 kg/m', '2,500 kN', 'pinned',
      '1.19 × 10⁻⁶ m²/s', '1.50 m/s at 0 m', '1.30 m/s at 50 m', '1.00 m/s at 100 m', '0.50 m/s at 500 m',
      '0.30 m/s at 1,000 m', '0.10 m/s at 1,500 m', 'Mass ratio 3.77', 'damping 0.01', '103 modes', 'DFF 10']) {
      expect(q).toContain(s);
    }
    expect(q).not.toMatch(/Table 1|Table 2/);
    expect(html).toMatch(/<tr><th scope="row">Effective mass per metre, with added mass and contents<\/th><td><i>m<\/i><\/td><td>383\.43 kg\/m<\/td><\/tr>/);
  });

  test('step 1 question says the riser is entered as a drilling riser, as an arithmetic check', () => {
    expect(question('1')).toMatch(/as a drilling riser/);
    expect(question('1')).toMatch(/arithmetic check/);
  });

  test('Table 8 and Section 5.1 do not advise entering other risers as drilling risers', () => {
    expect(text).not.toMatch(/Another riser is entered as a drilling riser/);
    expect(text).toMatch(/does not cover other riser types/);
    expect(text).toMatch(/only as an arithmetic check of the weight against 2\.5 MN, not as a required tension for this riser/);
  });

  test('Table 8 states that the weight and buoyancy factors are user inputs with defaults', () => {
    expect(text).not.toMatch(/fixed values in the tool/);
    expect(text).toMatch(/weight and buoyancy factors\s*,\s*f_wt\s+and\s+f_bt\s*,\s*default to 1\.05 and 0\.96 and can be set by the user/);
  });

  test('Table 8 explains the unchecked span approximation and frequency factor', () => {
    const limits = html.split('id="limits"')[1].split('</table>')[0]
      .replace(/<[^>]+>/g, '').replace(/&lt;/g, '<');
    expect(limits).toMatch(/does not check.*L\/Ds < 140/);
    expect(limits).toContain('§6.7.1');
    expect(limits).toContain('γf = 1.0');
    expect(limits).toMatch(/very well defined spans only/i);
    expect(limits).toContain('Table 2-3');
    expect(html).not.toContain('lists every limit');
  });

  test('Table 8 shows how dividing the wet frequency by γf lowers both onset speeds', () => {
    const limits = html.split('id="limits"')[1].split('</table>')[0].replace(/<[^>]+>/g, '');
    const fn = 0.42709444736336416, Ds = 0.2731;
    const reduced = fn / 1.2;
    expect(limits).toContain(`34 / 0.2731 = ${(34 / Ds).toFixed(1)}`);
    expect(limits).toContain('γf = 1.2');
    expect(limits).toContain(`${(reduced * Ds / 1.1).toFixed(3)} m/s`);
    expect(limits).toContain(`${(3 * reduced * Ds / 1.3).toFixed(3)} m/s`);
  });

  test('call count, reading time and engine agreement at 11.5 MPa', () => {
    expect(text).toMatch(/lists the six calls/);
    expect(text).not.toMatch(/five calls/);
    expect(text).toMatch(/At 11\.5 MPa the engine returns PASS\s*;\s*only the tool withholds the verdict/);
    // Visible words in <article>, without code and SVG: the wordCount method of round 2.
    const words = html.replace(/<pre[\s\S]*?<\/pre>|<svg[\s\S]*?<\/svg>/g, ' ');
    const body = words.slice(words.indexOf('<article'), words.lastIndexOf('</article>'));
    const count = body.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
    expect(html).toContain(`"wordCount": "${count}"`);
    const minutes = Number((index.match(/vortex-induced[\s\S]*?Reading Time:<\/strong> (\d+) minutes/) || [])[1]);
    expect(minutes).toBe(Math.round(count / 200));
  });
});
