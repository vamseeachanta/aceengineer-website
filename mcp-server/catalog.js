'use strict';

// The tool registry and every tool list derived from it.
//
// Each file in mcp-server/tools/ that exports `name` and `compute` is a tool.
// Its `catalog` export carries the text for the shared lists:
//
//   catalog: {
//     order: 20,                        // position in tools/list; omit to sort after the ordered tools by name
//     label: { rank, text, intro },     // short label (page description) and intro phrase on /mcp/
//     page: { rank, summary, basis, example },  // /mcp/ tool table and example prompt (HTML)
//   }
//
// A rank orders a tool within one list. Tools without a rank follow the ranked
// ones, by name. Adding a tool therefore touches only its own files: the server,
// the /mcp/ page (build.js) and the tests read the lists from here.

const fs = require('fs');
const path = require('path');

const TOOLS_DIR = path.join(__dirname, 'tools');
const UNRANKED = 500;

function byRank(rankOf) {
  return (a, b) => (rankOf(a) ?? UNRANKED) - (rankOf(b) ?? UNRANKED) || a.name.localeCompare(b.name);
}

function loadTools(dir = TOOLS_DIR) {
  const tools = fs.readdirSync(dir)
    .filter(file => file.endsWith('.js'))
    .sort()
    .map(file => require(path.join(dir, file)))
    .filter(mod => mod && typeof mod.name === 'string' && typeof mod.compute === 'function');
  // Drafts depend on unmerged engine code. Only an explicit server-side opt-in lists or calls them.
  if (dir === TOOLS_DIR && process.env.MCP_DRAFT_TOOLS === '1') {
    tools.push(...loadTools(path.join(__dirname, 'drafts')));
  }
  const seen = new Set();
  for (const tool of tools) {
    if (seen.has(tool.name)) throw new Error(`Duplicate MCP tool name ${tool.name}`);
    seen.add(tool.name);
  }
  return tools.sort(byRank(t => t.catalog && t.catalog.order));
}

/** "a", "a and b", "a, b and c" */
function joinList(items, conjunction = 'and') {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${conjunction} ${items[items.length - 1]}`;
}

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function numberWord(n) {
  if (!Number.isInteger(n) || n < 0 || n > 99) throw new Error(`No word for ${n}`);
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '');
}

const capitalise = s => s.charAt(0).toUpperCase() + s.slice(1);

function ranked(tools, key) {
  return tools.filter(t => t.catalog && t.catalog[key]).sort(byRank(t => t.catalog[key].rank));
}

/** Values the /mcp/ page reads as {{ mcp.* }} in content/mcp/index.html. */
function pageLocals(tools) {
  const labels = ranked(tools, 'label');
  const rows = ranked(tools, 'page');
  const count = numberWord(tools.length);
  return {
    count,
    Count: capitalise(count),
    labels: joinList(labels.map(t => t.catalog.label.text)),
    intro: joinList(labels.map(t => t.catalog.label.intro).filter(Boolean), 'or'),
    toolRows: rows.map(t => `<tr><td><code>${t.name}</code></td><td>${t.catalog.page.summary}</td>`
      + `<td>${t.catalog.page.basis}</td></tr>`).join('\n'),
    exampleRows: rows.map(t => `<tr><td><code>${t.name}</code></td><td>${t.catalog.page.example}</td></tr>`).join('\n'),
  };
}

const NO_ENGINE = 'deckhand';

/** Engine module of a tool: package and first sub-package of its first ported function. */
function engineModule(tool) {
  const first = tool.portedFrom && tool.portedFrom[0];
  return first ? first.split('.').slice(0, 2).join('.') : null;
}

/** Engine domain of a tool, for example tug or geotechnical; deckhand when it ports no engine function. */
const domainOf = tool => (engineModule(tool) || `${NO_ENGINE}.`).split('.')[1] || NO_ENGINE;

/** Fields each tool must supply; returns a list of problems. */
function catalogProblems(tools) {
  const problems = [];
  for (const t of tools) {
    const c = t.catalog || {};
    const need = [
      ['catalog.label.text', c.label && c.label.text],
      ['catalog.page.summary', c.page && c.page.summary],
      ['catalog.page.basis', c.page && c.page.basis],
      ['catalog.page.example', c.page && c.page.example],
    ];
    for (const [field, value] of need) {
      if (typeof value !== 'string' || !value.trim()) problems.push(`${t.name}: ${field} missing`);
    }
  }
  return problems;
}

module.exports = { loadTools, joinList, numberWord, pageLocals, catalogProblems, engineModule, domainOf };
