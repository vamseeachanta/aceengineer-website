const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = typeof jest === 'undefined' ? require('node:test') : global.test;
const { assertNewsletterDeployReady } = require('../../scripts/check-newsletter-deploy');

const issue = path.resolve(__dirname, '../../content/newsletter/issue-001-energy-street/index.html');
const topic = path.resolve(__dirname, '../../content/newsletter/topics/one-place-to-work/index.html');
const deployScript = path.resolve(__dirname, '../../scripts/check-newsletter-deploy.js');
const pages = ['newsletter/issue-001-energy-street/index.html', 'newsletter/issue-001-tank-sloshing/index.html', 'newsletter/issue-002-main-street/index.html', 'newsletter/issue-002-energy-street/index.html', 'newsletter/issue-002-public-data/index.html', 'newsletter/issue-002-jackup-method/index.html', 'newsletter/rod-pump-dynamometer-cards/index.html', 'newsletter/topics/one-place-to-work/index.html', 'partials/one-place-flowchart.html', 'newsletter/topics/why-the-model-you-use-matters/index.html', 'newsletter/index.html', 'newsletter/feed.xml'];
const tokens = ['[[SEND DATE]]', 'TODO_ARTICLE_URL_A1', 'TODO_DUAL_TANK_URL', '[[ANOTHER DATE]]', 'TODO_NEW_LINK_2', 'CONTACT_EMAIL'];

test('the release build enables newsletter source checks', () => {
  const config = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../vercel.json'), 'utf8'));
  assert.equal(config.buildCommand, 'NEWSLETTER_DEPLOY_CHECK=1 npm run build');
});

for (const token of tokens) {
  for (const html of [`<a href="${token}">Read</a>`, `<p id="send-date">${token}</p>`]) {
    test(`deploy check rejects ${token} in ${html.startsWith('<a') ? 'href' : 'masthead'}`, () => {
      assert.throws(() => assertNewsletterDeployReady(html, '1'), /Unfilled newsletter token/);
      assert.doesNotThrow(() => assertNewsletterDeployReady(html, undefined));
      assert.doesNotThrow(() => assertNewsletterDeployReady(html, '0'));
    });
  }
}

test('deploy check allows only the exact public support mailbox', () => {
  const contact = ['support', 'aceengineer.com'].join('@');
  for (const encoded of [contact, contact.replace('@', '&#64;'), contact.replace('@', '&#x40;'), contact.replace('@', '&commat;'), contact.replaceAll('.', '&#46;'), contact.replaceAll('.', '&period;')]) {
    assert.doesNotThrow(() => assertNewsletterDeployReady(`<p>${encoded}</p>`, '1'));
  }
  for (const address of [
    ['other', 'example.org'].join('@'),
    `other-${contact}`, `${contact}.example.org`, contact.toUpperCase(),
    contact.replace('support', 'support+tag'),
    ['"support"', 'aceengineer.com'].join('@'),
    ['other', 'example.123'].join('@'),
    ['other', '[127.0.0.1]'].join('@'),
  ]) {
    for (const encoded of [address, address.replace('@', '&#64;'), address.replace('@', '&#x40;'), address.replace('@', '&commat;')]) {
      assert.throws(() => assertNewsletterDeployReady(`<a href="mailto:${encoded}">Contact</a>`, '1'), /Unapproved newsletter contact address/);
      assert.doesNotThrow(() => assertNewsletterDeployReady(encoded, '0'));
    }
  }
});

for (const page of pages) {
  test(`deploy command rejects another mailbox in ${page}`, () => {
    const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'newsletter-contact-'));
    const script = path.join(fixture, 'scripts/check-newsletter-deploy.js');
    fs.mkdirSync(path.dirname(script), { recursive: true });
    fs.copyFileSync(deployScript, script);
    for (const file of pages) {
      const target = path.join(fixture, 'content', file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, file === page ? ['other', 'example.org'].join('@') : '<p>Ready</p>');
    }
    const result = spawnSync(process.execPath, [script], {
      cwd: fixture,
      env: { ...process.env, NEWSLETTER_DEPLOY_CHECK: '1' },
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unapproved newsletter contact address/);
  });
}

for (const page of pages) {
  test(`deploy command rejects CONTACT_EMAIL in ${page}`, () => {
    const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'newsletter-deploy-'));
    const script = path.join(fixture, 'scripts/check-newsletter-deploy.js');
    fs.mkdirSync(path.dirname(script), { recursive: true });
    fs.copyFileSync(deployScript, script);
    for (const file of pages) {
      const target = path.join(fixture, 'content', file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, file === page ? '<p>CONTACT_EMAIL</p>' : '<p>Ready</p>');
    }
    const result = spawnSync(process.execPath, [script], {
      cwd: fixture,
      env: { ...process.env, NEWSLETTER_DEPLOY_CHECK: '1' },
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unfilled newsletter token: CONTACT_EMAIL/);
  });
}

test('the filled pages pass the deploy command', () => {
  const result = spawnSync(process.execPath, [deployScript], {
    env: { ...process.env, NEWSLETTER_DEPLOY_CHECK: '1' },
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Newsletter deploy check passed/);
});

test('the issue and topic retain all five filled contact locations', () => {
  const contact = ['support', 'aceengineer.com'].join('@');
  for (const [file, address, count] of [[issue, contact, 4], [topic, contact.replace('@', '&#64;'), 1]]) {
    const html = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(html, /CONTACT_EMAIL/);
    assert.equal(html.split(address).length - 1, count);
    assert.doesNotThrow(() => assertNewsletterDeployReady(html, '1'));
  }
});

test('the filled issue passes the deploy check with and without the flag', () => {
  const html = fs.readFileSync(issue, 'utf8');
  assert.doesNotThrow(() => assertNewsletterDeployReady(html, '1'));
  assert.doesNotThrow(() => assertNewsletterDeployReady(html, process.env.NEWSLETTER_DEPLOY_CHECK));
  assert.match(html, /<title>The Deckhand Chronicles: Energy Street, Issue 1<\/title>/);
  assert.match(html, /id="send-date"[^>]*>October 27, 2026 · Launch issue/);
  const schemas = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(schemas.find(schema => schema['@type'] === 'Article').datePublished, '2026-10-27');
});

test('the rod-pump article cites Gibbs [1] for the rod model in both method comparisons', () => {
  const file = path.resolve(__dirname, '../../content/newsletter/rod-pump-dynamometer-cards/index.html');
  const html = fs.readFileSync(file, 'utf8');
  for (const id of ['key-conclusions', 'appendix-b']) {
    const section = html.split(`<h2 id="${id}">`)[1].split('<h2')[0];
    assert.match(section, /frequency-domain solution of the rod model of Gibbs \[1\]/, id);
  }
});

test('the issue retains the approved article bytes and ten links', () => {
  const html = fs.readFileSync(issue, 'utf8');
  const article = html.match(/<article id="newsletter-edition">([\s\S]*?)<\/article>/)[1];
  assert.equal(crypto.createHash('sha256').update(article).digest('hex'),
    'c64d4f098a672b1c243e5d496de9b56fd2dd76628a7c63a42ca03ed6bd98c11b');
  assert.equal((article.match(/<a\b/g) || []).length, 10);
});

test('the qualified issue and topic retain the approved source bytes', () => {
  for (const [file, expected] of [
    [issue, 'e1a11548fe8846ce5c9fa5ff227d77ac8c5d93c0bdcd60cb56284fa5d4a1cfc8'],
    [topic, 'e78dfc951c225a2b950b776df90b3e6a6a29655b8c0d5babcae05f819e2b812b'],
  ]) {
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'), expected);
  }
});

test('the issue and topic share the approved summary paragraphs word for word', () => {
  const issueHtml = fs.readFileSync(issue, 'utf8');
  const topicHtml = fs.readFileSync(topic, 'utf8');
  const paragraphs = html => [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)]
    .map(match => match[1].replace('<strong>Summary:</strong> ', ''));
  const summary = topicHtml.match(/<article id="one-place-to-work">([\s\S]*?)<hr>/)[1];
  const section = issueHtml.match(/<section id="short-read">([\s\S]*?)<\/section>/)[1];
  assert.deepEqual(paragraphs(section).slice(0, 4), paragraphs(summary));
  for (const html of [issueHtml, topicHtml]) {
    for (const sentence of [
      'The AI assistants we use keep a record of each session.',
      'In our experience, it takes a few (&gt; 10-20) reasonably sized sessions to realize these benefits; we have not measured this.',
    ]) assert.equal(html.split(sentence).length - 1, 1);
  }
});
