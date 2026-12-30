/**
 * scripts/mcp-live-status.js: the status file and the open/close decision of
 * .github/workflows/mcp-live-smoke.yml, with fake smoke results and no network.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const {
  ISSUE_TITLE, buildStatus, findStatusIssue, decide, issueBody, toolNames,
} = require('../../scripts/mcp-live-status');

const ROOT = path.join(__dirname, '..', '..');
const TOOLS = ['pipe_burst', 'pipe_collapse'];
const AT = '2027-01-12T06:23:00Z';
const PASS_OUTPUT = [
  'PASS  initialize                         protocol 2025-11-25',
  'PASS  tools/list                         2 tools',
  'PASS  pipe_burst                         X65, 37 ms',
  'PASS  pipe_collapse                      X65, 32 ms',
].join('\n');
const FAIL_OUTPUT = PASS_OUTPUT.replace('PASS  pipe_collapse', 'FAIL  pipe_collapse');
const bot = { number: 7, title: ISSUE_TITLE, author: { login: 'app/github-actions' } };
const status = (output, exitCode) => buildStatus({ output, exitCode, tools: TOOLS, checkedUtc: AT });

test('a clean run gives a pass with the tool counts', () => {
  expect(status(PASS_OUTPUT, 0)).toEqual({ status: 'pass', checked_utc: AT, tools_passed: 2, tools_total: 2 });
});

test('a failed tool, an unreachable server and a truncated run all give a fail', () => {
  expect(status(FAIL_OUTPUT, 1)).toEqual({ status: 'fail', checked_utc: AT, tools_passed: 1, tools_total: 2 });
  expect(status('FAIL  initialize   fetch failed', 2)).toMatchObject({ status: 'fail', tools_passed: 0 });
  expect(status('', 0)).toMatchObject({ status: 'fail', tools_passed: 0 });
  // Every tool passed but another check did not.
  expect(status(PASS_OUTPUT, 1)).toMatchObject({ status: 'fail', tools_passed: 2 });
});

test('the issue opens on pass to fail, closes on fail to pass and is otherwise left alone', () => {
  const pass = status(PASS_OUTPUT, 0);
  const fail = status(FAIL_OUTPUT, 1);
  expect(decide(fail, null)).toBe('open');
  expect(decide(fail, bot)).toBe('none');
  expect(decide(pass, bot)).toBe('close');
  expect(decide(pass, null)).toBe('none');
});

test('only an issue opened by the workflow is matched', () => {
  const person = { ...bot, number: 8, author: { login: 'someone' } };
  expect(findStatusIssue([person, { ...bot, title: 'Other' }])).toBeNull();
  expect(findStatusIssue([person, bot])).toBe(bot);
});

test('the issue text names the failed checks', () => {
  const text = issueBody(status(FAIL_OUTPUT, 1), FAIL_OUTPUT);
  expect(text).toContain('1 of 2 tools passed');
  expect(text).toContain('FAIL  pipe_collapse');
  expect(text).not.toContain('PASS');
});

test('the command writes the status file and the workflow outputs', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-status-'));
  try {
    const file = name => path.join(dir, name);
    const tools = toolNames(require('./fixtures/mcp-golden'));
    fs.writeFileSync(file('smoke.txt'), tools.map(t => `PASS  ${t}  ok`).join('\n'));
    fs.writeFileSync(file('issues.json'), JSON.stringify([bot]));
    const stdout = execFileSync(process.execPath, [
      path.join(ROOT, 'scripts', 'mcp-live-status.js'), '--output', file('smoke.txt'), '--exit-code', '0',
      '--issues', file('issues.json'), '--out', file('mcp-status.json'),
    ], { encoding: 'utf8' });
    expect(stdout).toBe('status=pass\naction=close\nissue=7\n');
    const written = JSON.parse(fs.readFileSync(file('mcp-status.json'), 'utf8'));
    expect(Object.keys(written)).toEqual(['status', 'checked_utc', 'tools_passed', 'tools_total']);
    expect(written).toMatchObject({ status: 'pass', tools_passed: tools.length, tools_total: tools.length });
    expect(written.checked_utc).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// 30 Dec 2026: a tool merged five minutes before the check was on main and not yet live,
// so 102 of 103 counted as a failure and kept main from being released.
test('a tool on main that is not released yet does not fail the check', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-status-'));
  try {
    const file = name => path.join(dir, name);
    fs.writeFileSync(file('golden.js'), `module.exports = ${JSON.stringify({ cases: TOOLS.map(tool => ({ tool })) })};`);
    fs.writeFileSync(file('smoke.txt'), PASS_OUTPUT);
    fs.writeFileSync(file('issues.json'), '[]');
    const run = extra => execFileSync(process.execPath, [
      path.join(ROOT, 'scripts', 'mcp-live-status.js'), '--output', file('smoke.txt'), '--exit-code', '0',
      '--issues', file('issues.json'), '--out', file('mcp-status.json'), ...extra,
    ], { encoding: 'utf8' });
    expect(run(['--golden', file('golden.js')])).toBe('status=pass\naction=none\nissue=\n');
    expect(JSON.parse(fs.readFileSync(file('mcp-status.json'), 'utf8'))).toMatchObject({ tools_passed: 2, tools_total: 2 });
    expect(run([])).toContain('status=fail');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the workflow counts the tools of the released version', () => {
  const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'mcp-live-smoke.yml'), 'utf8');
  expect(yml).toContain('npm --prefix released run --silent mcp:smoke');
  expect(yml).toContain('--golden released/tests/js/fixtures/mcp-golden.js');
});

test('the workflow runs every 6 hours and writes no commit', () => {
  const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'mcp-live-smoke.yml'), 'utf8');
  expect(yml).toMatch(/cron: '\d+ \*\/6 \* \* \*'/);
  expect(yml).toContain('workflow_dispatch:');
  expect(yml).toContain('contents: read');
  expect(yml).not.toContain('contents: write');
  expect(yml).not.toMatch(/git (commit|push)/);
});
