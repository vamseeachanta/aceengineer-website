'use strict';

// Issue #582 (pilot P198): find the Deckhand tool for a job described in plain language.
// Deterministic keyword and synonym scoring over mcp-server/catalogue.json (scripts/mcp/build-catalogue.js).
// Makes no model call and no network call, stores no input and calculates nothing.

const path = require('path');

const CATALOGUE_FILE = path.join(__dirname, '..', 'catalogue.json');
const MAX_MATCHES = 3;

let catalogueCache = null;
const catalogue = () => (catalogueCache ||= require(CATALOGUE_FILE));

// Field weights: a word in the tool name counts most, a word in an input name or the catalogue domain least.
// The domain (catalogue.json `domain`, for example "structural" or "naval_architecture") is a category many tools share,
// so it weighs as little as an input name: it finds the tools of a field when no more specific word matches (#582, #590 read).
const DOMAIN_WEIGHT = 1;
const FIELDS = [
  ['name', 4, entry => entry.name.replace(/_/g, ' ')],
  ['title', 3, entry => entry.title],
  ['purpose', 2, entry => entry.purpose],
  ['method', 1, entry => entry.method_references.join(' ')],
  ['inputs', 1, entry => entry.inputs.map(input => input.name.replace(/_/g, ' ')).join(' ')],
  ['domain', DOMAIN_WEIGHT, entry => entry.domain.replace(/_/g, ' ')],
];

const STOP = new Set(('a an and are at be by can do does for from given how i in is it its my need needed of on or '
  + 'our per the this to under use using what when which with without should would will each').split(' '));

// Plain words an engineer uses for the terms the catalogue uses. Each maps to catalogue words (after stemming).
const SYNONYMS = {
  pipeline: ['pipe'], pipelay: ['lay'], line: ['pipe'], tubular: ['pipe'],
  anode: ['anode', 'cathodic'], corrosion: ['corrosion', 'corroded'], metal: ['corroded'], defect: ['corroded'],
  npv: ['value'], irr: ['return'], payback: ['payback'], lcoe: ['levelised'], levelized: ['levelised'],
  monopile: ['pile'], deflection: ['lateral'], vortex: ['viv'], vibration: ['viv'],
  wavelength: ['wavelength', 'length'], dispersion: ['wave'],
  punch: ['punch'], jack: ['spudcan'], jackup: ['spudcan'], leg: ['spudcan'],
  sling: ['sling'], lift: ['sling'], lifting: ['sling'], crane: ['sling'],
  tow: ['tow', 'towline'], barge: ['tow'], tug: ['tug'], fender: ['berthing'], jetty: ['berthing'],
  weld: ['weld'], welding: ['weld'], preheat: ['preheat'],
  resistance: ['resistance'], hull: ['hull'], ship: ['hull'], power: ['power'],
  sloshing: ['sloshing'], slosh: ['sloshing'], tank: ['tank'],
  return: ['return'], design: ['extreme'], annual: ['yearly'], maxima: ['maxima'],
  semi: ['semisubmersible'], semisub: ['semisubmersible'],
  kick: ['kick'], well: ['hole', 'well'], drilling: ['drilling'],
  wind: ['wind'], farm: ['wind'], energy: ['energy'],
};

/** Lower case, split, stop words out, plural and verb endings off. */
function stem(word) {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

const words = text => String(text).toLowerCase().split(/[^a-z0-9]+/).filter(w => w && !STOP.has(w)).map(stem);

/** The catalogue words a job word stands for: own entries of SYNONYMS only, so "constructor" or "tostring" finds nothing inherited. */
const synonymsOf = word => (Object.hasOwn(SYNONYMS, word) ? SYNONYMS[word] : []);

/** Job words, each with the catalogue words it stands for. Input: a job text that passed inputSchema and crossCheck. */
function jobTerms(job) {
  return [...new Set(words(job))].map(word => ({ word, targets: [...new Set([word, ...synonymsOf(word).map(stem)])] }));
}

function indexOf(entries) {
  const fieldWords = entries.map(entry => FIELDS.map(([field, weight, text]) => [field, weight, new Set(words(text(entry)))]));
  const df = new Map();
  for (const fields of fieldWords) {
    for (const word of new Set(fields.flatMap(([, , set]) => [...set]))) df.set(word, (df.get(word) || 0) + 1);
  }
  return { fieldWords, df };
}

function score(fields, terms, df, total) {
  let sum = 0;
  const hits = [];
  for (const { word, targets } of terms) {
    let best = null;
    for (const target of targets) {
      for (const [field, weight, set] of fields) {
        if (!set.has(target)) continue;
        const value = weight * Math.log(1 + total / df.get(target));
        if (!best || value > best.value) best = { value, field, target };
      }
    }
    if (best) {
      sum += best.value;
      hits.push(best.target === word ? `${word} (${best.field})` : `${word} as ${best.target} (${best.field})`);
    }
  }
  return { sum, hits };
}

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['job'],
  properties: {
    job: {
      type: 'string',
      maxLength: 500,
      description: 'The job in plain language, for example: burst pressure of a subsea pipeline',
    },
  },
};

function crossCheck({ job }) {
  return words(job).length ? null : 'job: give at least one word that describes the job';
}

function compute({ job }) {
  const self = module.exports.name;
  const entries = catalogue().tools.filter(entry => entry.name !== self);
  const { fieldWords, df } = indexOf(entries);
  const terms = jobTerms(job);
  const matches = entries
    .map((entry, i) => ({ entry, ...score(fieldWords[i], terms, df, entries.length) }))
    .filter(row => row.sum > 0)
    .sort((a, b) => b.sum - a.sum || a.entry.name.localeCompare(b.entry.name))
    .slice(0, MAX_MATCHES)
    .map((row, i) => ({
      rank: i + 1,
      tool: row.entry.name,
      title: row.entry.title,
      score: Number(row.sum.toFixed(3)),
      inputs: row.entry.inputs.map(({ name, unit, required }) => ({ input: name, unit, required })),
      reason: `Matched ${row.hits.join(', ')}.`,
    }));
  return {
    result: { job, matches, catalogue_tools: entries.length, server_version: catalogue().server_version },
    method: 'Keyword and synonym scoring over the tool catalogue: each job word scores the weight of the best catalogue '
      + 'field it appears in (name 4, title 3, purpose 2, method references 1, input names 1, domain 1) times log(1 + N/df). No model call.',
    references: ['mcp-server/catalogue.json (Deckhand tool catalogue of this release)'],
    assumptions: [
      'A word scores once per tool, in its best field; synonyms map plain words to catalogue words and are listed in mcp-server/tools/find-tool.js.',
      'A ranking is a pointer to read the tool description, not a statement that the tool fits the job.',
    ],
    validity_range: ['The tools of this release, as listed in its catalogue.'],
    warnings: matches.length ? [] : ['no tool matched any word of the job; call deckhand_status to list the live tools'],
  };
}

module.exports = {
  name: 'find_tool',
  title: 'Find the Deckhand tool for a job',
  description: 'Up to 3 Deckhand tools for a job in plain words, ranked, with inputs and reason. Keyword scoring over the catalogue; no model call.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: [],
  source: 'mcp-server/tools/find-tool.js',
  links: {},
  example: { job: 'Burst pressure of a subsea pipeline' },
  catalog: {
    label: {
      text: 'a tool finder',
      intro: 'find the tool for a job',
    },
    page: {
      summary:
        'Ranks up to three Deckhand tools for a job described in plain words, with the inputs each needs and the '
        + 'words that matched. Deterministic keyword and synonym scoring over the tool catalogue.',
      basis: 'Deckhand tool catalogue of this release',
      example: 'Which Deckhand tool gives the burst pressure of a subsea pipeline?',
    },
  },
};
