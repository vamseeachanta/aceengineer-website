/**
 * The "Ask for a tool" form on /mcp/ (#571), checked on the built page.
 *
 * @jest-environment ./tests/setup/page-environment.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
/* global JSDOM -- supplied by the page environment */

const ROOT = path.join(__dirname, '..', '..');
const html = fs.readFileSync(path.join(ROOT, 'dist', 'mcp', 'index.html'), 'utf8');
const contact = fs.readFileSync(path.join(ROOT, 'dist', 'contact.html'), 'utf8');
const script = fs.readFileSync(path.join(ROOT, 'dist', 'assets', 'js', 'mcp-idea-form.js'), 'utf8');

const VALID = {
  idea: 'Free span length of a pipeline',
  typical_inputs_and_units: 'Outside diameter in m, current in m/s',
  public_reference: '',
  email: 'engineer@example.com',
};
const HOSTILE = '<img src=x onerror="window.pwned=1">';

function load(query = '') {
  const { window } = new JSDOM(html, {
    url: `https://www.aceengineer.com/mcp/${query}`, runScripts: 'outside-only',
  });
  window.eval(script);
  const { document } = window;
  const form = document.getElementById('idea-form');
  const fill = values => {
    for (const [name, value] of Object.entries(values)) {
      form.elements[name].value = value;
      form.elements[name].dispatchEvent(new window.Event('input', { bubbles: true }));
    }
  };
  // Click the real button; the browser fires submit only when every field is valid.
  const submit = () => {
    let sent = null;
    const listener = event => {
      event.preventDefault();
      sent = Object.fromEntries(new window.FormData(form));
    };
    form.addEventListener('submit', listener);
    form.querySelector('button[type="submit"]').click();
    form.removeEventListener('submit', listener);
    return sent;
  };
  return { window, document, form, fill, submit, status: document.getElementById('idea-status') };
}

test('a complete idea is submitted with its fields to the form service the contact page uses', () => {
  const { form, fill, submit } = load();
  const contactForm = new JSDOM(contact).window.document.getElementById('contact-form');
  expect(form.method).toBe('post');
  expect(form.action).toBe(contactForm.action);
  expect(form.elements.access_key.value).toBe(contactForm.elements.access_key.value);
  expect(form.elements.redirect.value).toBe('https://www.aceengineer.com/mcp/?idea=sent');
  fill(VALID);
  const sent = submit();
  expect(sent).toMatchObject(VALID);
  expect(sent).not.toHaveProperty('botcheck');
});

test('the anti-abuse field is present and hidden from people', () => {
  const { form } = load();
  const trap = form.elements.botcheck;
  expect(trap.type).toBe('checkbox');
  expect(trap.checked).toBe(false);
  expect(trap.style.display).toBe('none');
  expect(trap.tabIndex).toBe(-1);
  expect(trap.getAttribute('aria-hidden')).toBe('true');
});

test.each([
  ['no idea', { idea: '' }],
  ['an idea of spaces only', { idea: '  \n ' }],
  ['no inputs', { typical_inputs_and_units: '' }],
  ['inputs of spaces only', { typical_inputs_and_units: '   ' }],
  ['no email address', { email: '' }],
  ['a malformed email address', { email: 'engineer.example.com' }],
])('refuses %s, and accepts it once corrected', (_, change) => {
  const { fill, submit } = load();
  fill({ ...VALID, ...change });
  expect(submit()).toBeNull();
  fill(VALID);
  expect(submit()).toMatchObject(VALID);
});

test('submitted text is never rendered on the page', () => {
  const { window, document, fill, submit } = load();
  const before = document.body.innerHTML;
  fill({ ...VALID, idea: HOSTILE, typical_inputs_and_units: HOSTILE, public_reference: HOSTILE });
  expect(submit().idea).toBe(HOSTILE);
  expect(document.body.innerHTML).toBe(before);
  expect(window.pwned).toBeUndefined();
});

test('the return page shows a fixed notice and ignores text in the address', () => {
  const text = encodeURIComponent(HOSTILE);
  const plain = load('?idea=sent').status;
  const { window, document, status } = load(`?idea=sent&name=${text}&message=${text}`);
  expect(status.textContent).toBe('Your idea was sent. You will get a reply by email within 24 hours.');
  expect(status.outerHTML).toBe(plain.outerHTML);
  expect(document.activeElement).toBe(status);
  expect(window.pwned).toBeUndefined();
  expect(load(`?idea=${text}`).status.textContent).toBe('');
  expect(load().status.textContent).toBe('');
});

test('the page states the reply promise, names no price and keeps the screening notice', () => {
  const { document } = load();
  const heading = document.getElementById('ask');
  let text = '';
  for (let el = heading; el && el.id !== 'privacy'; el = el.nextElementSibling) text += ` ${el.textContent}`;
  text = text.replace(/\s+/g, ' ');
  expect(text).toContain('Every idea gets a reply by email within 24 hours');
  for (const outcome of ['accepted', 'already exists, with a link', 'declined, with the reason']) expect(text).toContain(outcome);
  expect(text).not.toMatch(/[$€£]|\bUSD\b|\bprices?\b|\bmembers?(hip)?\b/i);
  expect(document.body.textContent).toContain('Screening result. Verify with a qualified engineer before use.');
});
