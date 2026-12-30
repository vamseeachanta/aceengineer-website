#!/usr/bin/env node
'use strict';

// Turns one run of scripts/mcp-smoke.mjs into a status file and decides whether
// the status issue must be opened or closed. Used by
// .github/workflows/mcp-live-smoke.yml. It calls no network itself.
//
//   node scripts/mcp-live-status.js --output smoke.txt --exit-code N
//        --issues issues.json [--golden released/tests/js/fixtures/mcp-golden.js]
//        [--out mcp-status.json] [--issue-body body.md]
//
// --golden names the reference cases the smoke test ran with. The workflow passes those
// of the branch release: main can already hold a tool that is not live yet.
// issues.json is the reply of `gh issue list --json number,title,author`. The open
// issue is the only record of an earlier failure, so nothing is committed.
// Prints `action=open|close|none` and `issue=<number>` for GITHUB_OUTPUT.

const fs = require('fs');
const path = require('path');

const GOLDEN = path.join(__dirname, '..', 'tests', 'js', 'fixtures', 'mcp-golden.js');
const ISSUE_TITLE = 'MCP live check: the server fails the reference check';
const BOT_LOGINS = new Set(['app/github-actions', 'github-actions[bot]', 'github-actions']);

function toolNames(golden) {
  return [...new Set(golden.cases.map(c => c.tool))].sort();
}

// A pass needs exit code 0 and a PASS line for every tool, so a truncated
// output or an empty run never counts as a pass.
function buildStatus({ output, exitCode, tools, checkedUtc }) {
  const passedLines = new Set(
    output.split(/\r?\n/).map(line => /^PASS\s+(\S+)/.exec(line)).filter(Boolean).map(m => m[1]),
  );
  const passed = tools.filter(tool => passedLines.has(tool)).length;
  return {
    status: exitCode === 0 && tools.length > 0 && passed === tools.length ? 'pass' : 'fail',
    checked_utc: checkedUtc,
    tools_passed: passed,
    tools_total: tools.length,
  };
}

// Only an issue this workflow opened counts. A person's issue is never closed.
function findStatusIssue(issues) {
  return issues.find(i => i.title === ISSUE_TITLE && i.author && BOT_LOGINS.has(i.author.login)) || null;
}

function decide(status, openIssue) {
  if (status.status === 'fail') return openIssue ? 'none' : 'open';
  return openIssue ? 'close' : 'none';
}

function issueBody(status, output) {
  const failed = output.split(/\r?\n/).filter(line => /^FAIL\s/.test(line)).slice(0, 30);
  return [
    `The scheduled check of the live MCP server failed at ${status.checked_utc}: `
      + `${status.tools_passed} of ${status.tools_total} tools passed.`,
    '',
    '```text',
    ...(failed.length ? failed : ['No FAIL line. The smoke test stopped before it finished.']),
    '```',
    '',
    'Reproduce with `npm run mcp:smoke`. The workflow closes this issue when the check passes again.',
    '',
  ].join('\n');
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!/^--(output|exit-code|issues|golden|out|issue-body)$/.test(argv[i]) || argv[i + 1] === undefined) {
      throw new Error(`Unknown or incomplete argument: ${argv[i]}`);
    }
    args[argv[i].slice(2)] = argv[i + 1];
  }
  for (const key of ['output', 'exit-code', 'issues']) {
    if (args[key] === undefined) throw new Error(`Missing --${key}`);
  }
  if (!/^\d+$/.test(args['exit-code'])) throw new Error('--exit-code must be a whole number');
  return args;
}

function main(argv) {
  const args = parseArgs(argv);
  const output = fs.readFileSync(args.output, 'utf8');
  const status = buildStatus({
    output,
    exitCode: Number(args['exit-code']),
    tools: toolNames(require(args.golden ? path.resolve(args.golden) : GOLDEN)),
    checkedUtc: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
  });
  const issue = findStatusIssue(JSON.parse(fs.readFileSync(args.issues, 'utf8')));
  const action = decide(status, issue);
  fs.writeFileSync(args.out || 'mcp-status.json', `${JSON.stringify(status, null, 2)}\n`);
  if (args['issue-body']) fs.writeFileSync(args['issue-body'], issueBody(status, output));
  console.log(`status=${status.status}`);
  console.log(`action=${action}`);
  console.log(`issue=${issue ? issue.number : ''}`);
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { ISSUE_TITLE, toolNames, buildStatus, findStatusIssue, decide, issueBody };
