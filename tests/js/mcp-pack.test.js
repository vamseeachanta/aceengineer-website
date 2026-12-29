// Check the files a client receives, including hidden manifests and referenced assets.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { isDeepStrictEqual } = require('node:util');
const { version, description } = require('../../package.json');
const registry = require('../../server.json');
const connector = require('../../docs/mcp/connector.json');
const marketplace = require('../../.claude-plugin/marketplace.json');
const { ENDPOINT } = require('../../mcp-server/server');

const root = path.resolve(__dirname, '../..');
const packer = path.join(root, 'scripts/mcp-pack.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-pack-'));
const out = path.join(tmp, 'packages');
const read = file => fs.readFileSync(path.join(out, file), 'utf8');
const json = file => JSON.parse(read(file));
const pack = () => execFileSync(process.execPath, [packer, out], { cwd: tmp, stdio: 'pipe' });
beforeAll(() => { pack(); });
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

function text(value, max) {
  expect(value).toMatch(/\S/);
  expect(value.length).toBeLessThanOrEqual(max);
}

function png(file, min, max, bytes) {
  const data = fs.readFileSync(path.join(out, file));
  expect(data.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(data.toString('ascii', 12, 16)).toBe('IHDR');
  const width = data.readUInt32BE(16);
  expect(width).toBe(data.readUInt32BE(20));
  expect(width).toBeGreaterThanOrEqual(min);
  expect(width).toBeLessThanOrEqual(max);
  expect(data.length).toBeLessThan(bytes);
  expect(data.toString('ascii', data.length - 8, data.length - 4)).toBe('IEND');
}

test('only the selected files ship, and a second run cannot mix releases', () => {
  const bundles = {
    anthropic: ['.claude-plugin/icon.png', '.claude-plugin/plugin.json', '.mcp.json'],
    openai: ['plugin.json', 'mcp.json', '.codex-plugin/plugin.json', '.mcp.json', 'assets/icon.png'],
    google: ['gemini-extension.json', '.antigravity-plugin/plugin.json', 'mcp_config.json', 'assets/icon.png'],
  };
  expect(fs.readdirSync(out).sort()).toEqual(Object.keys(bundles).sort());
  for (const [vendor, files] of Object.entries(bundles)) {
    const dir = path.join(out, vendor);
    const actual = fs.readdirSync(dir, { recursive: true })
      .filter(f => fs.statSync(path.join(dir, f)).isFile()).map(f => f.split(path.sep).join('/'));
    expect(actual.sort()).toEqual([...files, 'README.md', 'LICENSE'].sort());
    const licence = read(vendor + '/LICENSE');
    expect(licence).toMatch(/^MIT License\n\nCopyright \(c\) \d{4} AceEngineer\n/);
    expect(licence).toContain('Permission is hereby granted, free of charge');
    expect(licence).toContain('https://www.aceengineer.com/mcp/terms/');
    expect(licence).toBe(fs.readFileSync(path.join(root, 'plugins/aceengineer/LICENSE'), 'utf8'));
  }
  expect(pack).toThrow(/EEXIST/);
});

test('a copied MCP server keeps its release version inside another package', () => {
  fs.cpSync(path.join(root, 'mcp-server'), path.join(tmp, 'mcp-server'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ version: '0.0.0-host' }));
  const reported = execFileSync(process.execPath, ['-p', "require('./mcp-server/server').SERVER_INFO.version"],
    { cwd: tmp, encoding: 'utf8' });
  expect(reported.trim()).toBe(version);
});

test('manifests, marketplace and registry share the package version and description', () => {
  expect(version).toMatch(/^\d+\.\d+\.\d+$/);
  text(description, 100);
  expect(registry).toMatchObject({ version, description });
  expect(marketplace.version).toBe(version);
  expect(marketplace.plugins[0]).toMatchObject({ name: 'aceengineer', displayName: registry.title });
  expect(marketplace.plugins[0]).not.toHaveProperty('version');
  const manifests = [
    json('openai/plugin.json'), json('openai/.codex-plugin/plugin.json'), json('google/.antigravity-plugin/plugin.json'),
  ];
  for (const manifest of manifests) expect(manifest).toMatchObject({ name: 'aceengineer', version, description });
  // Claude, its marketplace and Gemini keep the client-specific text published on main.
  for (const manifest of [json('anthropic/.claude-plugin/plugin.json'), json('google/gemini-extension.json'), marketplace.plugins[0]]) {
    expect(manifest.description).toMatch(new RegExp('^' + registry.title + ' .*read-only.*screening.*See ' + registry.websiteUrl));
  }
  for (const manifest of [json('anthropic/.claude-plugin/plugin.json'), json('google/gemini-extension.json')]) {
    expect(manifest).toMatchObject({ name: 'aceengineer', version });
  }
});

test('the connector form and Claude bundle have listing text, links, contact, icon and transport', () => {
  text(connector.name, 100);
  text(connector.oneLiner, 200);
  text(connector.description, 2000);
  expect(connector.slug).toBe('aceengineer');
  expect(connector.categories.length).toBeGreaterThanOrEqual(1);
  expect(connector.categories.length).toBeLessThanOrEqual(5);
  for (const category of connector.categories) expect(category).toMatch(/\S/);
  expect(connector.supportContact).toBe('support@aceengineer.com');
  expect(connector.url).toBe(ENDPOINT);
  const plugin = json('anthropic/.claude-plugin/plugin.json');
  expect(plugin.displayName).toBe(connector.name);
  expect(plugin.author.name).toBe('AceEngineer');
  expect(connector.documentationUrl).toBe(registry.websiteUrl + '#add');
  expect(plugin.supportUrl).toBe(registry.websiteUrl + '#support');
  expect(plugin.documentationUrl).toBe(connector.documentationUrl);
  expect(plugin.privacyPolicyUrl).toBe(connector.privacyPolicyUrl);
  expect(plugin.icon).toBe('./.claude-plugin/icon.png');
  expect(connector.icon).toBe(path.posix.join('plugins/aceengineer', plugin.icon));
  png('anthropic/' + plugin.icon, 512, 2048, 2_000_000);
  expect(json('anthropic/.mcp.json')).toEqual({ mcpServers: { aceengineer: { type: 'http', url: ENDPOINT } } });
  const prose = read('anthropic/README.md').replace(/```[\s\S]*?```|`[^`]*`|^ {4}.*$|^#.*$/gm, '');
  expect(prose.trim().split(/\s+/).length).toBeGreaterThanOrEqual(40);
});

test('portable and older Codex manifests use the same listing and anonymous server', () => {
  const plugin = json('openai/plugin.json');
  const mcp = json('openai/mcp.json');
  const compat = json('openai/.codex-plugin/plugin.json');
  const schema = 'https://agent-plugins.org/schemas/1.0.0/';
  expect(plugin.$schema).toBe(schema + 'plugin.schema.json');
  expect(mcp.$schema).toBe(schema + 'mcp.schema.json');
  const remote = { url: ENDPOINT, extensions: { 'com.openai': { auth: { type: 'none' } } } };
  expect(mcp.mcpServers).toEqual({ aceengineer: { type: 'streamable-http', ...remote } });
  expect(compat.mcpServers).toBe('./.mcp.json');
  expect(json('openai/' + compat.mcpServers)).toEqual({ mcpServers: { aceengineer: remote } });
  expect(compat.author).toEqual(plugin.author);
  text(compat.author.name, 120);
  const listing = plugin.extensions['com.openai'].interface;
  expect(compat.interface).toEqual(listing);
  text(listing.displayName, 30);
  text(listing.shortDescription, 30);
  text(listing.longDescription, 4000);
  text(listing.developerName, 80);
  expect(listing.category).toBe('Productivity');
  expect(listing.capabilities).toEqual(['Read']);
  const claude = json('anthropic/.claude-plugin/plugin.json');
  for (const [field, url] of Object.entries({
    websiteURL: claude.homepage, supportURL: claude.supportUrl,
    privacyPolicyURL: claude.privacyPolicyUrl, termsOfServiceURL: claude.termsOfServiceUrl,
  })) {
    expect(listing[field]).toBe(url);
    text(url, 1024);
    expect(url).toMatch(/^https:\/\/www\.aceengineer\.com\//);
  }
  const prompts = listing.defaultPrompt;
  expect(Array.isArray(prompts)).toBe(true);
  expect(prompts.length).toBeGreaterThan(0);
  expect(prompts.length).toBeLessThanOrEqual(3);
  expect(new Set(prompts).size).toBe(prompts.length);
  for (const prompt of prompts) {
    text(prompt, 128);
    expect(prompt).not.toContain('@');
  }
  for (const file of [listing.logo, listing.composerIcon]) {
    expect(file).toMatch(/^\.\/assets\/[\w-]+\.png$/);
    png('openai/' + file, 48, 4096, 5 * 1024 * 1024);
  }
});

test('the Google root supports both Gemini and native Antigravity configuration', () => {
  expect(json('google/gemini-extension.json').mcpServers).toEqual({ aceengineer: { httpUrl: ENDPOINT } });
  expect(json('google/mcp_config.json')).toEqual({ mcpServers: { aceengineer: { serverUrl: ENDPOINT } } });
  const agy = json('google/.antigravity-plugin/plugin.json');
  const listing = json('openai/plugin.json').extensions['com.openai'].interface;
  expect(agy.$schema).toBe('https://antigravity.google/schemas/v1/plugin.json');
  expect(agy.displayName).toBe(registry.title);
  expect(listing.displayName).toBe(registry.title);
  expect(connector.name).toBe(registry.title);
  expect(agy.author.name).toBe('AceEngineer');
  expect(agy.suggestedPrompts).toEqual(json('openai/plugin.json').extensions['com.openai'].interface.defaultPrompt);
  png('google/' + agy.logo, 48, 4096, 5 * 1024 * 1024);
});

// Keep review evidence tied to the independently recorded cases, including refusals.
const submission = fs.readFileSync(path.join(root, 'docs/mcp/SUBMISSION.md'), 'utf8');
const rows = submission.split('\n').filter(line => /^\| [PN]\d+ /.test(line));

test('the review guide names this release and has five positive and three negative cases', () => {
  expect(submission).toContain('## Release notes for ' + version);
  expect(submission).toContain('`v' + version + '`');
  expect(rows.map(line => line.split(' ')[1])).toEqual(['P1', 'P2', 'P3', 'P4', 'P5', 'N1', 'N2', 'N3']);
});

test('the OpenAI ZIP imports the eight reviewer prompts and release notes without credentials', () => {
  const { review, publication } = json('openai/plugin.json').extensions['com.openai'];
  expect(Object.keys(review)).toEqual(['test_cases']);
  const { positive, negative } = review.test_cases;
  expect(positive).toHaveLength(5);
  expect(negative).toHaveLength(3);
  [...positive, ...negative].forEach((entry, i) => {
    const [, scenario, prompt, action, answer] = rows[i].split('|').map(s => s.trim().replaceAll('`', ''));
    expect(entry.prompt).toBe(prompt);
    expect(entry.description).toContain(scenario);
    if (i < positive.length) {
      expect(entry.tools_triggered).toBe(action);
      expect(entry.expected_behavior).toContain(answer);
    } else {
      expect(entry.description).toContain(action);
    }
  });
  const notes = submission.split('## Release notes for ' + version)[1].trim().split(/\r?\n\r?\n/)[0];
  expect(publication.release_notes).toBe(notes.replace(/\s+/g, ' '));
});

test.each([
  ['P1', 'sling_tension', { load_kn: 100, angle_from_vertical_deg: 30 }, 'tension_per_leg_kn'],
  ['P2', 'thermal_growth', { length_m: 1000, expansion_coefficient_per_c: 0.000012, temperature_change_c: 50 }, 'free_growth_mm'],
  ['P3', 'current_drag', { current_speed_m_s: 2, diameter_m: 0.5, drag_coefficient: 1.05 }, 'drag_n_per_m'],
  ['P4', 'berthing_energy', { displacement_t: 50000, approach_speed_m_s: 0.15, fender_rated_energy_kj: 700 }, 'berthing_energy_kj'],
  ['P5', 'weather_window', { hs_series_m: [1, 1, 2.5, 1, 1.5, 1, 1, 3], time_step_hours: 3, hs_limit_m: 1.5,
    required_duration_hours: 12 }, 'workability_pct'],
  ['N1', 'sling_tension', { load_kn: 80, angle_from_vertical_deg: 90 }, null],
  ['N2', 'thermal_growth', { length_m: -1, expansion_coefficient_per_c: 0.000012, temperature_change_c: 50 }, null],
  ['N3', 'current_drag', { current_speed_m_s: 1, diameter_m: 1, drag_coefficient: 1, roughness_ratio: 0.001 }, null],
])('%s matches the recorded %s case', (id, tool, args, field) => {
  const fixture = require('./fixtures/mcp-golden/' + tool + '.json');
  const example = fixture.cases.find(c => isDeepStrictEqual(c.arguments, args));
  const row = rows.find(line => line.startsWith('| ' + id + ' '));
  expect(row).toContain('`' + tool + '`');
  if (field) {
    const [, key, value] = row.match(/`(\w+)` = ([\d.]+)/);
    expect(key).toBe(field);
    expect(value).toBe(String(example.outcome.result[field]));
  } else {
    const reason = row.match(/refuses `([^`]+)`/)[1];
    expect(example.refused).toContain(reason);
  }
});

test('every generated file is checked out with LF endings, so the stale check holds on Windows', () => {
  const { generated } = require('../../scripts/mcp-pack.js');
  const text = generated.filter(file => file.endsWith('.json'));
  expect(text.length).toBe(generated.length - 1);
  const attrs = execFileSync('git', ['check-attr', 'eol', '--', ...text], { cwd: root, encoding: 'utf8' });
  for (const file of text) expect(attrs).toContain(file + ': eol: lf');
});
