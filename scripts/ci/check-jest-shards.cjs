const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

function assertPartition(expected, parts) {
  assert.ok(expected.length, 'Jest discovery must not be empty');
  assert.equal(new Set(expected).size, expected.length, 'Duplicate test registration');
  assert.ok(parts.every(part => part.length), 'Empty Jest shard');
  assert.deepEqual(parts.flat().sort(), [...expected].sort(), 'Shards must run every discovered file exactly once');
}

function check(count) {
  assert.ok(Number.isInteger(count) && count > 1, 'Expected at least two shards');
  const root = path.resolve(__dirname, '../..');
  const list = (...args) => JSON.parse(execFileSync(process.execPath, [
    path.join(root, 'node_modules/jest/bin/jest.js'),
    '--listTests', '--json', '--runInBand', ...args,
  ], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 120000 }));
  const expected = list();
  const parts = Array.from({ length: count }, (_, i) => list(
    '--config', 'scripts/ci/jest.config.cjs', `--shard=${i + 1}/${count}`,
  ));
  assertPartition(expected, parts);
  console.log(`${expected.length} Jest files, exactly once across ${count} shards`);
}

module.exports = { assertPartition, check };
if (require.main === module) check(Number(process.argv[2]));
