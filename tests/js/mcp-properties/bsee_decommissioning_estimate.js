'use strict';

// bsee_decommissioning_estimate looks data up rather than calculates, so it has no property spec.
module.exports = { lookup: 'Reads the pinned BSEE decommissioning snapshot; tests/js/mcp-tool-bsee-decommissioning-estimate.test.js compares every lease with the engine.' };
