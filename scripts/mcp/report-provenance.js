'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { identity } = require('../../mcp-server/run-register');
const { LOCAL_FORMAT } = require('./report-code');
const { isoRevision } = require('./report-sensitivity');
const { escape } = require('./report-figures');

const root = path.resolve(__dirname, '../..');
const revision = file => 'sha256:' + createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');
const reportFiles = ['scripts/mcp-report.js', 'scripts/mcp/report-sensitivity.js', 'scripts/mcp/report-provenance.js'];
const scripts = reportFiles.map(file => [file, revision(file)]);

function reportIdentity(text, saved) {
  const data = JSON.parse(text.replace(/^\uFEFF/, ''));
  const local = data.format === LOCAL_FORMAT ? data : {};
  const { tool, review: { digest } } = saved;
  if (local.report_id) {
    const date = new Date(local.written_at).toISOString().slice(0, 10);
    const sequence = Number(local.report_id.split('-').at(-1));
    const expected = identity(tool, digest, date, sequence);
    if (!Number.isSafeInteger(sequence) || sequence < 1 || local.digest !== digest || local.tool !== tool
      || Object.keys(expected).some(key => expected[key] !== local[key])) throw new Error('Inconsistent run register entry.');
    return { ...expected, registered: true };
  }
  // A bare reply has no run timestamp or register sequence. Mark its report
  // explicitly as a copy and never present the rendering date as a run date.
  const date = new Date(local.written_at || Date.now()).toISOString().slice(0, 10);
  return identity(tool, digest, date, 'R' + parseInt(digest.slice(7, 15), 16));
}

function libraryRevision(name) {
  const file = path.join(root, 'tests/parity/mcp-parity', name + '.json');
  // A tool with no engine has a parity file with only "tool" and "not_compared".
  if (fs.existsSync(file)) return require(file).digitalmodel?.commit;
  const other = require('../../tests/parity/mcp-parity-worldenergydata.json');
  return other.tools[name] && other.worldenergydata.commit;
}

// Keep the record in the portable file. Only the internal link reveals it.
function provenance(run, saved, tool, matches, sourceDigest) {
  const { code, inputs, review } = saved;
  const rows = [
    ['Report ID', run.report_id], ['Run ID', run.run_id],
    [run.registered ? 'Run date (UTC)' : 'Unregistered copy (UTC)', run.date],
    ['Program', code.server], ['Tool version', review.tool_version],
    ['Server commit', code.commit], ['Server source', sourceDigest],
    ['Module', tool.source], ['Module revision', matches ? revision(tool.source) : code.commit],
    ['Library', code.ported_from?.package], ['Library revision for parity tests', libraryRevision(tool.name)],
    ['Ported functions', code.ported_from?.functions.join(', ')],
    ...(matches && tool.name === 'pipe_pressure_containment_dnv' ? [
      ['API comparison module', 'mcp-server/tools/pipe-burst.js ' + revision('mcp-server/tools/pipe-burst.js')],
      ['ISO comparison source', 'digitalmodel.structural.analysis.wall_thickness_codes.iso_13623 at ' + isoRevision],
    ] : []),
    ...scripts,
    ['Result digest', review.digest],
  ];
  return `<aside id="provenance" aria-label="Report provenance" tabindex="-1">
<a href="#report">Return to report</a><h2>Report provenance</h2>
<dl>${rows.map(([name, value]) => `<dt>${escape(name)}</dt><dd>${escape(value || 'not established')}</dd>`).join('\n')}</dl>
<h3>Saved inputs</h3><pre>${escape(JSON.stringify(inputs, null, 2))}</pre></aside>`;
}

module.exports = { reportIdentity, provenance };
