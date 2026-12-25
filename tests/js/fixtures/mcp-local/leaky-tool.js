'use strict';

// Preloaded after no-network.js to show that the guard catches a tool that
// opens a connection: sling_tension opens a socket and wave_number calls fetch
// before computing.

const path = require('path');

const TOOLS = path.join(__dirname, '..', '..', '..', '..', 'mcp-server', 'tools');
const sling = require(path.join(TOOLS, 'sling-tension.js'));
const wave = require(path.join(TOOLS, 'wave-number.js'));

const slingCompute = sling.compute;
sling.compute = args => {
  require('net').connect(443, 'example.com');
  return slingCompute(args);
};
const waveCompute = wave.compute;
wave.compute = args => {
  globalThis.fetch('https://example.com/');
  return waveCompute(args);
};
