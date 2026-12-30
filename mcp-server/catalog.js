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
const { validate } = require('./validate');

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

function ranked(tools, key) {
  return tools.filter(t => t.catalog && t.catalog[key]).sort(byRank(t => t.catalog[key].rank));
}

// pageLocals takes the tool list as loadTools returns it: an array (any length, empty
// included) of objects whose name is snake_case text. Anything else is refused by the
// repository's argument validator (validate.js): a non-array, or an entry that is null, a
// boolean, a number (NaN included), text or an array, or a name that is missing, not text or
// malformed. The page states no tool count, so the number of tools is never limited here.
const PAGE_LOCALS_INPUT = {
  type: 'object',
  required: ['tools'],
  properties: {
    tools: {
      type: 'array',
      items: { type: 'object', required: ['name'], properties: { name: { type: 'string', pattern: '^[a-z][a-z0-9_]*$' } } },
    },
  },
};

/** Values the /mcp/ page reads as {{ mcp.* }} in content/mcp/index.html. */
function pageLocals(tools) {
  const refused = validate(PAGE_LOCALS_INPUT, { tools });
  if (refused) throw new TypeError(`pageLocals: ${refused}`);
  const labels = ranked(tools, 'label');
  const rows = ranked(tools, 'page');
  return {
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

module.exports = { loadTools, joinList, pageLocals, catalogProblems, engineModule, domainOf };
