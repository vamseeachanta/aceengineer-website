// The production MCP bundle (api/mcp.js plus mcp-server/**) must not depend on tests/.
// fleet-ops promote_mcp_release.sh refuses a release when a deployed file names a test file or folder
// (25 Dec 2026: 'tests/parity/' in deckhand-status.js references held the release back).
// Markdown is not deployed, so mcp-server/README.md may name test files.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const SERVER = path.join(ROOT, 'mcp-server');
// A path into tests/ (tests/js/x, ../tests/x) or the folder as a quoted path element ('tests', "./tests/").
const TESTS_REF = /(^|[^A-Za-z0-9_.-])tests\/|["'`](\.{1,2}\/)*tests["'`/]/;

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : files(p);
    return e.name.endsWith('.md') ? [] : [p];
  });
}

describe('mcp-server never names tests/', () => {
  test('the pattern catches the forms the promotion script blocks', () => {
    for (const s of ["'tests/parity/ (cases)'", "require('../tests/parity/compare')", "path.join(__dirname, '..', 'tests')",
      '// see tests/js/x.test.js']) expect(TESTS_REF.test(s)).toBe(true);
    for (const s of ['the closed-form comparator in its tests', 'options (tests) first', 'digitalmodel test test_x.py'])
      expect(TESTS_REF.test(s)).toBe(false);
  });

  test('no non-Markdown file under mcp-server/ refers to tests/', () => {
    const hits = [];
    for (const f of files(SERVER)) {
      fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        if (TESTS_REF.test(line)) hits.push(`${path.relative(ROOT, f)}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(hits).toEqual([]);
  });

  test('api/mcp.js does not refer to tests/', () => {
    const src = fs.readFileSync(path.join(ROOT, 'api', 'mcp.js'), 'utf8');
    expect(TESTS_REF.test(src)).toBe(false);
  });
});
