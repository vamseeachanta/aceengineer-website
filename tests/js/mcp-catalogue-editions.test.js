'use strict';

// Follow-up to #585 (after-merge read). The generated catalogue keeps each tool's edition basis, marks clauses of a
// tool whose edition was not established as assumed, gives inertia in te·m², and names the paper that holds the
// spudcan equations.

const fs = require('fs');
const { loadTools } = require('../../mcp-server/catalog');
const { EDITION_NOT_ESTABLISHED, STANDARD_DESIGNATION, editionBasisFor } = require('../../mcp-server/tools/common');
const { publicReference, ASSUMED, CATALOGUE_FILE } = require('../../scripts/mcp/build-catalogue');
const { server } = require('./mcp-tools/_helpers');

const committed = JSON.parse(fs.readFileSync(CATALOGUE_FILE, 'utf8'));
const tools = loadTools();
const entry = name => committed.tools.find(e => e.name === name);
const tool = name => tools.find(t => t.name === name);

describe('point 1: inertia unit', () => {
  test('box_hydro_coefficients gives added mass in te and inertias in te·m²', () => {
    expect(entry('box_hydro_coefficients').purpose).toMatch(/added mass \(te\) and inertias \(te·m²\)/);
    expect(entry('box_hydro_coefficients').purpose).not.toMatch(/inertia \(te\)/);
  });

  test('the example inertia is (6 - 5.2) (4² + 0.5²) / 12 = 1.083333 te·m²', () => {
    const t = tool('box_hydro_coefficients');
    expect(t.compute({ ...t.example }).result.added_inertia_x_te_m2).toBeCloseTo(13 / 12, 12);
  });
});

describe('point 2: spudcan paper', () => {
  const PAPER = 'Hu P., Cassidy M.J., Wang D., Stanier S.A. (2015), Spudcan penetration analyses for three case histories in sand overlying clay';
  test.each(['spudcan_punch_through', 'spudcan_clay_crust_punch_through'])('%s names the conference paper', name => {
    const refs = entry(name).method_references;
    expect(refs.some(r => r.startsWith(PAPER))).toBe(true);
    expect(refs.join('\n')).not.toMatch(/Assessing the punch-through hazard|Hu P\., Wang D\., Stanier S\.A\., Cassidy M\.J\./);
  });
});

describe('point 3: edition basis in the public entries', () => {
  test('every entry carries the edition basis its tool returns for the example, or null', () => {
    for (const t of tools) {
      const expected = t.editionBasis ? editionBasisFor(t, t.example) : null;
      expect([t.name, entry(t.name).edition_basis]).toEqual([t.name, expected]);
    }
  });

  test.each([
    ['weather_window', /DNVGL-ST-N001 \(June 2016\).*Sec\. 2\.6\.7\.1/],
    ['bollard_pull_required', /DNV-RP-H103 \(2011\), 3\.2\.4\.1/],
    ['bollard_pull_required', /DNV-OS-C301 \(April 2011\)/],
    ['pile_axial_capacity_clay', /API RP 2GEO Section 8\.1\.2/],
    ['pipe_wall_thickness', /ASME B31\.3 304\.1\.2 equation \(3a\)/],
    ['riser_top_tension', /API RP 16Q, .*Section 3\.3/],
  ])('%s marks %s as assumed', (name, pattern) => {
    expect(entry(name).edition_basis).toBe(EDITION_NOT_ESTABLISHED);
    const ref = entry(name).method_references.find(r => pattern.test(r));
    expect(ref).toBeDefined();
    expect(ref.startsWith(ASSUMED)).toBe(true);
  });

  test('pile_axial_load_displacement qualifies the clay and tip clause without an edition year', () => {
    const pile = entry('pile_axial_load_displacement');
    expect(pile.edition_basis).toBe(EDITION_NOT_ESTABLISHED);
    expect(pile.method_references[0]).toMatch(/API RP 2GEO Sec\. 8\.4.*assumed, not checked.*clay t-z and tip Q-z only/);
    expect(pile.method_references[1]).toMatch(/digitalmodel.*legacy linear sand/);
  });

  test('no standard clause of a tool without an established edition is published unqualified', () => {
    for (const e of committed.tools.filter(x => x.edition_basis === EDITION_NOT_ESTABLISHED)) {
      for (const ref of e.method_references) {
        if (STANDARD_DESIGNATION.test(ref)) expect([e.name, ref, publicReference(ref, EDITION_NOT_ESTABLISHED)]).toEqual([e.name, ref, ref]);
      }
    }
  });

  test('pipe_pressure_containment_dnv cites the checked DNV-OS-F101 October 2013 edition', () => {
    const e = entry('pipe_pressure_containment_dnv');
    expect(e.edition_basis).toMatch(/^Follows DNV-OS-F101 2013-10\./);
    expect(e.title).toBe('Pipe pressure containment (DNV-OS-F101)');
    expect(e.purpose).toMatch(/^DNV-OS-F101 Section 5/);
    expect(e.method_references).toEqual([expect.stringMatching(/^DNV-OS-F101 \(October 2013\) Section 5.*DNV-ST-F101 was not checked/)]);
  });

  test('bollard_pull_required cites DNV-OS-C301 April 2011, as its engine does', () => {
    const t = tool('bollard_pull_required');
    const out = t.compute({ ...t.example });
    expect(out.references.join('\n')).not.toMatch(/C301 \(2012\)/);
    expect(out.citations.find(c => c.code_id === 'dnv-os-c301').revision).toBe('2011-04');
  });

  test('towline_load follows Noble Denton 0030/ND Rev 6.1 and marks the DNV-ST-N001 locators assumed', () => {
    const e = entry('towline_load');
    expect(e.edition_basis).toMatch(/^Follows Noble Denton 0030\/ND Rev 6\.1, 2016-06\. A later edition \(DNV-ST-N001 2023-12\)/);
    expect(e.method_references[0]).toMatch(/^Noble Denton 0030\/ND Rev 6\.1 \(June 2016\), 13\.2\.1, Table 13-1 and 13\.2\.4/);
    expect(e.method_references[1]).toMatch(/^DNV-ST-N001 \(December 2023\), 11\.13\.3, Table 11-18.*assumed/);
    expect(e.purpose).not.toMatch(/§11\.13\.3 Table 11-18/);
  });
});

describe('publicReference: accepted inputs are a reference text and an edition-basis text', () => {
  const H103 = 'DNV-RP-H103 (2011), 3.2.4.1 (drag)';
  test('a clause of a standard is marked only where the edition was not established', () => {
    expect(publicReference(H103, EDITION_NOT_ESTABLISHED)).toBe(`${ASSUMED}${H103}`);
    expect(publicReference(H103, 'Follows DNV-RP-H103 2011-04. A later edition (x) exists and was not checked.')).toBe(H103);
    expect(publicReference(H103, null)).toBe(H103);
  });
  test('papers, a standard without a locator and an already assumed clause stay as they are', () => {
    for (const text of ['Hetényi M. (1946), Beams on Elastic Foundation, equation 19a', 'DNV-RP-C212, Offshore soil mechanics',
      'International Institute of Welding, Doc. IX-535-67 (document number assumed)', 'EN 1011-2 Annex C (assumed)', '']) {
      expect(publicReference(text, EDITION_NOT_ESTABLISHED)).toBe(text);
    }
  });
  test('anything other than a text is returned unchanged, never marked', () => {
    for (const value of [null, undefined, NaN, 3, true, {}, []]) expect(publicReference(value, EDITION_NOT_ESTABLISHED)).toBe(value);
  });
});

// The changed tools refuse every malformed value for every input, through the server's own validator (validate.js).
// JSON-RPC cannot carry NumPy types; a NumPy integer, a timedelta, a datetime or a complex arrives as a number,
// a text or an object, and each non-number form is below.
const BAD = [
  ['true', true], ['false', false], ['null', null], ['NaN', NaN], ['Infinity', Infinity], ['text NaN', 'NaN'],
  ['malformed text', '1.5x'], ['timedelta text', 'P1D'], ['datetime text', '2026-12-25T12:30:00'],
  ['complex', { real: 1, imag: 2 }], ['masked entry', { mask: true, data: 1 }], ['list', [1]],
];
const CHANGED = ['box_hydro_coefficients', 'bollard_pull_required', 'pipe_pressure_containment_dnv', 'towline_load',
  'spudcan_punch_through', 'spudcan_clay_crust_punch_through'];
const cases = CHANGED.flatMap(name => Object.keys(tool(name).inputSchema.properties)
  .flatMap(field => BAD.map(([label, value]) => [name, field, label, value])));

test.each(cases)('%s refuses %s = %s', (name, field, label, value) => {
  const reply = server().call(name, { ...JSON.parse(JSON.stringify(tool(name).example)), [field]: value });
  expect([field, label, reply.isError]).toEqual([field, label, true]);
});

test('a fully missing required input is refused', () => {
  for (const name of CHANGED) {
    const t = tool(name);
    for (const field of t.inputSchema.required || []) {
      const args = JSON.parse(JSON.stringify(t.example));
      delete args[field];
      expect([name, field, server().call(name, args).isError]).toEqual([name, field, true]);
    }
  }
});
