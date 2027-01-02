/**
 * find_tool: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Issue #582 (pilot P198): the 30 test requests and the hit@1 target of at least 80 %.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');
const { requests } = require('./fixtures/find-tool-requests.json');

describe('find_tool', () => {
  const { call } = server();
  const find = job => call('find_tool', { job }).structuredContent;

  test('constructor in a job description is an ordinary search term', () => {
    const { matches } = find('Sling tension for a marine constructor').result;
    expect(matches[0].tool).toBe('sling_tension');
    expect(matches[0].score).toBe(find('Sling tension for a marine').result.matches[0].score);
  });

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

  test('never proposes itself', () => {
    expect(find('find the right tool for my job').result.matches.map(m => m.tool)).not.toContain('find_tool');
  });
});

test('the published hit rates and worked example match the release catalogue', () => {
  const page = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../docs/mcp/tools/find_tool.md'), 'utf8');
  const { call } = server();
  const find = job => call('find_tool', { job }).structuredContent.result;
  const ranks = requests.map(([job, expected]) => find(job).matches.find(m => m.tool === expected)?.rank);
  for (const k of [3, 1]) {
    const hits = ranks.filter(rank => rank <= k).length;
    expect(page).toContain(`${hits}/${requests.length} (hit@${k} ${(100 * hits / requests.length).toFixed(1)} %)`);
  }
  const [args, sample] = [...page.matchAll(/^`{3}json\n([\s\S]*?)^`{3}$/gm)].map(m => JSON.parse(m[1]));
  // Each new catalogue tool moves every score by about 0.4 % (log(1 + N/df)). Two tool pull requests that were green alone
  // turned main red together on 29 Dec 2026, so the page may lag: the same tools, ranks, inputs and reasons, scores within 5 %.
  const live = find(args.job);
  const still = r => ({ ...r, catalogue_tools: null, matches: r.matches.map(m => ({ ...m, score: null })) });
  expect(still(sample)).toEqual(still(live));
  expect(Math.abs(sample.catalogue_tools / live.catalogue_tools - 1)).toBeLessThan(0.1);
  sample.matches.forEach((m, i) => expect(Math.abs(m.score / live.matches[i].score - 1)).toBeLessThan(0.05));
});

test('the published hit@3 misses name the live matches in their live order', () => {
  // Review round 3 of PR #882: a merge of main reordered a near tie and left this sentence wrong with every other check green.
  const page = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../docs/mcp/tools/find_tool.md'), 'utf8');
  const { call } = server();
  const find = job => call('find_tool', { job }).structuredContent.result.matches.map(m => m.tool);
  const code = names => names.map(n => `\`${n}\``).join(', ').replace(/, ([^,]*)$/, ' and $1');
  const misses = requests.filter(([job, expected]) => !find(job).includes(expected));
  const sentences = [...page.matchAll(/the request "([^"]+)" missed its expected tool, `(\w+)`, in the first three\. The three matches were ([^.]+), in that order\./g)];
  expect(sentences.map(s => [s[1], s[2]])).toEqual(misses);
  sentences.forEach(s => expect(s[3]).toBe(code(find(s[1]))));
});
