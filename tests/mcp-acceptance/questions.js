'use strict';

// Acceptance questions, one JSON file per tool in questions/<tool>.json, each an array of questions.
// The files are read in sorted file-name order, so the result does not depend on the file system.
//
// Question ids:
// - Q01 to Q43 were written before the per-tool files and keep their ids. Q01 to Q42 sit in the two
//   group files 00-catalog.json and 01-traps.json, which take no new questions; Q43 sits in
//   semisub_stability.json.
// - Every other question sits in the file of a tool it calls, questions/<tool>.json, and has the id
//   `<tool>-<n>`, n = 1, 2, ... in file order. Two tools cannot share a file name, so two pull
//   requests that add different tools cannot add the same id.
// tests/js/mcp-acceptance.test.js enforces these rules.

const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, 'questions');
const LEGACY_IDS = Object.freeze(Array.from({ length: 43 }, (_, i) => `Q${String(i + 1).padStart(2, '0')}`));
// Group files hold questions that call several tools; their names start with digits so they sort first.
const GROUP_FILE = /^\d{2}-[a-z-]+\.json$/;

/** [{ file, base, questions }] in sorted file-name order. */
function loadQuestionFiles(dir = DIR) {
  return fs.readdirSync(dir).filter(file => file.endsWith('.json')).sort().map(file => {
    const questions = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    if (!Array.isArray(questions)) throw new Error(`${file}: expected an array of questions`);
    return { file, base: file.slice(0, -'.json'.length), questions };
  });
}

/** All questions, file by file. */
function loadQuestions(dir = DIR) {
  return loadQuestionFiles(dir).flatMap(entry => entry.questions);
}

module.exports = { DIR, LEGACY_IDS, GROUP_FILE, loadQuestionFiles, loadQuestions };
