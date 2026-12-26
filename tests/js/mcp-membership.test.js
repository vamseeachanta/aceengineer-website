/**
 * The Deckhand membership page (#578), checked on the built page.
 *
 * @jest-environment ./tests/setup/page-environment.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
/* global JSDOM -- supplied by the page environment */

const DIST = path.join(__dirname, '..', '..', 'dist');
const load = file => new JSDOM(fs.readFileSync(path.join(DIST, file), 'utf8')).window.document;
const page = load('mcp/membership/index.html');
const main = page.querySelector('main');
const text = main.textContent.replace(/\s+/g, ' ');

test.each([
  'Questions about setup, inputs, units and error messages are answered within 1 business day.',
  'A bug in Deckhand that is ours is fixed within 5 business days.',
  'Every idea a member sends gets a reply within 24 hours.',
  'An accepted idea is shipped within 7 days.',
])('the page states the member commitment: %s', promise => {
  expect(text).toContain(promise);
});

test('the page states free calls every month and more calls for members', () => {
  expect(text).toContain('calls every month at no cost');
  expect(text).toContain('Members get more calls each month');
});

test('the page lists what membership does not include', () => {
  const items = [...page.querySelectorAll('#not-included + ul > li')].map(li => li.textContent);
  expect(items).toEqual([
    'engineering consulting;',
    'checking your calculations or models;',
    'project work, including running your analyses.',
  ]);
});

test('the page shows no price and no number other than the four response times', () => {
  expect(text).not.toMatch(/[$€£]|\bUSD\b|\bprices?\b|\bfees?\b/i);
  expect(text.match(/\d+/g)).toEqual(['1', '5', '24', '7']);
});

test('the page keeps the screening notice, links to contact and takes no payment', () => {
  expect(text).toContain('Screening result. Verify with a qualified engineer before use.');
  const contact = [...main.querySelectorAll('a')].find(a => a.textContent === 'Contact us about membership');
  expect(new URL(contact.getAttribute('href'), 'https://www.aceengineer.com/mcp/membership/').pathname).toBe('/contact.html');
  expect(main.querySelector('form')).toBeNull();
});

test('the Deckhand page links to the membership page', () => {
  expect(load('mcp/index.html').querySelector('main a[href="membership/"]')).not.toBeNull();
});
