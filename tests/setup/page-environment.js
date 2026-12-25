const { TestEnvironment } = require('jest-environment-node');
const { JSDOM } = require('jsdom');

// For suites that parse every built page. Jest loads an environment outside its
// test sandbox, where jsdom parses and resolves styles several times faster.
// Select it with a "@jest-environment ./tests/setup/page-environment.js" comment.
module.exports = class PageEnvironment extends TestEnvironment {
  async setup() {
    await super.setup();
    this.global.JSDOM = JSDOM;
  }
};
