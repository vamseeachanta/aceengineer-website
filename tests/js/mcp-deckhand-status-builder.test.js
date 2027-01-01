/**
 * deckhand_status snapshot builder (issue #543): the release-time build must run with the CI token, and the
 * scheduled workflow builds the snapshot and checks it with --strict.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const { build, checkSnapshot, OUT, summary } = require('../../scripts/mcp/build-deckhand-status');
const { decodeSnapshot } = require('../../mcp-server/status-snapshot');
const WORKFLOW = path.join(ROOT, '.github', 'workflows', 'deckhand-status.yml');

/** A `gh api` stand-in: one repository answers 404, as a private repository does for the CI token. */
function fakeGh(hidden) {
  const calls = [];
  const gh = route => {
    calls.push(route);
    const repo = route.match(/^repos\/[^/]+\/([^/?]+)$/);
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
    expect(calls.some(r => r.endsWith('/deckhand-sandbox'))).toBe(true);
    expect(calls.some(r => r.includes('/deckhand-sandbox/issues'))).toBe(false);
    expect(checkSnapshot(snapshot, { strict: true })).toEqual([]);
  });

  test('any other gh failure still stops the build', () => {
    const gh = () => { const err = new Error('Command failed: gh api'); err.stderr = 'HTTP 502'; throw err; };
    expect(() => build({ gh, out, log: () => {} })).toThrow(/gh api/);
    expect(fs.existsSync(out)).toBe(false);
  });

  test('a failed visibility check other than 404 stops the build before writing', () => {
    const { gh } = fakeGh();
    const unavailable = route => {
      if (route.endsWith('/digitalmodel')) throw Object.assign(new Error('Unavailable'), { stderr: 'HTTP 502' });
      return gh(route);
    };
    expect(() => build({ gh: unavailable, out, log: () => {} })).toThrow('Unavailable');
    expect(fs.existsSync(out)).toBe(false);
  });

  test('the release artifact fits under 4 KiB and the tool reads all four stages losslessly', () => {
    const { gh } = fakeGh();
    const opened = '2026-12-01';
    const created_at = `${opened}T00:00:00Z`;
    const goal = 'Measure wave height in metres (ΔH)';
    function withStages(route) {
      if (route.includes('/pulls?')) return [{ number: 1, created_at, title: 'New tool' }];
      if (route.includes('/pulls/1/files')) return [{ status: 'added', filename: 'mcp-server/tools/test-wave.js' }];
      if (route.includes('/digitalmodel/issues?')) return [
        { number: 2, created_at, title: goal },
        { number: 3, created_at, title: 'Wave period', body: '#7286' },
      ];
      return gh(route);
    }
    build({ gh: withStages, out, log: () => {} });
    const stored = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(fs.statSync(out).size).toBeLessThan(4096);
    expect(checkSnapshot(stored, { strict: true })).toEqual([]);
    jest.isolateModules(() => {
      jest.doMock(OUT, () => stored);
      const { result, warnings } = require('../../mcp-server/tools/deckhand-status').compute({});
      expect(warnings).toEqual([]);
      expect(result.live.find(row => row.tool === 'pipe_burst').live_since).toBe(opened);
      expect(result.in_proof).toEqual([{ tool: 'test_wave', pull_request: 'aceengineer-website#1', opened }]);
      expect(result.in_build).toEqual([{ issue: 'digitalmodel#2', engine_repo: 'digitalmodel', opened, goal }]);
      expect(result.promised).toEqual([{ issue: 'digitalmodel#3', opened, goal: 'Wave period' }]);
    });
    jest.dontMock(OUT);
  });

  test('the size check counts the final newline and rejects exactly 4096 bytes', () => {
    const json = JSON.stringify(require(OUT));
    const padded = json + ' '.repeat(4095 - Buffer.byteLength(json));
    expect(checkSnapshot(Buffer.from(padded))).toEqual([]);
    expect(checkSnapshot(Buffer.from(`${padded}\n`))).toContain('snapshot is 4096 bytes, limit 4096');
  });

  test('the summary compares decoded stages and ignores the timestamp', () => {
    const { gh } = fakeGh();
    build({ gh, out, log: () => {} });
    const current = JSON.parse(fs.readFileSync(out, 'utf8'));
    const previous = { ...decodeSnapshot(current), snapshot_utc: '2026-12-01T00:00Z' };
    expect(summary(current, previous)).toContain('stages match');
    expect(summary(current, require(OUT))).toContain('stages differ');
    expect(summary(current, previous)).toContain(`${fs.statSync(out).size} bytes`);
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
