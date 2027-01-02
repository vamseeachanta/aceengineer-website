const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Run directly with Node, or through the offshore-wind-articles Jest project.
const test = typeof jest === 'undefined' ? require('node:test') : global.test;
const root = path.resolve(__dirname, '../..');
const blog = path.join(root, 'content/blog');
const cp = 'corrosion-and-cathodic-protection-of-wind-foundations.html';
const lcoe = 'what-floating-wind-costs-levelised-cost-walk-through.html';
const fixed = 'what-fixed-offshore-wind-costs-levelised-cost-walk-through.html';
const trends = 'megaproject-cost-trends.html';
const roadmap = 'megaproject-cost-trends/series-road-map.html';
const read = file => fs.readFileSync(path.join(blog, file), 'utf8');
const article = html => html.slice(html.indexOf('<article'), html.indexOf('</article>'));
const text = html => html.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

for (const file of [cp, lcoe, fixed, trends, roadmap]) {
  test(`${file} carries no internal review material`, () => {
    const html = read(file);
    for (const marker of [/draft for owner review/i, /\[link\]/, /For LinkedIn/, /class="signoff"/,
      /li-box/, /One part a week/, /\b(?:WIND|MPLNG|FX|ART)\d+\b/, /\br\d+, \d+ \w+ 20\d\d\b/]) {
      assert.doesNotMatch(html, marker);
    }
    assert.doesNotMatch(text(article(html)), /[–—]/);
  });

  test(`${file} links to existing local pages and sections`, () => {
    for (const [, href] of article(read(file)).matchAll(/href="([^"]+)"/g)) {
      if (/^[a-z]+:/i.test(href)) continue;
      const [page, id] = href.split('#');
      const target = page ? path.join(path.dirname(file), page) : file;
      assert.ok(fs.existsSync(path.join(blog, target)), `${file} links to missing ${href}`);
      if (id) assert.ok(read(target).includes(`id="${id}"`), `${file} links to missing ${href}`);
    }
  });
}

test('the wind articles, trends and cost road map link to each other', () => {
  const series = [lcoe, fixed, trends, roadmap];
  for (const file of series) {
    const body = article(read(file));
    for (const target of series.filter(other => other !== file)) {
      const href = path.posix.relative(path.posix.dirname(file), target);
      assert.ok(body.includes(`href="${href}`), `${file} should link to ${target}`);
    }
  }
});

test('fixed wind costs reconcile to the component budget and the two NREL farms', () => {
  const body = text(article(read(fixed)));
  const capital = 1770 + 1267 + 788 + 284 + 123 + 167 + 1012;
  const annual = capital * 0.0676 + 135;
  const fixedCost = annual / 4.295;
  const floatingAnnual = 7349 * 0.0676 + 108;
  const floatingCost = floatingAnnual / 3.346;
  const saving = 788 * 0.10 * 0.0676;
  assert.equal(capital, 5411);
  for (const claim of [
    `USD ${fixedCost.toFixed(2)} per megawatt hour`,
    `Losing ${(100 * saving / annual).toFixed(2)}% of annual output`,
    `USD ${((annual - saving) / (4.295 * 0.98)).toFixed(2)}`,
    `costs first adds USD ${((floatingAnnual - annual) / 4.295).toFixed(2)}`,
    `output next adds USD ${(floatingCost - floatingAnnual / 4.295).toFixed(2)}`,
    `Floating farm 7,349 108 3.346 ${floatingCost.toFixed(2)}`,
  ]) assert.ok(body.includes(claim), claim);
});

test('cathodic protection article keeps its anode counts consistent', () => {
  const body = text(article(read(cp)));
  // B401 [4.9.4]: final check on an anode shortened by 10%, 2.60 A each.
  assert.match(body, /2\.60 A/);
  assert.equal(Math.ceil(15671.3 / 250), 63);
  assert.equal(Math.ceil(159.0 / 2.60), 62);
  assert.equal(Math.ceil(229.3 / 3.706), 62);
  // The flooded inside is its own compartment and passes its initial check.
  assert.ok(46 * 3.706 >= 169.2);
  assert.ok(45 * 3.706 < 169.2);
  for (const claim of ['63 anodes of 250 kg', 'needs 27 anodes', 'needs 46 anodes',
    '109 anodes and 25.4 t', '54 inside and 117 in all', 'cut the count from 63 to 55']) {
    assert.ok(body.includes(claim), claim);
  }
  for (const row of [
    'Bare 128.8 15.67 63 62 62 63 Mass',
    'Coated, category II 64.7 7.87 32 11 45 45 Final',
    'Coated, category III 45.4 5.52 23 9 27 27 Final',
    'Freely flooded, B401 [3.3.7] (30 to 100 m values) 79.6 9.69 39 46 43 46 Initial',
  ]) {
    assert.ok(body.includes(row), row);
  }
  assert.ok(63 + 46 === 109 && 45 + 46 === 91 && 27 + 46 === 73);
});

test('levelised cost article code examples import what they use', () => {
  const html = article(read(lcoe));
  const code = [...html.matchAll(/<pre><code>([\s\S]*?)<\/code><\/pre>/g)].map(match => match[1]).join('\n');
  const imported = new Set([...code.matchAll(/^from [\w.]+ import \(?([\w, \n]+)\)?/gm)]
    .flatMap(match => match[1].split(/[,\s]+/).filter(Boolean)));
  for (const name of ['ProjectEconomics', 'FinancialParameters', 'CapexBreakdown', 'compute_lcoe',
    'base_case', 'run_sweep', 'DriverScenario', 'LeverChange']) {
    if (new RegExp(`\\b${name}\\(`).test(code)) assert.ok(imported.has(name), `${name} not imported`);
  }
  assert.doesNotMatch(code, /variant_lcoe\(v,/);
  assert.match(code, /'hull -25%', 173\.83/);
  assert.match(code, /# 74\.92/);
});

test('the wind series map lists Parts 8 and 9 as on the site and both asides follow it', () => {
  const mapFile = 'offshore-wind-farms-what-goes-in-cost-and-limits/sources-limits-and-series-map.html';
  const map = read(mapFile);
  for (const [part, file] of [['8', cp], ['9', lcoe]]) {
    const row = map.match(new RegExp(`<tr><td class="t">(?:(?!</tr>).)*Part ${part}\\. (?:(?!</tr>).)*</tr>`))[0];
    assert.ok(row.includes(`href="../${file}"`), `Table D1 should link Part ${part}`);
    assert.ok(row.includes('On the site'), `Table D1 should mark Part ${part} on the site`);
    assert.ok(map.includes(`<li>Part ${part}: <a href="../${file}">`), `D3 should link Part ${part}`);
  }
  assert.match(map, /Parts 1A to 1E, 8 and 9 are on the site\./);
  for (const file of [cp, lcoe]) {
    const aside = read(file).match(/<aside class="series" aria-label="Series">[\s\S]*?<\/aside>/)[0];
    assert.ok(aside.includes(`href="${mapFile}#d2"`), `${file} aside should link the series map`);
    for (const part of ['offshore-wind-farms-what-goes-in-cost-and-limits.html',
      'how-wind-got-here-from-west-texas-to-the-open-sea.html',
      'what-goes-into-an-offshore-wind-farm-piece-by-piece.html',
      'why-offshore-wind-projects-stalled-and-what-limits-them.html',
      'building-an-offshore-wind-farm-model-from-the-bottom-up.html']) {
      assert.ok(aside.includes(`href="${part}"`), `${file} aside should link ${part}`);
    }
    assert.doesNotMatch(aside, /<li>What goes in, what it costs and what limits them\.<\/li>/);
  }
});

test('the air-tight oxygen budget uses the 30 m water column of the article geometry', () => {
  const body = text(article(read(cp)));
  const id = 9.9, water = 30, air = 15; // mudline 30 m below MSL [7]; air to TP level 15 m above MSL
  const section = Math.PI / 4 * id ** 2;
  const fmt = (value, digits = 0) => value.toLocaleString('en-US',
    { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const volume = section * water; // 2,309 m3
  const moles = 9 * volume / 32; // 9 g/m3 of O2
  const iron = 2 * moles * 55.845 / 1000; // Fe -> Fe2+, kg
  const wall = Math.PI * id * (water + air); // 1,400 m2
  const loss = iron / 7850 / wall * 1000; // mm
  assert.ok(body.includes(`${fmt(volume)} m³: ${fmt(moles)} mol of oxygen, enough to corrode ${fmt(iron)} kg of steel, ` +
    `${fmt(loss, 3)} mm over the ${fmt(wall)} m² of inner wall`), 'water column line');
  assert.ok(body.includes(`1,163 kg of steel, ${fmt(1163 / 7850 / wall * 1000, 2)} mm over the same wall`), 'air line');
  assert.ok(body.includes(`about ${fmt(Math.round(volume / 10) * 10)} m³`), 'section 7 volume');
});

test('figure 4 labels match the oxygen-limited rate at three decimals', () => {
  const html = read(cp);
  const faraday = 96485.33212;
  // digitalmodel corrosion_rate: i = 4 F D C / delta; CORROSION_RATE_FACTOR["carbon_steel"],
  // faraday_rate_factor(55.85, 2, 7870) = 0.0011605 m/yr per A/m2.
  const factor = 0.0011605;
  const titles = [...html.matchAll(/<title>([\d.]+) mm diffusion layer, ([\d.]+) mg\/L oxygen: ([\d.]+) mm\/yr<\/title>/g)];
  assert.equal(titles.length, 21);
  for (const [, layer, oxygen, shown] of titles) {
    const rate = 4 * faraday * 1.5e-9 * (Number(oxygen) / 32) / (Number(layer) / 1000) * 1000 * factor;
    assert.equal(shown, rate.toFixed(3), `${layer} mm, ${oxygen} mg/L`);
  }
  assert.match(html, /At 9 mg\/L: 0\.378, 0\.189 and 0\.094 mm per year\. At 1 mg\/L: 0\.042, 0\.021 and 0\.010 mm per year\./);
});

test('floating wind table 2 differences match the engine values', () => {
  const body = text(article(read(lcoe)));
  // Engine 173.8275 (code example prints 173.83) against the study's 172.
  assert.ok(body.includes(`Substructure CAPEX -25% 172 173.8 +${((173.8275 / 172 - 1) * 100).toFixed(1)}%`));
  assert.ok(body.includes('slides 4 and 6 (base case and the 2040 cost walk), 7 (design life), 15'));
});

test('road map cites the Sovacool overrun paper by its own DOI and states Hinkley Point C as unfinished', () => {
  const html = read(roadmap);
  assert.ok(html.includes('https://doi.org/10.1016/j.tej.2014.03.015'));
  assert.ok(!html.includes('10.1016/j.tej.2014.04.015'));
  assert.doesNotMatch(text(article(html)), /Hinkley Point C both ended/);
  assert.match(text(article(html)), /Hinkley Point C, on its January 2024 estimate while still under construction/);
});

test('cathodic protection article marks the HAT area basis as assumed, not as a B401 rule', () => {
  // The official 2021 text of DNV-RP-B401 could not be read; the 2010 and 2017 editions state no
  // depth rule for the CP area. So the page must not cite [4.3.1] and must call the HAT basis assumed.
  const body = text(article(read(cp)));
  assert.doesNotMatch(body, /4\.3\.1/);
  assert.doesNotMatch(body, /shallower than 50 m|under 50 m/);
  assert.match(body, /CP area is taken up to HAT \(assumed 2 m above MSL\), a conservative choice/);
  // Ref 5 states which 2021 clause numbers are mapped from earlier editions.
  const ref5 = text(read(cp).match(/<li id="ref-5">[\s\S]*?<\/li>/)[0]);
  for (const s of ['[3.3.7], [4.9.3] and [4.9.4] are mapped from the 2010 edition', '6.3.7, 7.9.3 and 7.9.4',
    'not checked against the official 2021 text']) assert.ok(ref5.includes(s), `ref 5 lacks: ${s}`);
  // Area to HAT (32 m) vs MSL (30 m) for the 10 m pile.
  assert.equal((Math.PI * 10 * 32).toFixed(1), '1005.3');
  assert.ok(body.includes('1,005.3 m²'));
});

test('cathodic protection article defines HAT as a predicted tide, not the highest sea level', () => {
  // DNV-OS-J101 (2014) 3.5.1.1 guidance: HAT is the highest level predicted from astronomical
  // conditions; 3.5.1.2: storm surge comes on top of it. Ref 3 must give those clauses.
  const html = read(cp);
  const body = text(article(html));
  assert.doesNotMatch(body, /highest the sea reaches/);
  assert.ok(body.includes('highest tide predicted from astronomical effects alone (storm surge can raise the sea above it)'));
  const ref3 = text(html.match(/<li id="ref-3">[\s\S]*?<\/li>/)[0]);
  for (const s of ['3.5.1.1 and 3.5.1.2, pp. 58 to 59', '11.2.2.9, 11.2.3.3 and 11.3.1.2, pp. 177 to 179', '11.4.2.3, pp. 180 to 181']) assert.ok(ref3.includes(s), `ref 3 lacks: ${s}`);
  const ref5 = text(html.match(/<li id="ref-5">[\s\S]*?<\/li>/)[0]);
  assert.ok(ref5.includes('Tables 8-1, 8-2, 8-4, 8-6 and 8-8'));
  assert.doesNotMatch(body, /HAT basis assumed, conservative/);
});

test('road map states the floating wind lever savings as Part 9 does', () => {
  // Part 9 tornado: a quarter off mooring, cables or development saves USD 1.8 to 3.2/MWh.
  assert.ok(text(read(lcoe)).includes('USD 1.8 to 3.2'));
  assert.ok(text(read(roadmap)).includes('Mooring, cables or development save USD 1.8 to 3.2.'));
});

test('cathodic protection article puts the lower splash zone under CP', () => {
  // DNV-OS-J101 (2014) 11.2.2.1: CP not effective for *parts* of the splash zone;
  // 11.2.2.3 and 11.2.2.9: below MWL the external splash zone has CP and needs no allowance.
  const html = read(cp);
  const body = text(article(html));
  assert.doesNotMatch(body, /Above and around the waterline, cathodic protection \(CP\) cannot act/);
  assert.ok(body.includes('The lower splash zone, below mean water level, must have CP on its external surfaces'));
  const desc = html.match(/<desc id="f1-d">([\s\S]*?)<\/desc>/)[1];
  assert.doesNotMatch(desc, /splash zone around mean sea level is protected by coating and corrosion allowance, not by cathodic protection/);
  assert.ok(desc.includes('below mean sea level its external surface is within the cathodically protected area'));
});

test('cathodic protection article qualifies the 0.10 mm a year internal allowance', () => {
  // DNV-OS-J101 (2014) 11.2.3.3: the 0.10 mm/yr floor applies to freely replenished seawater or air,
  // allows other justified rates and exempts parts buried deeper than 1 m.
  const body = text(article(read(cp)));
  assert.doesNotMatch(body, /required internal submerged steel to have CP or a corrosion allowance of at least 0\.10 mm a year/);
  for (const s of ['more or less freely replenished', 'more than 1 m below the seabed',
    'not a stated rule for a truly air-tight interior']) assert.ok(body.includes(s), `missing: ${s}`);
  // Installed alloy for the bare whole pile against the calculated minimum.
  assert.equal(109 * 250 / 1000, 27.25);
  assert.equal((208.4 * 25 * 8760 / (2000 * 0.9) / 1000).toFixed(2), '25.36');
  assert.ok(body.includes('109 anodes for the bare whole pile carry 27.25 t against the 25.36 t minimum'));
});

test('road map separates the capital recovery factor from the fixed charge rate', () => {
  // NREL 2024 review slide 42: real CRF 6.41%, real FCR 6.76% at 4.01% over 25 years.
  const r = 0.0401;
  const crf = r / (1 - (1 + r) ** -25);
  assert.equal((crf * 100).toFixed(2), '6.41');
  assert.equal(((5411 * crf + 135) / 4.295).toFixed(2), '112.16');
  assert.equal(((5411 * 0.0676 + 135) / 4.295).toFixed(2), '116.60');
  const body = text(read(roadmap));
  assert.doesNotMatch(body, /which is a capital recovery factor rather than a discount rate/);
  assert.ok(body.includes('the capital recovery factor is 6.41%'));
});

test('road map limits the SMR and tonnage claims to what was checked', () => {
  const body = text(read(roadmap));
  assert.doesNotMatch(body, /No SMR has an operating record yet/);
  assert.doesNotMatch(body, /Tonnage is not public/);
  assert.ok(body.includes('The Darlington BWRX-300 design has no operating record yet'));
  assert.ok(body.includes('The BSEE platform file used here has no tonnage column'));
  assert.ok(body.includes('period to 30 June 2024'));
});

test('floating wind article calls the seven-way CAPEX split the model assumption', () => {
  // NREL 2019 review Table 14 floating: turbine 1,301 and assembly 439 of 5,328 USD/kW.
  assert.equal((1301 / 5328 * 100).toFixed(1), '24.4');
  assert.equal((439 / 5328 * 100).toFixed(1), '8.2');
  assert.equal((2356 / 7854 * 100).toFixed(1), '30.0');
  assert.equal((1100 / 7854 * 100).toFixed(1), '14.0');
  const body = text(article(read(lcoe)));
  assert.doesNotMatch(body, /component split taken from NREL and ORE Catapult/);
  assert.ok(body.includes('own assumed allocation. The NREL and ORE Catapult studies informed it'));
  assert.ok(body.includes('turbine at 1,301 of 5,328 USD/kW (24.4%)'));
});
