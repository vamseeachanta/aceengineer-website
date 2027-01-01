'use strict';

// Finds a stated tool count ("80 tools", "Eighty read-only MCP tools", "fifty-six\ncalculation tools",
// "100+ tools") in page or doc text. Pages must not state one: a count goes stale with each new tool.
// The text is checked twice: as written, so attribute values such as a meta description count, and
// with the tags removed, so "<strong>80</strong> tools" counts too. "one of the tools" does not.

const NUMBER = '(?:\\d[\\d,]*\\+?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen'
  + '|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety'
  + '|hundred|thousand|dozen)(?:-[a-z]+)?';
// Up to three describing words may stand between the number and "tools"; a determiner or
// preposition may not ("skip section 2 to avoid duplicate tools" states no count).
const WORD = '(?:\\s+(?!(?:of|the|these|those|its|their|our|your|other|all|any|no|more|a|an|to|for|in|on|at|by|with|from|and|or|as)\\b)[a-z][a-z-]*)';
const COUNT = new RegExp(`(?<![\\w-])${NUMBER}${WORD}{0,3}\\s+(?:tools|calculators)\\b`, 'i');

const ENTITIES = { '&nbsp;': ' ', '&#160;': ' ', '&#xa0;': ' ', '&amp;': '&' };
const decode = text => text.replace(/&(?:nbsp|#160|#xa0|amp);/gi, e => ENTITIES[e.toLowerCase()]).replace(/\u00a0/g, ' ');

/** The first stated tool count in `text`, or null. */
function statedToolCount(text) {
  const asWritten = decode(text);
  const withoutTags = decode(text.replace(/<[^>]*>/g, ''));
  for (const view of [asWritten, withoutTags]) {
    const found = view.match(COUNT);
    if (found) return found[0].replace(/\s+/g, ' ');
  }
  return null;
}

module.exports = { statedToolCount };
