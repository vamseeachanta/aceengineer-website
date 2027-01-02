/**
 * mcp-server/README.md is what a new user reads first. Its first screen, its install
 * lines and every worked example must match the server. The same check runs against
 * the live endpoint and the local process: scripts/mcp-readme-check.js.
 */
const fs = require('fs');
const path = require('path');
const { readmeProblems } = require('../../scripts/mcp-readme-check');

const README = fs.readFileSync(path.join(__dirname, '..', '..', 'mcp-server', 'README.md'), 'utf8');

test('the README first screen, install lines and worked examples match the server', async () => {
  expect(await readmeProblems()).toEqual([]);
});

test.each([
  ['a changed number', '"tension_per_leg_kn": 57.735026918962575', '"tension_per_leg_kn": 57.74', /^example sling_tension:/],
  ['a mangled install flag', '--scope user --transport http aceengineer', '--scope user --transport=http aceengineer', /^install-lines:/],
  ['an example below the first screen', '**Try it.**', `${'\n'.repeat(60)}**Try it.**`, /^first-screen:/],
  ['an example of a tool that does not exist', 'readme-example: sling_tension', 'readme-example: sling_tensions', /^tools-table:/],
])('%s is reported', async (_label, before, after, pattern) => {
  expect(README).toContain(before);
  const problems = await readmeProblems(README.replace(before, after));
  expect(problems.some(problem => pattern.test(problem))).toBe(true);
});

test('a tool missing from the discipline table is a warning, not a failure', async () => {
  expect(README).toContain('`wind_lcoe`');
  expect(await readmeProblems(README.replace('`wind_lcoe`', 'wind lcoe'))).toEqual([]);
});
