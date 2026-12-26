/**
 * deckhand_status snapshot builder (issue #543): the release-time build must run with the CI token, and the
 * scheduled workflow builds the snapshot and checks it with --strict.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const { build, checkSnapshot } = require('../../scripts/mcp/build-deckhand-status');
const WORKFLOW = path.join(ROOT, '.github', 'workflows', 'deckhand-status.yml');

/** A `gh api` stand-in: one repository answers 404, as a private repository does for the CI token. */
function fakeGh(hidden) {
  const calls = [];
  const gh = route => {
    calls.push(route);
    const repo = route.match(/^repos\/vamseeachanta\/([^/?]+)$/);
    if (repo) {
      if (repo[1] === hidden) {
        const err = new Error('Command failed: gh api');
        err.stderr = 'gh: Not Found (HTTP 404)';
        throw err;
      }
      return { visibility: 'public' };
    }
    if (route.includes('/commits?')) return [{ commit: { committer: { date: '2026-12-01T00:00:00Z' } } }];
    return [];
  };
  return { gh, calls };
}

describe('build-deckhand-status', () => {
  let out;
  beforeEach(() => { out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'deckhand-')), 'snapshot.json'); });

  test('a repository the token cannot read (HTTP 404) is left out as not public; the build goes on', () => {
    const { gh, calls } = fakeGh('deckhand-sandbox');
    build({ gh, out, log: () => {} });
    const snapshot = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(snapshot.repos).not.toContain('deckhand-sandbox');
    expect(snapshot.repos).toContain('digitalmodel');
    expect(calls.some(r => r.startsWith('repos/vamseeachanta/deckhand-sandbox/issues'))).toBe(false);
    expect(checkSnapshot(snapshot, { strict: true })).toEqual([]);
  });

  test('any other gh failure still stops the build', () => {
    const gh = () => { const err = new Error('Command failed: gh api'); err.stderr = 'HTTP 502'; throw err; };
    expect(() => build({ gh, out, log: () => {} })).toThrow(/gh api/);
    expect(fs.existsSync(out)).toBe(false);
  });
});

describe('deckhand-status workflow', () => {
  const text = fs.existsSync(WORKFLOW) ? fs.readFileSync(WORKFLOW, 'utf8') : '';

  test('runs on a schedule and on demand, read-only', () => {
    expect(text).toMatch(/schedule:/);
    expect(text).toMatch(/workflow_dispatch:/);
    expect(text).toMatch(/permissions:\s*\n\s+contents: read/);
    expect(text).not.toMatch(/: write/);
  });

  test('builds the snapshot with the job token, then runs the strict release check', () => {
    expect(text).toMatch(/GH_TOKEN: \$\{\{ github\.token \}\}/);
    const buildAt = text.indexOf('node scripts/mcp/build-deckhand-status.js\n');
    const checkAt = text.indexOf('node scripts/mcp/build-deckhand-status.js --check --strict');
    expect(buildAt).toBeGreaterThan(-1);
    expect(checkAt).toBeGreaterThan(buildAt);
    expect(text).toMatch(/actions\/upload-artifact@[0-9a-f]{40}/);
  });
});
