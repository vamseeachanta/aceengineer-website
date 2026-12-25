const path = require('node:path');
const Sequencer = require('@jest/test-sequencer').default;
const times = require('./jest-times.json');

const root = path.resolve(__dirname, '../..');
const file = test => path.relative(root, test.path).split(path.sep).join('/');
// New files participate immediately, with a one-second estimate until measured.
const duration = test => times[file(test)] ?? 1000;

module.exports = class DurationSequencer extends Sequencer {
  sort(tests) {
    return tests.sort((a, b) => duration(b) - duration(a) || file(a).localeCompare(file(b), 'en'));
  }

  shard(tests, { shardIndex, shardCount }) {
    // Each runner sees the same Jest discovery, including globs. Assign the
    // longest remaining file to the lightest job and start it first there.
    const jobs = Array.from({ length: shardCount }, () => ({ ms: 0, tests: [] }));
    for (const test of this.sort(tests)) {
      const job = jobs.reduce((a, b) => a.ms <= b.ms ? a : b);
      job.tests.push(test);
      job.ms += duration(test);
    }
    return jobs[shardIndex - 1].tests;
  }
};
