const fs = require('node:fs');
const path = require('node:path');

const LOCAL_PART = /[a-z0-9.!#$%&'*+/=?^_`{|}~-]/i;
const DOMAIN = /@(?:[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z0-9-]+|\[[a-z0-9:.]+\])/gi;

// Every mailbox in the text. Starts from each "@" and reads backwards, so a long
// embedded picture costs one pass; a pattern that starts from the local part
// rescans the picture from each of its characters and took 20 s on one page.
function mailboxes(text) {
  const found = [];
  for (const { 0: domain, index } of text.matchAll(DOMAIN)) {
    let start = index;
    while (start > 0 && LOCAL_PART.test(text[start - 1])) start -= 1;
    if (start === index && text[index - 1] === '"') {
      const quoted = text.slice(0, index).match(/"[^"\r\n]+"$/);
      if (quoted) start = quoted.index;
    }
    if (start < index) found.push(text.slice(start, index) + domain);
  }
  return found;
}

function assertNewsletterDeployReady(html, deployCheck) {
  if (deployCheck !== '1') return;
  const token = html.match(/\[\[[^\]]+\]\]|TODO_[A-Z0-9_]+|CONTACT_EMAIL/);
  if (token) throw new Error(`Unfilled newsletter token: ${token[0]}`);
  const decoded = html.replace(/&#(x[0-9a-f]+|[0-9]+);|&(commat|period);/gi, (entity, numeric, named) => {
    if (named) return named.toLowerCase() === 'commat' ? '@' : '.';
    const code = numeric[0].toLowerCase() === 'x' ? parseInt(numeric.slice(1), 16) : Number(numeric);
    return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
  const allowed = ['support', 'aceengineer.com'].join('@');
  if (mailboxes(decoded).some(contact => contact !== allowed)) throw new Error('Unapproved newsletter contact address');
}

function assertNewsletterSourcesReady(contentRoot, deployCheck) {
  if (deployCheck !== '1') return;
  for (const page of ['newsletter/issue-001-energy-street/index.html', 'newsletter/issue-001-tank-sloshing/index.html', 'newsletter/issue-002-main-street/index.html', 'newsletter/issue-002-energy-street/index.html', 'newsletter/issue-002-public-data/index.html', 'newsletter/issue-002-jackup-method/index.html', 'newsletter/rod-pump-dynamometer-cards/index.html', 'newsletter/topics/one-place-to-work/index.html', 'partials/one-place-flowchart.html', 'newsletter/topics/why-the-model-you-use-matters/index.html', 'newsletter/index.html', 'newsletter/feed.xml']) {
    assertNewsletterDeployReady(fs.readFileSync(path.join(contentRoot, page), 'utf8'), deployCheck);
  }
}

if (require.main === module) {
  assertNewsletterSourcesReady(path.resolve(__dirname, '../content'), process.env.NEWSLETTER_DEPLOY_CHECK);
  console.log('Newsletter deploy check passed');
}

module.exports = { mailboxes, assertNewsletterDeployReady, assertNewsletterSourcesReady };
