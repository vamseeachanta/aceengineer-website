const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { assertPartition } = require('./check-jest-shards.cjs');

for (const [name, parts] of [
  ['missing', [['a'], ['b']]],
  ['duplicate', [['a', 'b'], ['b', 'c']]],
  ['extra', [['a', 'b'], ['c', 'd']]],
  ['empty', [['a', 'b', 'c'], []]],
]) {
  test(`coverage guard rejects ${name} files`, () => {
    assert.throws(() => assertPartition(['a', 'b', 'c'], parts));
  });
}
test('coverage guard accepts an exact partition and rejects duplicate registration', () => {
  assertPartition(['a', 'b', 'c'], [['c'], ['b', 'a']]);
  assert.throws(() => assertPartition(['a', 'a'], [['a'], ['a']]));
});

test('duration assignment is deterministic, balanced and includes new files', () => {
  // Only the Jest base class is substituted; execute the actual sequencer.
  const sandbox = { module: { exports: {} }, __dirname, require: name =>
    name === '@jest/test-sequencer' ? { default: class {} } : require(name) };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'jest-sequencer.cjs'), 'utf8'), sandbox);
  const sequencer = new sandbox.module.exports();
  const root = path.resolve(__dirname, '../..');
  const names = ['metadata', 'mcp-properties', 'new-suite', 'theme'];
  const tests = names.map(name => ({ path: path.join(root, `tests/js/${name}.test.js`) }));
  const parts = [1, 2].map(shardIndex => Array.from(sequencer.shard([...tests], { shardIndex, shardCount: 2 }), t => t.path));
  assertPartition(tests.map(t => t.path), parts);
  assert.ok(parts[0][0].endsWith('metadata.test.js'));
  assert.ok(parts[1][0].endsWith('mcp-properties.test.js'));
  const reversed = [1, 2].map(shardIndex => Array.from(sequencer.shard([...tests].reverse(), { shardIndex, shardCount: 2 }), t => t.path));
  assert.deepEqual(parts, reversed);
});

test('CI preserves every project and changes only build setup and sequencing', () => {
  const normal = require('../../package.json').jest;
  const ci = require('./jest.config.cjs');
  const { globalSetup, ...expected } = normal;
  assert.equal(globalSetup, '<rootDir>/tests/setup/build.js');
  const { rootDir, testSequencer, ...actual } = ci;
  assert.equal(rootDir, path.resolve(__dirname, '../..'));
  assert.equal(testSequencer, '<rootDir>/scripts/ci/jest-sequencer.cjs');
  assert.deepEqual(actual, { ...expected, projects: expected.projects.map(project => ({ rootDir, ...project })) });
});

test('two projects cannot register the same file even within one shard', () => {
  const rootDir = path.resolve(__dirname, '../..');
  const projects = ['metadata', 'mcp-*', 'mcp-properties'].map(pattern => ({
    rootDir, testMatch: [`<rootDir>/tests/js/${pattern}.test.js`],
  }));
  // The two mcp-properties registrations both fit on shard 2 before metadata finishes.
  const config = { ...require('./jest.config.cjs'), projects };
  const result = require('node:child_process').spawnSync(process.execPath, [
    require.resolve('jest/bin/jest'), '--config', JSON.stringify(config),
    '--listTests', '--json', '--runInBand', '--shard=2/2',
  ], { cwd: rootDir, encoding: 'utf8' });
  assert.match(result.stderr, /Duplicate test registration.*mcp-properties\.test\.js/);
  assert.notEqual(result.status, 0);
});
