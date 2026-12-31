/**
 * @jest-environment jsdom
 */
// The page tool in a browser document: the worked case shows on load, a new wall changes the answer,
// the reader's point moves on Figure 1, and an input outside the tool limits gives no number.
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const html = fs.readFileSync(path.join(root, 'content/blog/riser-wall-thickness-pressure-and-tension.html'), 'utf8');

beforeAll(() => {
  document.body.innerHTML = html.split('<body class="theme-page">')[1].split('</body>')[0];
  window.RiserWallEngine = require('../../assets/js/riser-wall-engine.js');
  require('../../assets/js/riser-wall-tool.js');
});

const $ = id => document.getElementById(id);
function set(id, value) {
  $(id).value = value;
  $(id).dispatchEvent(new window.Event('input', { bubbles: true }));
}

test('the worked case shows on load', () => {
  expect($('rw-answer').textContent).toBe('The 19.05 mm wall passes all three checks; the highest is burst at the top, '
    + '0.922, and the lightest wall that passes is 17.73 mm.');
  expect($('rw-grade').value).toBe('X65');
  // The script writes the same detail line as the generated default.
  const printed = html.split('<p id="rw-lightest" class="tnote">')[1].split('</p>')[0];
  expect($('rw-lightest').textContent).toBe(printed);
  expect($('rw-own').hidden).toBe(true);
  expect($('rw-you').getAttribute('transform')).toBe('translate(344.4 182.7)');
});

test('a thinner wall fails burst and moves the point down', () => {
  set('rw-wall', '12.7');
  expect($('rw-answer').textContent).toMatch(/^The 12\.70 mm wall fails; the highest check is burst at the top, 1\.\d{3}/);
  expect($('rw-rows').textContent).toContain('fails');
  const y = Number($('rw-you').getAttribute('transform').split(' ')[1].replace(')', ''));
  expect(y).toBeGreaterThan(182.7);
  set('rw-wall', '19.05');
});

test('own strengths can be entered', () => {
  $('rw-grade').value = 'own';
  $('rw-grade').dispatchEvent(new window.Event('change', { bubbles: true }));
  expect($('rw-own').hidden).toBe(false);
  set('rw-smys', '551.58');
  set('rw-smts', '655');
  expect($('rw-answer').textContent).toMatch(/passes all three checks/);
});

test('outside the tool limits no number is given and the point is hidden', () => {
  set('rw-depth', '5000');
  expect($('rw-answer').textContent).toMatch(/^No result: Water depth must be 0 to 4,000 m\./);
  expect($('rw-rows').textContent).toBe('');
  expect($('rw-you').style.display).toBe('none');
  $('rw-reset').click();
  expect($('rw-answer').textContent).toMatch(/^The 19\.05 mm wall passes/);
});
