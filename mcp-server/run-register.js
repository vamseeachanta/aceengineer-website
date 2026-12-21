'use strict';

// The opt-in results folder is the register. Exclusive creation reserves a
// number even if two local sessions write the same tool at the same instant.
const fs = require('node:fs');
const path = require('node:path');

function prefixFor(tool, date) {
  return `DH-${tool.toUpperCase().replaceAll('_', '-')}-${date.replaceAll('-', '')}-`;
}

function identity(tool, digest, date, sequence) {
  return {
    report_id: prefixFor(tool, date) + String(sequence).padStart(4, '0'),
    run_id: digest.slice(7, 19),
    date,
  };
}

// A result without a register number is a copy, even when attached to a reply.
function copyIdentity(tool, digest, date) {
  return identity(tool, digest, date, 'R' + parseInt(digest.slice(7, 15), 16));
}

function register(dir, entry) {
  const date = entry.written_at.slice(0, 10);
  const prefix = prefixFor(entry.tool, date);
  let sequence = 1;
  for (const name of fs.readdirSync(dir)) {
    if (!name.startsWith(prefix)) continue;
    const match = /^(\d+)\.(?:json|html)$/.exec(name.slice(prefix.length));
    if (match && Number.isSafeInteger(+match[1])) sequence = Math.max(sequence, +match[1] + 1);
  }
  for (; Number.isSafeInteger(sequence); sequence++) {
    const run = identity(entry.tool, entry.digest, date, sequence);
    const text = JSON.stringify({ ...entry, ...run }, null, 2) + '\n';
    try {
      fs.writeFileSync(path.join(dir, run.report_id + '.json'), text, { flag: 'wx', mode: 0o600 });
      return { ...run, text };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  throw new Error('No report numbers available.');
}

module.exports = { identity, copyIdentity, register };
