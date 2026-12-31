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
    expect(html).toContain('digitalmodel/blob/d413b3dc8dc7c8f010982a79bbd8f9f11aa10aee/src/digitalmodel/viv_lock_in_bands.py');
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

  test('mode count and Table 4 match the article', () => {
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
