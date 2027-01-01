'use strict';

const { brotliCompressSync, brotliDecompressSync } = require('node:zlib');

// Group like fields (dates, references, totals) before compression. Transposing
// twice restores row order, including empty stages and null dates or totals.
function transpose(rows) {
  return rows.length ? rows[0].map((_, i) => rows.map(row => row[i])) : [];
}

function transposeStages(stages) {
  return Object.fromEntries(Object.entries(stages).map(([name, rows]) => [name, transpose(rows)]));
}

function encodeSnapshot({ snapshot_utc, repos, ...stages }) {
  const columns = JSON.stringify(transposeStages(stages));
  return { snapshot_utc, repos, columns_br: brotliCompressSync(columns).toString('base64') };
}

function decodeSnapshot(stored) {
  // Earlier snapshots hold the four arrays directly.
  if (!Object.hasOwn(stored, 'columns_br')) return stored;
  const { snapshot_utc, repos, columns_br } = stored;
  const columns = brotliDecompressSync(Buffer.from(columns_br, 'base64'));
  return { snapshot_utc, repos, ...transposeStages(JSON.parse(columns.toString('utf8'))) };
}

module.exports = { encodeSnapshot, decodeSnapshot };
