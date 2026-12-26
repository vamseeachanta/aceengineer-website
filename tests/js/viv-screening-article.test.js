// PR #264 review: the article must label 1 to 3.5 and 4 to 8 as the
// digitalmodel workflow's lock-in bands, not as the range of possible riser
// response, and must give the DNV-RP-C205 riser ranges (cross-flow 3 to 16,
// in-line 1.0 to 4.5) with depths and a mode count recomputed here.
const fs = require('fs');
const path = require('path');

const file = process.env.VIV_ARTICLE ||
  path.join(__dirname, '../../content/blog/vortex-induced-vibration-screening-risers-free-spans.html');
const html = fs.readFileSync(file, 'utf8');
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

describe('VIV screening article, response ranges', () => {
  test('workflow bands are not called the range of possible response', () => {
    expect(text).not.toMatch(/possible in-line/);
    expect(text).not.toMatch(/misses possible cross-flow/);
    expect(text).toMatch(/workflow’s lock-in bands, in-line \(IL, 1 to 3\.5\) and cross-flow \(CF, 4 to 8\)/);
  });

  test('DNV-RP-C205 riser ranges are stated and cited', () => {
    expect(text).toMatch(/cross-flow vibration over reduced velocity 3 to 16/);
    expect(text).toMatch(/1\.0 to 4\.5 when/);
    expect(html).toContain('id="ref5"');
    expect(html).toContain('https://rules.dnv.com/docs/pdf/DNVPM/codes/docs/2010-10/RP-C205.pdf');
  });

  test('C205 crossing depths match the article', () => {
    expect(vr(10, 1.5)).toBeLessThan(16); // surface is inside 3 to 16
    expect(text).toContain(`from the surface to ${fmt(crossing(10, 3))} m`); // 1,028
    expect(text).toContain(`enters the in-line range of 1.0 to 4.5 at ${fmt(crossing(10, 4.5))} m`); // 666
    expect(text).toContain(`surface to ${fmt(crossing(20, 3))} m and in the in-line range from ${fmt(crossing(20, 4.5))} to ${fmt(crossing(20, 1))} m`); // 429, 194, 1,259
  });

  test('C205 mode count matches the article', () => {
    const modes = [];
    for (let n = 1; vr(n, Math.max(...speeds)) >= 1; n += 1) {
      if (overlaps(n, 3, 16) || overlaps(n, 1, 4.5)) modes.push(n);
    }
    const cf = modes.filter(n => overlaps(n, 3, 16));
    expect(text).toContain(`covers modes ${cf[0]} through ${cf[cf.length - 1]}`); // 1 through 46
    expect(text).toContain(`so ${modes.length} modes overlap`); // 102
  });
});
