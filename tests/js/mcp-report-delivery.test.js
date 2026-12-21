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
