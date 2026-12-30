'use strict';

// Run with --sync to refresh tracked files, or a new output directory to pack.
// No build step, downloads, credentials or vendor CLIs.
const fs = require('node:fs');
const path = require('node:path');
const { version, description } = require('../package.json');
const registry = require('../server.json');
const root = path.resolve(__dirname, '..');
const folder = 'plugins/aceengineer';
const plugin = path.join(root, folder);
const name = 'aceengineer';
const displayName = registry.title; // Deckhand, as named on main (#503, #508).
const author = { name: 'AceEngineer', url: 'https://www.aceengineer.com/' };
const homepage = registry.websiteUrl;
const repository = registry.repository.url;
const { url } = registry.remotes[0];
const identity = { name, version, description };
const metadata = { ...identity, author, homepage, repository };
const documentationUrl = homepage + '#add';
const supportUrl = homepage + '#support';
const privacyPolicyUrl = homepage + '#privacy';
const termsOfServiceUrl = homepage + 'terms/'; // Published by content/mcp/terms/index.html.
// Client-specific descriptions published on main; the shared description is package.json.
const scope = 'read-only offshore, pipeline, mooring, fatigue, cost and production screening';
const see = 'See ' + homepage + ' for the tool list.';
const claudeDescription = `${displayName} connects Claude Code to ${url} for ${scope}. `
  + `Each result states its method, references and validity range. ${see}`;
const marketplaceDescription = `${displayName} provides read-only MCP tools for ${scope.slice('read-only '.length)}. `
  + `Each result states its method, references and validity range. ${see}`;
const geminiDescription = `${displayName} provides ${scope}. ${see}`;
const icon = '.claude-plugin/icon.png';
const asset = 'assets/icon.png';
const longDescription = description + ' Engineers can check sling loads, pipe expansion and weather windows. '
  + 'Each result includes the method, references, assumptions and limits. Use public inputs. '
  + 'Verify screening results with a qualified engineer before use.';
const prompts = [
  'Find the tension in each of two identical legs carrying a centered 100 kN load at 30 degrees from vertical.',
  'Find the free growth of a 1000 m pipe heated by 50 °C with an expansion coefficient of 0.000012 per °C.',
  'Find drag per metre on a 0.5 m diameter cylinder in a 2 m/s current. Use a drag coefficient of 1.05.',
];
const listing = {
  displayName, shortDescription: 'Offshore and pipeline checks', longDescription,
  developerName: author.name, category: 'Productivity', capabilities: ['Read'],
  websiteURL: homepage, supportURL: supportUrl, privacyPolicyURL: privacyPolicyUrl,
  termsOfServiceURL: termsOfServiceUrl, defaultPrompt: prompts,
  composerIcon: './' + asset, logo: './' + asset,
};
const schema = 'https://agent-plugins.org/schemas/1.0.0/';
const servers = config => ({ mcpServers: { [name]: config } });
const remote = { url, extensions: { 'com.openai': { auth: { type: 'none' } } } };
const json = value => JSON.stringify(value, null, 2) + '\n';

// The reviewer tables and release paragraph are the source for the OpenAI
// import. Stop on a missing or malformed row instead of shipping a partial set.
function reviewMaterials() {
  const guide = fs.readFileSync(path.join(root, 'docs/mcp/SUBMISSION.md'), 'utf8').replaceAll('\r\n', '\n');
  const test_cases = { positive: [], negative: [] };
  const ids = ['P1', 'P2', 'P3', 'P4', 'P5', 'N1', 'N2', 'N3'];
  const rows = guide.split('\n').filter(row => /^\| [PN]\d+ /.test(row));
  if (rows.length !== ids.length) throw new Error('Expected eight reviewer cases in SUBMISSION.md');
  rows.forEach((row, index) => {
    const fields = row.split('|').slice(1, -1).map(s => s.trim().replaceAll('`', ''));
    const [scenario, prompt, action, answer] = fields;
    if (fields.length !== 4 || fields.some(s => !s) || !scenario.startsWith(ids[index] + ' ')) {
      throw new Error('Check reviewer case ' + ids[index] + ' in SUBMISSION.md');
    }
    if (scenario.startsWith('P')) {
      test_cases.positive.push({
        description: scenario, prompt, tools_triggered: action, expected_behavior: answer,
      });
    } else {
      test_cases.negative.push({ description: scenario + '. ' + action, prompt });
    }
  });
  const notes = guide.split('## Release notes for ' + version + '\n')[1]?.trim().split('\n\n')[0];
  if (!notes) throw new Error('Missing release notes for ' + version + ' in SUBMISSION.md');
  return { review: { test_cases }, publication: { release_notes: notes.replace(/\s+/g, ' ') } };
}

const files = {
  'server.json': { ...registry, version, description },
  '.claude-plugin/marketplace.json': {
    // Claude warns if the plugin entry repeats the version in .claude-plugin/plugin.json.
    $schema: 'https://anthropic.com/claude-code/marketplace.schema.json',
    name, version, owner: author, description: 'AceEngineer plugins for Claude Code.',
    plugins: [{ name, displayName,
      source: { source: 'git-subdir', url: repository + '.git', path: folder, ref: 'main' },
      description: marketplaceDescription, category: 'engineering' }],
  },
  'docs/mcp/connector.json': {
    name: displayName, slug: name, oneLiner: description, description: longDescription,
    categories: ['Productivity'], documentationUrl, privacyPolicyUrl,
    supportContact: 'support@aceengineer.com', icon: folder + '/' + icon, url,
  },
  [folder + '/.claude-plugin/plugin.json']: {
    name, displayName, version, description: claudeDescription, author, homepage, repository,
    keywords: ['engineering', 'offshore', 'fatigue', 'cathodic-protection', 'decline-curve', 'bsee', 'mcp'],
    documentationUrl, supportUrl, termsOfServiceUrl, privacyPolicyUrl, icon: './' + icon,
  },
  [folder + '/.mcp.json']: servers({ type: 'http', url }),
  [folder + '/plugin.json']: {
    $schema: schema + 'plugin.schema.json', ...metadata, extensions: { 'com.openai': { interface: listing, ...reviewMaterials() } },
  },
  [folder + '/mcp.json']: { $schema: schema + 'mcp.schema.json', ...servers({ type: 'streamable-http', ...remote }) },
  [folder + '/.codex-plugin/plugin.json']: { ...metadata, mcpServers: './.mcp.json', interface: listing },
  [folder + '/gemini-extension.json']: { name, version, description: geminiDescription, ...servers({ httpUrl: url }) },
  [folder + '/.antigravity-plugin/plugin.json']: {
    $schema: 'https://antigravity.google/schemas/v1/plugin.json', ...metadata,
    displayName, logo: asset, suggestedPrompts: prompts,
  },
  [folder + '/mcp_config.json']: servers({ serverUrl: url }),
};

function write(dir, file, content) {
  const target = path.join(dir, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

function manifests(sync) {
  const generated = Object.entries(files).map(([file, data]) => [file, Buffer.from(json(data))]);
  generated.push([folder + '/' + asset, fs.readFileSync(path.join(plugin, icon))]);
  for (const [file, content] of generated) {
    if (sync) write(root, file, content);
    else if (!fs.readFileSync(path.join(root, file)).equals(content)) {
      throw new Error(file + ' is stale. Run node scripts/mcp-pack.js --sync');
    }
  }
}

function pack(out) {
  manifests(false);
  fs.mkdirSync(out); // Never overwrite an existing folder or ship files left by a prior run.
  const bundles = {
    anthropic: ['.claude-plugin/plugin.json', icon, '.mcp.json'],
    openai: ['plugin.json', 'mcp.json', '.codex-plugin/plugin.json', asset],
    google: ['gemini-extension.json', '.antigravity-plugin/plugin.json', 'mcp_config.json', asset],
  };
  for (const [vendor, paths] of Object.entries(bundles)) {
    const dir = path.join(out, vendor);
    for (const file of ['LICENSE', 'README.md', ...paths]) {
      write(dir, file, fs.readFileSync(path.join(plugin, file)));
    }
  }
  // Older Codex reads .mcp.json. Claude uses the same filename with a different transport key.
  write(out, 'openai/.mcp.json', json(servers(remote)));
}

module.exports = { generated: [...Object.keys(files), folder + '/' + asset] };

if (require.main === module) {
  const [arg, extra] = process.argv.slice(2);
  if (!arg || extra || (arg.startsWith('-') && arg !== '--sync')) {
    throw new Error('Usage: node scripts/mcp-pack.js --sync | NEW_DIRECTORY');
  }
  if (arg === '--sync') manifests(true);
  else pack(arg);
}
