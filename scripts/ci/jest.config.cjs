// Use the offline artifact built with full git history. Local npm test still builds.
const { globalSetup, ...config } = require('../../package.json').jest;
if (globalSetup !== '<rootDir>/tests/setup/build.js') {
  throw new Error('Review the new Jest prerequisite before reusing dist');
}

const rootDir = require('node:path').resolve(__dirname, '../..');
module.exports = {
  ...config,
  rootDir,
  projects: config.projects.map(project => ({ rootDir, ...project })),
  testSequencer: '<rootDir>/scripts/ci/jest-sequencer.cjs',
};
