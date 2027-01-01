'use strict';

// The two worked examples use only these inputs, including their own snapshot,
// dates and case totals. No real tool, date or parity fixture enters the example.
const catalog = require('../../../mcp-server/catalog');
const picture = require('../../../mcp-server/deckhand-picture');
const { encodeSnapshot } = require('../../../mcp-server/status-snapshot');
const snapshot = require('../../../mcp-server/data/deckhand_status.json');

const tools = [
  {
    name: 'snapback_energy', portedFrom: ['digitalmodel.tug.towline.snapback_recoil_energy'],
    compute: () => ({ references: ['Elastic energy of a linear spring, as implemented by digitalmodel snapback_recoil_energy'] }),
  },
  {
    name: 'surface_pressure_masp', portedFrom: ['digitalmodel.well.drilling.masp'],
    compute: () => ({ references: ['Static MASP screens of a vertical well, as implemented by digitalmodel well.drilling.masp (issue 7826). digitalmodel names Bourgoyne et al., Applied Drilling Engineering, SPE Textbook vol. 2 (1986), ch. 4, API Std 53 (MASP definitions) and the IADC Drilling Manual, well-control chapter; their editions and clauses are not confirmed'] }),
  },
];
const exampleSnapshot = {
  snapshot_utc: '2026-12-31T18:46Z',
  repos: ['aceengineer-website', 'digitalmodel'],
  in_proof: [
    ['surface_pressure_masp', 'aceengineer-website#884', '2026-12-30'],
    ['tug_rom31_current_factor', 'aceengineer-website#691', '2026-12-27'],
    ['tug_rom31_current_factor', 'aceengineer-website#604', '2026-12-25'],
  ],
  in_build: [['aceengineer-website#546', null, '2026-12-25', 'weld carbon equivalent and minimum preheat']],
  promised: [['digitalmodel#7292', '2026-12-25', 'top-tensioned risers (TTR) and dry-tree risers']],
};

// Run the synchronous MCP handler against a fixed registry. Restore its inputs
// even if an assertion or the offline example renderer throws.
function withExampleRegistry(run) {
  const { loadTools } = catalog;
  const { loadPicture } = picture;
  const saved = { ...snapshot };
  try {
    catalog.loadTools = () => tools;
    picture.loadPicture = () => ({
      live_utc: '2027-01-01T00:00Z', unbuilt: [],
      rows: new Map([
        ['snapback_energy', { since: '2026-12-19', total: 7 }],
        ['surface_pressure_masp', { since: '2027-01-01', total: 7 }],
      ]),
    });
    Object.assign(snapshot, encodeSnapshot(exampleSnapshot));
    return run();
  } finally {
    catalog.loadTools = loadTools;
    picture.loadPicture = loadPicture;
    Object.assign(snapshot, saved);
  }
}

module.exports = { withExampleRegistry };
