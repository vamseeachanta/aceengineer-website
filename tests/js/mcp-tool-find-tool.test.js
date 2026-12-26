/**
 * find_tool: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Issue #582 (pilot P198): the 30 test requests and the hit@1 target of at least 80 %.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');
const { requests } = require('./fixtures/find-tool-requests.json');

describe('find_tool', () => {
  const { call } = server();
  const find = job => call('find_tool', { job }).structuredContent;

  test('the 30 test requests each name a tool of this release', () => {
    expect(requests).toHaveLength(30);
    const names = new Set(TOOLS.map(t => t.name));
    expect(requests.filter(([, expected]) => !names.has(expected))).toEqual([]);
  });

  test('hit@1 on the 30 requests is at least 80 % (P198 target)', () => {
    const ranks = requests.map(([job, expected]) => find(job).result.matches.map(m => m.tool).indexOf(expected));
    const hit1 = ranks.filter(r => r === 0).length / requests.length;
    const hit3 = ranks.filter(r => r >= 0 && r < 3).length / requests.length;
    const misses = requests.filter((_, i) => ranks[i] !== 0).map(([job, expected], i) => `${expected}: ${job}`);
    console.log(`find_tool P198: hit@1 ${(100 * hit1).toFixed(1)} %, hit@3 ${(100 * hit3).toFixed(1)} %; misses at 1: ${misses.join(' | ') || 'none'}`);
    expect(hit1).toBeGreaterThanOrEqual(0.8);
    expect(hit3).toBeGreaterThanOrEqual(hit1);
  });

  test('returns at most 3 tools, ranked, each with its inputs and a one-line reason', () => {
    const { result } = find('Burst pressure of a subsea pipeline to API RP 1111');
    expect(result.matches.length).toBeGreaterThan(0);
    expect(result.matches.length).toBeLessThanOrEqual(3);
    result.matches.forEach((match, i) => {
      expect(match.rank).toBe(i + 1);
      expect(Array.isArray(match.inputs)).toBe(true);
      expect(match.reason).toMatch(/^Matched /);
      expect(match.reason).not.toMatch(/\n/);
      if (i) expect(match.score).toBeLessThanOrEqual(result.matches[i - 1].score);
    });
    const burst = result.matches[0];
    expect(burst.tool).toBe('pipe_burst');
    expect(burst.inputs.find(input => input.required)).toBeDefined();
  });

  test('is deterministic: the same job gives the same reply', () => {
    const job = 'Lateral load and deflection of a monopile using p-y curves';
    expect(find(job)).toEqual(find(job));
  });

  test('a job that matches no tool returns no match and a warning, not a guess', () => {
    const reply = find('bake a sourdough loaf');
    expect(reply.result.matches).toEqual([]);
    expect(reply.warnings.join(' ')).toMatch(/no tool matched/);
  });

  // #590 after-merge read, point 1: "constructor" looked up SYNONYMS' inherited constructor function and threw.
  test.each(['burst pressure for a pipeline constructor', 'constructor', 'constructors', 'tostring valueof hasownproperty proto'])(
    'a word named like an Object property is a plain word: %s', job => {
      const reply = call('find_tool', { job });
      expect(reply.isError).toBe(false);
      expect(reply.structuredContent.result.matches.every(m => !/constructor|tostring|valueof|proto/.test(m.reason))).toBe(true);
    });

  test('the burst job with "constructor" added ranks as without it', () => {
    const rank = job => find(job).result.matches.map(m => [m.tool, m.score]);
    expect(rank('burst pressure for a pipeline constructor')).toEqual(rank('burst pressure for a pipeline'));
  });

  // #590 after-merge read, point 2: #582 asks for scoring over the catalogue domain as well.
  test.each(['structural', 'STRUCTURAL'])('the domain word %s finds the tools of that domain', job => {
    const { tools } = require('../../mcp-server/catalogue.json');
    const domain = tools.filter(t => t.domain === 'structural').map(t => t.name).sort();
    expect(domain.length).toBe(3);
    const { result, warnings } = find(job);
    expect(warnings).toEqual([]);
    expect(result.matches.map(m => m.tool).sort()).toEqual(domain);
    // Each matched only through its domain: weight 1 times ln(1 + N/df) with df 3.
    const expected = Math.log(1 + result.catalogue_tools / 3);
    result.matches.forEach(m => {
      expect(m.reason).toMatch(/\(domain\)/);
      expect(m.score).toBeCloseTo(expected, 3);
    });
  });

  test('a domain word of two words (naval_architecture) matches in the domain field', () => {
    const { tools } = require('../../mcp-server/catalogue.json');
    const naval = new Set(tools.filter(t => t.domain === 'naval_architecture').map(t => t.name));
    expect(naval.size).toBe(4);
    const { result } = find('naval architecture');
    expect(result.matches).toHaveLength(3);
    result.matches.forEach(m => expect([m.tool, naval.has(m.tool)]).toEqual([m.tool, true]));
    expect(result.matches.filter(m => /naval \(domain\)/.test(m.reason)).length).toBeGreaterThan(0);
  });

  // Accepted input domain: { job } only, job a JSON text of at most 500 characters with at least one word that is
  // not a stop word. The server checks it with validate() (mcp-server/validate.js) against inputSchema, then crossCheck.
  test.each([
    ['true', true], ['false', false], ['null', null], ['a number', 7], ['zero', 0], ['NaN (sent as JSON null)', JSON.parse(JSON.stringify(NaN))],
    ['a list', ['burst']], ['an object', { text: 'burst' }], ['an empty text', ''], ['punctuation only', ' ?! '],
    ['stop words only', 'what is the'], ['501 characters', 'a'.repeat(497) + ' burst'.slice(0, 4)],
  ])('refuses job as %s', (_, job) => {
    expect(call('find_tool', { job }).isError).toBe(true);
  });

  test.each([[{}], [{ job: 'burst', extra: 1 }], [null], [[]]])('refuses the arguments %j', args => {
    expect(call('find_tool', args).isError).toBe(true);
  });

  test('never proposes itself', () => {
    expect(find('find the right tool for my job').result.matches.map(m => m.tool)).not.toContain('find_tool');
  });
});
