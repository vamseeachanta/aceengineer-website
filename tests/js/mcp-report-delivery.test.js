'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { server, toolNamed } = require('./mcp-tools/_helpers');
const { createSession, sourceDigest } = require('../../mcp-server/local');
const { readEnvelope } = require('../../scripts/mcp-review');
const { renderReport } = require('../../scripts/mcp-report');

const commit = 'a'.repeat(40);
const digest = sourceDigest();
const clock = () => new Date('2026-12-20T23:59:59Z');
const attach = { 'com.aceengineer/report': true };
const modern = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': {},
};
const rpc = (method, params) => ({ jsonrpc: '2.0', id: 7, method, params });
const call = (name, meta) => rpc('tools/call', { name, arguments: toolNamed(name).example, _meta: meta });
const initialize = version => rpc('initialize', { protocolVersion: version, capabilities: {}, clientInfo: { name: 'test', version: '1' } });

describe('one-page reports in the local run register', () => {
  let resultsDir, send;
  beforeEach(() => {
    resultsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'deckhand-'));
    const session = createSession({ resultsDir, clock, commit, digest });
    send = message => JSON.parse(session.handleLine(JSON.stringify(message)));
  });
  afterEach(() => fs.rmSync(resultsDir, { recursive: true, force: true }));

  test.each(['sn_fatigue_life', 'cathodic_protection_anode_design', 'mooring_catenary'])(
    '%s returns the registered report with the unchanged calculation', name => {
      const reply = send(call(name, attach));
      const envelope = readEnvelope(JSON.stringify(reply));
      const id = 'DH-' + name.toUpperCase().replaceAll('_', '-') + '-20261220-0001';
      const json = fs.readFileSync(path.join(resultsDir, id + '.json'), 'utf8');
      const html = fs.readFileSync(path.join(resultsDir, id + '.html'), 'utf8');
      expect(readEnvelope(json)).toEqual(envelope);
      expect(envelope.inputs).toEqual(toolNamed(name).example);
      expect(envelope.review.status).toBe('provisional');
      expect(html).toBe(renderReport(json));
      expect(html).toContain('class="page-one"');
      expect(html).toContain('id="provenance"');
      for (const value of [id, digest, commit, envelope.review.digest]) expect(html).toContain(value);
      expect(reply.result.content.at(-1)).toMatchObject({
        type: 'resource', resource: { uri: 'deckhand://reports/' + id + '.html', mimeType: 'text/html', text: html },
      });
      expect(JSON.stringify(reply)).not.toContain(resultsDir);
    });

  test('the link renders only when read, once, for the exact run', () => {
    const params = { _meta: modern };
    expect(send(rpc('server/discover', params)).result.capabilities.resources).toBeDefined();
    const link = send(call('mooring_catenary', modern)).result.content.at(-1);
    expect(link).toMatchObject({ type: 'resource_link', mimeType: 'text/html', name: 'DH-MOORING-CATENARY-20261220-0001.html' });
    expect(fs.readdirSync(resultsDir)).toEqual(['DH-MOORING-CATENARY-20261220-0001.json']);
    const read = rpc('resources/read', { ...params, uri: link.uri });
    const response = send(read);
    expect(response.result.resultType).toBe('complete');
    const html = fs.readFileSync(path.join(resultsDir, link.name), 'utf8');
    expect(response.result.contents).toEqual([{ uri: link.uri, mimeType: 'text/html', text: html }]);
    expect(send(read)).toEqual(response);
    expect(fs.readdirSync(resultsDir)).toHaveLength(2);
    expect(send(rpc('resources/list', {})).result.resources).toEqual([]);
    fs.writeFileSync(path.join(resultsDir, link.name), 'edited');
    expect(send(read).error.code).toBe(-32002);
  });

  test('another session cannot read a link and an existing HTML file is never overwritten', () => {
    send(initialize('2025-06-18'));
    const link = send(call('sn_fatigue_life')).result.content.at(-1);
    const read = rpc('resources/read', { uri: link.uri });
    const other = createSession({ resultsDir, clock, commit, digest });
    expect(JSON.parse(other.handleLine(JSON.stringify(read))).error.code).toBe(-32002);
    const output = path.join(resultsDir, link.name);
    fs.writeFileSync(output, 'keep this file');
    const reply = send(read);
    expect(reply.error.code).toBe(-32603);
    expect(reply.error.message).not.toContain(resultsDir);
    expect(fs.readFileSync(output, 'utf8')).toBe('keep this file');
  });

  test('a refused call, a foreign URI and an edited record cannot issue reports', () => {
    send(initialize('2025-11-25'));
    const refused = send(rpc('tools/call', { name: 'mooring_catenary', arguments: {}, _meta: attach }));
    expect(refused.result.isError).toBe(true);
    expect(refused.result.content).toHaveLength(1);
    expect(fs.readdirSync(resultsDir)).toEqual([]);
    const { uri } = send(call('mooring_catenary')).result.content.at(-1);
    expect(uri).toBe('deckhand://reports/DH-MOORING-CATENARY-20261220-0001.html');
    const read = value => send(rpc('resources/read', { uri: value }));
    expect(read('deckhand://reports/../unknown.html').error.code).toBe(-32002);
    const [name] = fs.readdirSync(resultsDir);
    fs.writeFileSync(path.join(resultsDir, name), '{}');
    expect(read(uri).error.code).toBe(-32002);
    expect(fs.readdirSync(resultsDir)).toEqual([name]);
  });

  // #487 review round 2, point 3: ResourceLink first appears in protocol 2025-06-18.
  // Earlier clients validate content against Text, Image, (Audio) and EmbeddedResource only.
  test.each([
    ['2024-11-05', 'text'], ['2025-03-26', 'text'], [null, 'text'],
    ['2025-06-18', 'resource_link'], ['2025-11-25', 'resource_link'],
  ])('a stdio session initialized at %s gets a %s report item', (version, type) => {
    if (version) expect(send(initialize(version)).result.protocolVersion).toBe(version);
    const content = send(call('mooring_catenary')).result.content;
    expect(content.map(item => item.type)).toEqual(['text', type]);
    const uri = 'deckhand://reports/DH-MOORING-CATENARY-20261220-0001.html';
    if (type === 'text') expect(content[1].text).toBe(`One-page report DH-MOORING-CATENARY-20261220-0001.html: read ${uri} with resources/read.`);
    else expect(content[1].uri).toBe(uri);
    // The same register entry is readable either way, and an attachment is an embedded resource in every version.
    expect(send(rpc('resources/read', { uri })).result.contents[0].uri).toBe(uri);
    expect(send(call('mooring_catenary', attach)).result.content.at(-1).type).toBe('resource');
  });

  test('an unsupported version at initialize is answered with 2025-11-25, which takes links', () => {
    expect(send(initialize('2023-01-01')).result.protocolVersion).toBe('2025-11-25');
    expect(send(call('mooring_catenary')).result.content.at(-1).type).toBe('resource_link');
  });
});

test('a legacy HTTP client names its version in the header; a copy is a text item or an embedded resource', () => {
  const { post } = server({ env: { VERCEL_GIT_COMMIT_SHA: commit } });
  for (const version of ['2024-11-05', '2025-03-26', '2025-06-18']) {
    const content = post(call('mooring_catenary'), { 'mcp-protocol-version': version }).json.result.content;
    expect(content.map(item => item.type)).toEqual(['text', 'text']);
  }
});

test('HTTP names a copy by default and attaches it on request without changing the digest', () => {
  const { post } = server({ env: { VERCEL_GIT_COMMIT_SHA: commit }, clock: () => clock().getTime() });
  const name = 'sn_fatigue_life';
  const plain = post(call(name)).json.result;
  const reply = post(call(name, { ...modern, ...attach })).json.result;
  const { resource } = reply.content.at(-1);
  expect(resource.uri).toMatch(/^deckhand:\/\/reports\/DH-SN-FATIGUE-LIFE-20261220-R\d+\.html$/);
  expect(plain.content.at(-1).text).toContain(resource.uri.split('/').at(-1));
  expect(plain.content.at(-1).text).toContain('com.aceengineer/report');
  expect(plain.content.every(block => block.type === 'text')).toBe(true);
  expect(reply.structuredContent).toEqual(plain.structuredContent);
  expect(reply.resultType).toBe('complete');
  expect(resource.text).toContain('Unregistered copy');
  expect(resource.text).toContain(resource.uri.split('/').at(-1).replace('.html', ''));
  expect(resource.text).toContain(reply.structuredContent.review.digest);
  expect(resource.text).toContain(digest);
});

// #487 review round 2, point 2: an attachment inside the public call must end inside
// the 10 s function limit (vercel.json) for every valid input, and keep the calculation.
describe('the rerun budget of an unregistered copy', () => {
  const { withRerunBudget, rerun } = require('../../scripts/mcp/report-code');
  const { HOSTED_RERUN_MS } = require('../../mcp-server/reports');
  const semisub = toolNamed('semisub_stability');
  const repeat = k => ({
    ...semisub.example,
    tanks: Array(k).fill(semisub.example.tanks).flat(),
    compartments: Array(k).fill(semisub.example.compartments).flat(),
  });
  const stopped = /An unregistered copy stops its reruns after 5 s so that the call returns inside the hosted time limit/g;
  const attached = (post, args) => post(rpc('tools/call', { name: 'semisub_stability', arguments: args, _meta: { ...modern, ...attach } })).json.result;

  test('a spent budget leaves out the sweep and Appendix C and keeps the calculation', () => {
    // A clock that has run out by the first rerun: deterministic on any machine.
    let reads = 0;
    const { post } = server({ env: { VERCEL_GIT_COMMIT_SHA: commit }, rerunClock: () => (reads++ ? 1e12 : 0) });
    const plain = post(rpc('tools/call', { name: 'semisub_stability', arguments: semisub.example })).json.result;
    const reply = attached(post, semisub.example);
    expect(reply.isError).toBe(false);
    expect(reply.structuredContent).toEqual(plain.structuredContent);
    const html = reply.content.at(-1).resource.text;
    expect(html.match(stopped)).toHaveLength(2); // the sweep plot and the sensitivity table
    expect(html).not.toContain('class="response-table"');
    expect(html).toContain('class="page-one"');
    expect(html).toContain(reply.structuredContent.review.digest);
  });

  test('80 tanks and 10 compartments return the calculation and a bounded copy inside the limit', () => {
    const { post } = server({ env: { VERCEL_GIT_COMMIT_SHA: commit } });
    const started = Date.now();
    const reply = attached(post, repeat(10));
    const elapsed = Date.now() - started;
    expect(reply.isError).toBe(false);
    expect(reply.structuredContent.inputs.tanks).toHaveLength(80);
    expect(reply.content.at(-1).type).toBe('resource');
    expect(reply.content.at(-1).resource.text).toMatch(stopped);
    // Budget plus one last rerun and the rest of the page; forwarding (2 s) comes on top on Vercel.
    expect(elapsed).toBeLessThan(HOSTED_RERUN_MS + 2500);
  }, 30000);

  test('the budget accepts only a finite number of milliseconds in (0, 60000] and a numeric clock', () => {
    const fn = () => 'ran';
    expect(withRerunBudget(1, fn)).toBe('ran');
    expect(withRerunBudget(60000, fn)).toBe('ran');
    for (const ms of [0, -1, 60001, NaN, Infinity, -Infinity, true, false, null, undefined, '3000', ' ', '1e3', 3000n,
      new Date(), [3000], { ms: 3000 }, () => 3000, Symbol('ms')]) {
      expect(() => withRerunBudget(ms, fn)).toThrow(/^Rerun budget refused/);
    }
    for (const clockValue of [NaN, Infinity, null, undefined, '0', true, new Date(), 0n]) {
      expect(() => withRerunBudget(1000, fn, () => clockValue)).toThrow(/^Rerun budget refused/);
    }
    expect(() => withRerunBudget(1000, 'not a function')).toThrow(/^Rerun budget refused/);
    expect(() => withRerunBudget(1000, fn, 0)).toThrow(/^Rerun budget refused/);
  });

  test('outside a budget, and after one ends or throws, reruns are not limited', () => {
    const args = semisub.example;
    const tool = require('../../mcp-server/catalog').loadTools().find(t => t.name === 'semisub_stability');
    expect(rerun(tool, args)).toBeTruthy();
    expect(() => withRerunBudget(1, () => rerun(tool, args), (() => { let t = 0; return () => (t += 10); })()))
      .toThrow(/stops its reruns/);
    expect(() => withRerunBudget(1000, () => { throw new Error('inner'); })).toThrow('inner');
    expect(rerun(tool, args)).toBeTruthy();
    // A clock that reads NaN mid-run stops the reruns rather than letting them run on.
    let first = true;
    expect(() => withRerunBudget(1000, () => rerun(tool, args), () => (first ? (first = false, 0) : NaN))).toThrow(/stops its reruns/);
  });
});
