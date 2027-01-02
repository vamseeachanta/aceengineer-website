/**
 * AI data center power options: grid, gas turbines, fuel cells and nuclear.
 *
 * Pure functions (no DOM) for the tool on
 * content/blog/powering-ai-data-centers-grid-gas-turbines-nuclear.html,
 * plus a small browser wiring block at the end.
 *
 * Every number comes from the article or its series, each with its source and
 * year (SOURCES); a value whose source does not cover its use is marked assumed.
 * The gas turbine plant is sized with the exact binomial capacity outage table
 * (Billinton and Allan 1996, ch. 2), the same method as Deckhand's
 * generation_capacity_reliability, and costed with the capital recovery factor
 * LCOE, the same formula as Deckhand's energy_tech_screen. Nothing is
 * interpolated: each result is computed for the inputs given.
 *
 * Accepted input domain (validate, compute): itMw a number or numeric text from
 * 25 to 1,000; year a whole number from 2027 to 2040; capex (USD per kW, 500 to
 * 10,000) and gas (USD per MMBtu, 1 to 20) optional, blank or omitted for the
 * defaults. Each input is checked with the shared CalcInputs.check
 * (assets/js/calculator-inputs.js): null, NaN, infinity, booleans, dates, objects,
 * arrays, big integers, thousands separators and other malformed text are
 * refused, and a refused input gives no number.
 *
 * Exports: SOURCES, LIMITS, BASIS, FIELDS, validate, turbineCount, lole, crf,
 * lcoe, compute, rangeData, renderAnswer, renderChart, renderTable, renderAll.
 */
(function (root, factory) {
  'use strict';
  const inputs = typeof module === 'object' && module.exports
    ? require('./calculator-inputs.js') : root.CalcInputs;
  const api = factory(inputs);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AiPowerOptions = api;
}(typeof self !== 'undefined' ? self : this, function (CalcInputs) {
  'use strict';

  // Reference numbers are the article's reference list.
  const SOURCES = {
    tt: { label: 'Turner & Townsend survey', year: 2026, ref: 3 },
    jll: { label: 'JLL', year: 2026, ref: 2 },
    woodmac: { label: 'Wood Mackenzie', year: 2024, ref: 4 },
    eiaPrice: { label: 'EIA industrial prices', year: 2026, ref: 9 },
    pjm: { label: 'PJM market monitor', year: 2026, ref: 10 },
    epri: { label: 'EPRI', year: 2026, ref: 11 },
    gev: { label: 'GE Vernova', year: 2026, ref: 12 },
    eiaAeo: { label: 'EIA AEO2026', year: 2026, ref: 15 },
    btm: { label: 'behind-the-meter gas plant report', year: 2026, ref: 21 },
    bloom: { label: 'AEP and Bloom Energy', year: 2024, ref: 23 },
    sttPrice: { label: 'EIA STEO', year: 2026, ref: 28 },
    permit: { label: 'Power Engineering', year: 2026, ref: 33 },
    eford: { label: 'PJM class average', year: 2025, ref: 35 },
    nucPrice: { label: 'Utility Dive', year: 2025, ref: 25 },
    crane: { label: 'Crane restart', year: 2025, ref: 26 },
    duane: { label: 'Duane Arnold restart', year: 2025, ref: 27 },
    lazard: { label: 'Lazard LCOE+', year: 2026, ref: 17 },
    oklo: { label: 'Meta nuclear deals', year: 2026, ref: 43 },
    kairos: { label: 'Google and Kairos', year: 2025, ref: 44 },
  };

  const LIMITS = { itMin: 25, itMax: 1000, yearMin: 2027, yearMax: 2040, capexMin: 500, capexMax: 10000, gasMin: 1, gasMax: 20 };

  const BASIS = {
    // EIA [9], Jan–Oct 2026 industrial prices, USD/MWh. Both middle observations are 91.6.
    gridMonthly: [92.9, 89.4, 85.6, 86.0, 86.8, 91.6, 97.7, 96.4, 95.2, 91.6],
    decisionYear: 2027,       // decision and order in January 2027
    pue: 1.2,                 // peak draw = 1.2 x IT load (Part 1 basis)
    avgShare: 0.8,            // average draw = 80 % of peak
    campusUsdPerMw: 45e6,     // Part 1: USD 45 billion per GW with IT equipment
    carry: 0.10,              // Part 1: 10 % cost of capital while waiting
    unitMw: 35,               // aeroderivative unit size, GE Vernova order (2025)
    forcedOutage: 0.07954,    // PJM EFORd, combustion turbines 20 to 49 MW
    targetHours: 8.76,        // screening target: 0.1 % of the hours at constant peak
    capex: 2275,              // EIA AEO2026 aeroderivative, 2025 USD per kW
    capexHigh: 3370,          // behind-the-meter gas plant, USD 2.3 billion for 682 MW; no equipment named, assumed for turbines
    fom: 9.99,                // USD per kW-year, EIA AEO2026
    vom: 5.97,                // USD per MWh, EIA AEO2026
    heatRate: 9447,           // Btu per kWh, EIA AEO2026
    life: 20,
    low: { rate: 0.07, gas: 2.91 },
    central: { rate: 0.09, gas: 4.0 },
    high: { rate: 0.12, gas: 6.0 },
    fuelCell: { capex: 8287, fom: 37.77, vom: 0.72, heatRate: 6469 },   // EIA AEO2026
    fuelCellSpare: 1.25,      // fuel cells installed = 1.25 x peak, 25 % spare units (assumed)
  };

  // Input specifications for the shared check (calculator-inputs.js).
  const FIELDS = {
    itMw: { id: 'pt-it', label: 'Site size', unit: 'MW of IT load', min: LIMITS.itMin, max: LIMITS.itMax },
    year: { id: 'pt-year', label: 'Wanted year', integer: true, min: LIMITS.yearMin, max: LIMITS.yearMax },
    capex: { id: 'pt-capex', label: 'Project turbine plant cost', unit: 'USD per kW', min: LIMITS.capexMin, max: LIMITS.capexMax, optional: true },
    gas: { id: 'pt-gas', label: 'Project delivered gas price', unit: 'USD per MMBtu', min: LIMITS.gasMin, max: LIMITS.gasMax, optional: true },
  };

  /**
   * One input through the shared check. Only a number or a string can hold a value;
   * any other type (boolean, Date, object, array, bigint, the browser's unreadable
   * text) goes to the check as unreadable input and is refused.
   */
  function readField(raw, spec) {
    const blank = raw === undefined || (typeof raw === 'string' && raw.trim() === '');
    if (spec.optional && blank) return { value: null };
    const typed = typeof raw === 'string' || typeof raw === 'number';
    return CalcInputs.check(typed ? raw : '', spec, !typed && !blank);
  }

  /** Check the inputs. Outside the range no number is given. */
  function validate(raw) {
    const out = { errors: [] };
    for (const key of Object.keys(FIELDS)) {
      const r = readField(raw ? raw[key] : undefined, FIELDS[key]);
      if (r.error) { out.errors.push(r.error); out[key] = NaN; } else out[key] = r.value;
    }
    out.ok = out.errors.length === 0;
    return out;
  }

  /** LOLE in hours a year of n identical units against a constant load. */
  function lole(n, unitMw, q, loadMw) {
    let p = [1];                                   // p[k] = P(k units out)
    for (let i = 0; i < n; i++) {
      const next = new Array(p.length + 1).fill(0);
      for (let k = 0; k < p.length; k++) { next[k] += p[k] * (1 - q); next[k + 1] += p[k] * q; }
      p = next;
    }
    let lolp = 0;
    for (let k = 0; k <= n; k++) if ((n - k) * unitMw < loadMw * (1 - 1e-9)) lolp += p[k];
    return lolp * 8760;
  }

  /** Smallest number of units whose LOLE at the peak meets the target. */
  function turbineCount(peakMw, b = BASIS) {
    let n = Math.ceil(peakMw / b.unitMw);
    while (lole(n, b.unitMw, b.forcedOutage, peakMw) > b.targetHours) n++;
    return n;
  }

  const crf = (r, n) => (r * (1 + r) ** n) / ((1 + r) ** n - 1);

  /** USD per MWh. capex USD per kW, gas USD per MMBtu, cf of the installed plant. */
  function lcoe({ capex, rate, gas, cf, b = BASIS }) {
    return (capex * crf(rate, b.life) + b.fom) / (8.76 * cf) + b.vom + (b.heatRate * gas) / 1000;
  }

  /** Compare an option's start range with the validated integer target year. */
  function verdict(start, year) {
    const { lo, hi, openEnd, assumed } = start;
    if (lo === null) return { key: 'none', text: 'No date: no output on offer' };
    if (year >= hi && !openEnd) return { key: 'likely', text: assumed ? 'By then under this assumption' : 'Likely by then' };
    if (year >= lo) return { key: 'possible', text: 'Possible' };
    if (assumed) return { key: 'late', text: 'Target precedes the assumed start' };
    return { key: 'late', text: `Not by then: ${lo - year} ${lo - year === 1 ? 'year' : 'years'} late at best` };
  }

  /** Nonnegative dollar amounts calculated from validated site inputs. */
  function fmtMoney(usd) {
    const millions = Math.round(usd / 1e6);
    if (millions >= 1000) return `${(usd / 1e9).toFixed(2)} billion`;
    return `${millions.toLocaleString('en-US')} million`;
  }

  const mw = x => Math.round(x).toLocaleString('en-US');

  function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = (sorted.length - 1) / 2;
    return (sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2;
  }

  /** One site's FIELDS on the article's fixed basis. Refused inputs return only errors. */
  function compute(raw = {}) {
    const v = validate(raw);
    if (!v.ok) return { ok: false, errors: v.errors };
    const b = BASIS;
    const it = v.itMw;
    const peak = it * b.pue;
    const avg = peak * b.avgShare;
    const n = turbineCount(peak, b);
    const installed = n * b.unitMw;
    const cf = avg / installed;
    const own = v.capex !== null || v.gas !== null;
    const gasCost = {
      low: lcoe({ capex: b.capex, ...b.low, cf, b }),
      central: lcoe({ capex: b.capex, ...b.central, cf, b }),
      high: lcoe({ capex: b.capexHigh, ...b.high, cf, b }),
      own: own ? lcoe({ capex: v.capex ?? b.capex, rate: b.central.rate, gas: v.gas ?? b.central.gas, cf, b }) : null,
    };
    const gasCapital = v.capex !== null
      ? `USD ${fmtMoney(installed * 1000 * v.capex)} at your USD ${v.capex.toLocaleString('en-US')} per kW for ${mw(installed)} MW (EIA basis USD ${fmtMoney(installed * 1000 * b.capex)}, assumed high end USD ${fmtMoney(installed * 1000 * b.capexHigh)})`
      : `USD ${fmtMoney(installed * 1000 * b.capex)} (EIA) to ${fmtMoney(installed * 1000 * b.capexHigh)} (assumed high end, USD 3,370 per kW) for ${mw(installed)} MW`;
    // Fuel cells: EIA cost and heat rate, 25 % spare units above the peak (assumed).
    const fc = { ...b, ...b.fuelCell };
    const fcMw = peak * b.fuelCellSpare;
    const fcCf = avg / fcMw;
    const fcCost = {
      low: lcoe({ capex: fc.capex, ...b.low, cf: fcCf, b: fc }),
      central: lcoe({ capex: fc.capex, ...b.central, cf: fcCf, b: fc }),
      high: lcoe({ capex: fc.capex, ...b.high, cf: fcCf, b: fc }),
      own: v.gas !== null ? lcoe({ capex: fc.capex, rate: b.central.rate, gas: v.gas, cf: fcCf, b: fc }) : null,
    };
    const options = [
      {
        id: 'grid', name: 'Grid connection',
        start: { lo: 2028, hi: 2031, openEnd: true, text: '2028 to 2031 or later' },
        startNote: 'Half of builders report one to two years for a utility connection; primary markets wait more than four.',
        startSrc: ['tt', 'jll'],
        cost: { lo: 85, hi: 117, mid: median(b.gridMonthly) },
        costNote: 'Median of US industrial monthly prices, January to October 2026. The range includes the 2025 US average and the January to July 2026 PJM wholesale cost.',
        costSrc: ['eiaPrice', 'pjm'],
        capital: 'Substation and upgrade security; no public cost per kW',
        capitalSrc: [],
        lead: 'Large power transformer: 80 to 210 weeks',
        leadSrc: ['woodmac'],
      },
      {
        id: 'gas', name: `Gas turbines on site (${n} × ${b.unitMw} MW)`,
        start: { lo: 2029, hi: 2030, assumed: true, text: '2029 to 2030 (assumed)' },
        startNote: 'EPRI gives 18 to 36 months for small turbine delivery. For a January 2027 order, that means delivery from July 2028 to January 2030. The assumed start allows for installation and commissioning. Separately, EPRI put the average start for a gas turbine ordered in March 2026 at 2031.',
        startSrc: ['epri'],
        cost: { lo: gasCost.low, hi: gasCost.high, mid: median([gasCost.low, gasCost.central, gasCost.high]), own: gasCost.own },
        costNote: `EIA aeroderivative cost and heat rate; ${n} units run at ${Math.round(cf * 100)} % of their rating; 7 to 12 % cost of capital, gas USD 2.91 to 6.00 per MMBtu; high end at USD 3,370 per kW, from a reported gas plant whose source names no equipment, assumed for turbines.`,
        costSrc: ['eiaAeo', 'btm', 'sttPrice'],
        capital: gasCapital,
        capitalSrc: ['eiaAeo', 'btm'],
        lead: 'Delivery takes 18 to 36 months for small turbines and more than five years for large turbines. GE Vernova was taking reservations for 2032 delivery. The report gives no size for those turbines.',
        leadSrc: ['epri', 'gev'],
        units: n, installedMw: installed, capacityFactor: cf,
        loleHours: lole(n, b.unitMw, b.forcedOutage, peak),
      },
      {
        id: 'fuel-cell', name: `Fuel cells on site (${mw(fcMw)} MW)`,
        start: { lo: 2027, hi: 2028, text: '2027 to 2028' },
        startNote: 'The maker says a site can be online in as little as six to nine months; the range allows to 2028.',
        startSrc: ['bloom'],
        cost: { lo: fcCost.low, hi: fcCost.high, mid: median([fcCost.low, fcCost.central, fcCost.high]), own: fcCost.own },
        costNote: `EIA fuel cell cost and heat rate; 25 % spare units above the peak (assumed), run at ${Math.round(fcCf * 100)} % of their rating; 7 to 12 % cost of capital, gas USD 2.91 to 6.00 per MMBtu.`,
        costSrc: ['eiaAeo', 'sttPrice'],
        capital: `USD ${fmtMoney(fcMw * 1000 * fc.capex)} at EIA's USD 8,287 per kW for ${mw(fcMw)} MW`,
        capitalSrc: ['eiaAeo'],
        lead: 'Confirm delivery with the supplier. AEP agreed to buy up to 1 GW from Bloom Energy. The report gives no price.',
        leadSrc: ['bloom'],
        installedMw: fcMw, capacityFactor: fcCf,
      },
      {
        id: 'nuclear-existing', name: 'Nuclear: an existing plant or a restart',
        start: { lo: null, hi: null, text: 'No dated output on offer' },
        startNote: 'Both restarts with announced dates are contracted to others: Crane (835 MW, possibly 2027) to Microsoft; Duane Arnold (615 MW, by the first quarter of 2029) to Google, with CIPCO buying the rest.',
        startSrc: ['crane', 'duane'],
        cost: { lo: 70, hi: 115, mid: median([70, 115]) },
        costNote: 'Analyst estimates of contract values, not contract terms; only where a plant has output to sell.',
        costSrc: ['nucPrice'],
        capital: 'None directly; a long purchase contract',
        capitalSrc: [],
        lead: 'A plant with output to sell: the sources here show none for a new campus',
        leadSrc: ['crane', 'duane'],
      },
      {
        id: 'nuclear-new', name: 'Nuclear: a new reactor',
        start: { lo: 2030, hi: 2035, text: '2030 to 2035' },
        startNote: 'The first deals of 2025 and 2026 aim at 2030 to 2035.',
        startSrc: ['kairos', 'oklo'],
        cost: { lo: 175, hi: 255, mid: median([175, 255]) },
        costNote: 'Unsubsidized range for new nuclear.',
        costSrc: ['lazard'],
        capital: 'No public figure for part of one reactor\'s output',
        capitalSrc: [],
        lead: 'The reactor build: six years in EIA planning data',
        leadSrc: ['eiaAeo'],
      },
    ];
    for (const o of options) {
      o.verdict = verdict(o.start, v.year);
      const { lo, mid, hi } = o.cost;
      o.cost.text = `${Math.round(lo)} to ${Math.round(hi)}, median ${mid.toFixed(2)}`;
      o.annualCost = avg * 8760 * mid;
    }
    const waitPerYear = it * b.campusUsdPerMw * b.carry;
    return { ok: true, itMw: it, year: v.year, peakMw: peak, avgMw: avg, own, ownCapex: v.capex, ownGas: v.gas, options, waitPerYear };
  }

  // Elapsed years from January 2027. The middle case is a planning assumption.
  // A late grid connection has no upper bound. Four years is a plotting threshold.
  const ranges = {
    grid: { label: 'Grid', price: 'EIA and PJM', time: 'Turner & Townsend and JLL', median: 3 },
    gas: { label: 'Gas turbines', price: 'EIA and plant estimate', time: 'EPRI, assumed start', median: 2.5 },
    'fuel-cell': { label: 'Fuel cells', price: 'EIA', time: 'Bloom, assumed allowance', timeYear: 2024, median: 0.75 },
    'nuclear-existing': { label: 'Existing nuclear · no offer', price: 'Utility Dive range midpoint', year: 2025 },
    'nuclear-new': { label: 'New nuclear', price: 'Lazard range midpoint', time: 'Google, Meta and EIA', median: 6 },
  };

  function rangeData(r) {
    if (!r.ok) return [];
    return [{
      title: `Cost for ${r.itMw.toLocaleString('en-US')} MW of IT load`, unit: 'USD/MWh',
      rows: r.options.map(({ id, cost }) => {
        const row = ranges[id];
        return { label: row.label, low: Math.round(cost.lo), median: Number(cost.mid.toFixed(2)),
          high: Math.round(cost.hi), source: row.price, year: row.year || 2026 };
      }),
    }, {
      title: `Years to first power · Target ${r.year}`, unit: 'years',
      rows: r.options.filter(o => o.start.lo !== null).map(({ id, start, verdict }) => {
        const row = ranges[id];
        const low = id === 'fuel-cell' ? 0.5 : start.lo - BASIS.decisionYear;
        return { label: `${row.label} · ${verdict.text}`, ...(start.openEnd && { openEnd: true }),
          low, median: row.median, high: start.hi - BASIS.decisionYear,
          source: row.time, year: row.timeYear || 2026 };
      }),
    }];
  }

  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const cite = keys => keys.map(k => {
    const s = SOURCES[k];
    return `${esc(s.label)}, ${s.year} <a href="#ref-${s.ref}">[${s.ref}]</a>`;
  }).join('; ');

  /** Render a compute result, including its errors if validation failed. */
  function renderAnswer(r) {
    if (!r.ok) return `<p class="tool-answer" role="alert">No result: ${r.errors.map(esc).join(' ')}</p>`;
    const by = id => r.options.find(o => o.id === id);
    const gas = by('gas'), fc = by('fuel-cell');
    const price = o => o.cost.own != null
      ? `USD ${Math.round(o.cost.own)} per MWh with your values`
      : `USD ${Math.round(o.cost.mid)} per MWh`;
    const target = gas.verdict.key === 'late'
      ? `, so turbines would miss the ${r.year} target under this assumption and a full year of delay would cost about USD ${fmtMoney(r.waitPerYear)}`
      : '';
    return `<p class="tool-answer"><strong>For ${r.itMw.toLocaleString('en-US')} MW wanted in ${r.year}</strong>, fuel cells (${mw(fc.installedMw)} MW) could start first in ${fc.start.text} at ${price(fc)}, ahead of gas turbines (${gas.units} × 35 MW) in ${gas.start.text} at ${price(gas)}${target}.</p>`;
  }

  /** Bar chart of the start ranges against the wanted year. */
  function renderChart(r) {
    if (!r.ok) return '';
    const W = 480, x0 = 142, x1 = 470, y0 = 2027, y1 = 2041;
    const X = y => (x0 + ((y - y0) / (y1 - y0)) * (x1 - x0)).toFixed(1);
    const colours = { grid: '#2a6fdb', gas: '#c2410c', 'fuel-cell': '#7a5af5', 'nuclear-existing': '#0a8f7a', 'nuclear-new': '#0a8f7a' };
    const rows = r.options.map((o, i) => {
      const y = 30 + i * 40;
      const short = { grid: 'Grid', gas: 'Gas turbines', 'fuel-cell': 'Fuel cells', 'nuclear-existing': 'Nuclear, existing', 'nuclear-new': 'Nuclear, new' }[o.id];
      const label = `<text x="${x0 - 8}" y="${y + 11}" font-size="16" text-anchor="end" fill="#1d2733">${esc(short)}</text>`;
      if (o.start.lo === null) return `${label}<text x="${x0 + 6}" y="${y + 11}" font-size="16" fill="#49616d">${esc(o.start.text)}</text>`;
      const hi = o.start.hi + 1;   // a bar runs to the end of its last year
      const tail = `<title>${esc(o.name)}: ${esc(o.start.text)}</title>`;
      const arrow = o.start.openEnd ? `<path d="M${X(hi)} ${y} l8 7 l-8 7z" fill="${colours[o.id]}"/>` : '';
      return label
        + `<rect x="${X(o.start.lo)}" y="${y}" width="${(X(hi) - X(o.start.lo)).toFixed(1)}" height="14" rx="3" fill="${colours[o.id]}">${tail}</rect>${arrow}`;
    }).join('');
    let ticks = '';
    for (let yr = y0; yr < y1; yr += 1) {
      const lab = (yr - y0) % 2 === 0 ? `<text x="${X(yr + 0.5)}" y="${30 + r.options.length * 40 + 14}" font-size="16" text-anchor="middle" fill="#49616d">${yr}</text>` : '';
      ticks += `<line x1="${X(yr)}" x2="${X(yr)}" y1="22" y2="${22 + r.options.length * 40}" stroke="#dfe6ea"/>${lab}`;
    }
    const h = 30 + r.options.length * 40 + 40;
    const wx = X(Math.min(r.year + 1, y1));   // wanted: power by the end of that year
    // Keep the target label inside the right edge.
    const anchor = Number(wx) > W - 90 ? 'end' : 'middle';
    // Leave a gap across the undated restart label.
    const want = `<path d="M${wx} 16V140 M${wx} 174V222" stroke="#1d2733" stroke-width="2" stroke-dasharray="5 3"/><text x="${wx}" y="12" font-size="13" text-anchor="${anchor}" fill="#1d2733">Target · end of ${r.year}</text>`;
    const desc = r.options.map(o => `${o.name}: ${o.start.text}`).join('; ');
    return `<svg xmlns="http://www.w3.org/2000/svg" class="chart" viewBox="0 0 ${W} ${h}" role="img" aria-labelledby="tool-chart-t" aria-describedby="tool-chart-d" font-family="Segoe UI,Arial,sans-serif">`
      + `<title id="tool-chart-t">Figure 1. Earliest likely first power by supply, against the wanted year</title>`
      + `<desc id="tool-chart-d">Years of first power. ${esc(desc)}. Wanted year ${r.year}.</desc>`
      + `<rect width="${W}" height="${h}" fill="#fff"/>${ticks}${rows}${want}`
      + `<text x="${(x0 + x1) / 2}" y="${h - 8}" font-size="16" text-anchor="middle" fill="#1d2733">First power after January 2027</text></svg>`;
  }

  function renderTable(r) {
    if (!r.ok) return '';
    const rows = r.options.map(o => {
      let cost = `${esc(o.cost.text)}<br>USD ${(o.annualCost / 1e6).toFixed(1)} million a year at the median<br><span class="src">${esc(o.costNote)} ${cite(o.costSrc)}</span>`;
      if (o.cost.own !== null && o.cost.own !== undefined) cost += `<br><strong>With your values: ${o.cost.own.toFixed(1)}</strong>`;
      const capSrc = o.capitalSrc.length ? `<br><span class="src">${cite(o.capitalSrc)}</span>` : '';
      return `<tr><th scope="row">${esc(o.name)}</th>`
        + `<td data-label="Earliest likely first power">${esc(o.start.text)}<br><span class="verdict verdict-${o.verdict.key}">${esc(o.verdict.text)}</span><br><span class="src">${esc(o.startNote)} ${cite(o.startSrc)}</span></td>`
        + `<td data-label="Cost of power, USD per MWh">${cost}</td>`
        + `<td data-label="Capital">${esc(o.capital)}${capSrc}</td>`
        + `<td data-label="Longest lead item">${esc(o.lead)}<br><span class="src">${cite(o.leadSrc)}</span></td></tr>`;
    }).join('\n');
    return `<div class="tablewrap"><table class="text tool-table">\n<thead><tr><th scope="col">Supply</th><th scope="col">Earliest likely first power</th><th scope="col">Cost of power, USD per MWh</th><th scope="col">Capital</th><th scope="col">Longest lead item</th></tr></thead>\n<tbody>\n${rows}\n</tbody>\n<caption>Table 1. Supply options for ${r.itMw.toLocaleString('en-US')} MW of IT load (${Math.round(r.peakMw).toLocaleString('en-US')} MW peak) wanted in ${r.year}. Source and year under each value; the capital only where a public figure exists.</caption>\n</table></div>`;
  }

  /** Render only the answer for a refused compute result, or the full comparison on success. */
  function renderAll(r) {
    if (!r.ok) return renderAnswer(r);
    return `${renderAnswer(r)}\n<figure class="chartfig" id="figure-1">${renderChart(r)}<figcaption>Figure 1. First power by supply against the wanted year. The gas turbine dates are assumed and gas engines take about as long.</figcaption></figure>`;
  }

  // Browser wiring: recompute on every change.
  if (typeof document !== 'undefined') {
    const start = () => {
      const form = document.getElementById('power-tool');
      const out = document.getElementById('power-tool-out');
      if (!form || !out) return;
      const run = () => {
        // A number field holding unreadable text reads as "": pass it on as refused input.
        const f = name => {
          const el = form.elements[name];
          return el.validity && el.validity.badInput ? { badInput: true } : el.value;
        };
        const result = compute({ itMw: f('itMw'), year: f('year'), capex: f('capex'), gas: f('gas') });
        out.innerHTML = renderAll(result);
        const table = document.getElementById('table-1');
        table.innerHTML = result.ok ? renderTable(result) : '<p>No result for these inputs.</p>';
        const comparison = document.getElementById('comparison');
        comparison.hidden = !result.ok;
        document.getElementById('tool-note').hidden = !result.ok;
        const figures = comparison.querySelectorAll('.ap-range');
        rangeData(result).forEach((data, i) => window.ArticleParts.updateRange(figures[i], data));
      };
      form.addEventListener('input', run);
      form.addEventListener('submit', e => { e.preventDefault(); run(); });
      run();
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  }

  return { SOURCES, LIMITS, BASIS, FIELDS, validate, turbineCount, lole, crf, lcoe, compute, rangeData, renderAnswer, renderChart, renderTable, renderAll };
}));
