const fs = require('node:fs');
const path = require('node:path');
const tool = require('../../mcp-server/tools/mooring-catenary');

// The catenary mooring line article (blog, December 2026): product name,
// documented tool inputs and the digitalmodel lift-off behaviour it states.
const root = path.resolve(__dirname, '../..');
const article = fs.readFileSync(path.join(root, 'content/blog/catenary-mooring-line-by-hand.html'), 'utf8');
const index = fs.readFileSync(path.join(root, 'content/blog/index.html'), 'utf8');

test('the article and its index entry name the MCP product Deckhand', () => {
  for (const text of [article, index]) expect(text).not.toMatch(/AceEngineer MCP/i);
  expect(article).toContain('Deckhand MCP server guide');
  expect(index).toMatch(/with Deckhand or digitalmodel/);
});

test('the article JSON uses the documented input names and reproduces Table 1', () => {
  const json = article.match(/<pre><code>(\{"[^<]*\})<\/code><\/pre>/)[1];
  const input = JSON.parse(json);
  expect(Object.keys(input).sort()).toEqual(Object.keys(tool.inputSchema.properties).sort());
  for (const name of Object.keys(tool.aliases)) expect(input).not.toHaveProperty(name);
  const r = tool.compute(input).result;
  expect(r.horizontal_distance_m.toFixed(2)).toBe('314.27');
  expect(r.arc_length_m.toFixed(2)).toBe('334.57');
  expect(r.grounded_length_m.toFixed(2)).toBe('165.43');
  expect(r.fairlead_tension_kn.toFixed(1)).toBe('598.1');
  expect(r.fairlead_angle_deg.toFixed(2)).toBe('33.28');
});

test('the article says digitalmodel refuses a line shorter than the suspended arc', () => {
  expect(article).not.toMatch(/reports zero grounded length/);
  expect(article).toContain('<code>LiftOffError</code>');
  expect(article).not.toContain('5b20ebaf1636a11b0093d25e7dba196b20ca1df6');
});

test('Table 3: the tool accepts the 150 m line and refuses a shorter one', () => {
  const base = { horizontal_tension_kn: 1962, height_m: 50, submerged_weight_kg_per_m: 1000 };
  const exact = tool.compute({ ...base, length_m: 150 });
  expect(exact.result.arc_length_m).toBeCloseTo(150, 9);
  expect(exact.result.grounded_length_m).toBeCloseTo(0, 9);
  expect(exact.result.horizontal_distance_m.toFixed(2)).toBe('138.63');
  expect(exact.result.fairlead_tension_kn.toFixed(1)).toBe('2452.5');
  expect(exact.result.fairlead_angle_deg.toFixed(2)).toBe('36.87');
  expect(exact.warnings.join(' ')).toMatch(/above 700 kg\/m/);
  expect(() => tool.compute({ ...base, length_m: 149.99 })).toThrow(/at least the suspended arc length.*150 m/);
});
