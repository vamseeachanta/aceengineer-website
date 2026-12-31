/**
 * AI data center power options: grid, gas turbines and nuclear.
 *
 * Pure functions (no DOM) for the tool on
 * content/blog/powering-ai-data-centers-grid-gas-turbines-nuclear.html,
 * plus a small browser wiring block at the end.
 *
 * Every number comes from the article or its series, each with its source and
 * year (SOURCES). The gas turbine plant is sized with the exact binomial
 * capacity outage table (Billinton and Allan 1996, ch. 2), the same method as
 * Deckhand's generation_capacity_reliability, and costed with the capital
 * recovery factor LCOE, the same formula as Deckhand's energy_tech_screen.
 * Nothing is interpolated: each result is computed for the inputs given.
 *
 * Exports: SOURCES, LIMITS, BASIS, validate, turbineCount, lole, crf, lcoe,
 * compute, renderAnswer, renderChart, renderTable, renderAll.
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AiPowerOptions = api;
}(typeof self !== 'undefined' ? self : this, function () {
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
    decisionYear: 2027,       // decision and order in January 2027
    pue: 1.2,                 // peak draw = 1.2 x IT load (Part 1 basis)
    avgShare: 0.8,            // average draw = 80 % of peak
    campusUsdPerMw: 45e6,     // Part 1: USD 45 billion per GW with IT equipment
    carry: 0.10,              // Part 1: 10 % cost of capital while waiting
    unitMw: 35,               // aeroderivative unit size, GE Vernova order (2025)
    forcedOutage: 0.07954,    // PJM EFORd, combustion turbines 20 to 49 MW
    targetHours: 8.76,        // screening target: 0.1 % of the hours at constant peak
    capex: 2275,              // EIA AEO2026 aeroderivative, 2025 USD per kW
    capexHigh: 3370,          // behind-the-meter gas plant, USD 2.3 billion for 682 MW
    fom: 9.99,                // USD per kW-year, EIA AEO2026
    vom: 5.97,                // USD per MWh, EIA AEO2026
    heatRate: 9447,           // Btu per kWh, EIA AEO2026
    life: 20,
    low: { rate: 0.07, gas: 2.91 },
    central: { rate: 0.09, gas: 4.0 },
    high: { rate: 0.12, gas: 6.0 },
    restartMaxMw: 835,        // the larger of the two restarts with announced dates
  };

  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, '').trim());
    return Number.isFinite(n) ? n : NaN;
  }

  /** Check the inputs. Outside the range no number is given. */
  function validate(raw) {
    const it = num(raw.itMw);
    const year = num(raw.year);
    const capex = num(raw.capex);
    const gas = num(raw.gas);
    const errors = [];
    if (it === null || Number.isNaN(it) || it < LIMITS.itMin || it > LIMITS.itMax) {
      errors.push(`Site size must be ${LIMITS.itMin} to ${LIMITS.itMax.toLocaleString('en-US')} MW of IT load.`);
    }
    if (year === null || Number.isNaN(year) || !Number.isInteger(year) || year < LIMITS.yearMin || year > LIMITS.yearMax) {
      errors.push(`Wanted year must be a whole year from ${LIMITS.yearMin} to ${LIMITS.yearMax}.`);
    }
    if (capex !== null && (Number.isNaN(capex) || capex < LIMITS.capexMin || capex > LIMITS.capexMax)) {
      errors.push(`Your turbine plant cost must be USD ${LIMITS.capexMin} to ${LIMITS.capexMax.toLocaleString('en-US')} per kW, or left empty.`);
    }
    if (gas !== null && (Number.isNaN(gas) || gas < LIMITS.gasMin || gas > LIMITS.gasMax)) {
      errors.push(`Your gas price must be USD ${LIMITS.gasMin} to ${LIMITS.gasMax} per MMBtu, or left empty.`);
    }
    return { ok: errors.length === 0, errors, itMw: it, year, capex, gas };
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

  function verdict(lo, hi, year) {
    if (year >= hi) return { key: 'likely', text: 'Likely by then' };
    if (year >= lo) return { key: 'possible', text: 'Possible' };
    return { key: 'late', text: `Not by then: ${lo - year} ${lo - year === 1 ? 'year' : 'years'} late at best` };
  }

  /** Results for one site. Returns { ok:false, errors } outside the range. */
  function compute(raw, b = BASIS) {
    const v = validate(raw);
    if (!v.ok) return { ok: false, errors: v.errors };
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
    const options = [
      {
        id: 'grid', name: 'Grid connection',
        start: { lo: 2028, hi: 2031, text: '2028 to 2031 or later' },
        startNote: 'Half of builders report one to two years for a utility connection; primary markets wait more than four.',
        startSrc: ['tt', 'jll'],
        cost: { lo: 85, hi: 117, text: '85 to 117' },
        costNote: 'US industrial average 2025 to 2026, up to the PJM total wholesale cost of 2026.',
        costSrc: ['eiaPrice', 'pjm'],
        capital: 'Substation and upgrade security; no public cost per kW',
        lead: 'Large power transformer: 80 to 210 weeks',
        leadSrc: ['woodmac'],
      },
      {
        id: 'gas', name: `Gas turbines on site (${n} × ${b.unitMw} MW)`,
        start: { lo: 2029, hi: 2030, text: '2029 to 2030' },
        startNote: 'Small turbines are delivered 18 to 36 months after an order placed in January 2027; the air permit runs alongside.',
        startSrc: ['epri'],
        cost: { lo: gasCost.low, hi: gasCost.high, mid: gasCost.central, own: gasCost.own,
          text: `${Math.round(gasCost.low)} to ${Math.round(gasCost.high)}, central ${Math.round(gasCost.central)}` },
        costNote: `EIA aeroderivative cost and heat rate; ${n} units run at ${Math.round(cf * 100)} % of their rating; 7 to 12 % cost of capital, gas USD 2.91 to 6.00 per MMBtu; high end at USD 3,370 per kW.`,
        costSrc: ['eiaAeo', 'btm', 'sttPrice'],
        capital: `USD ${fmtMoney(installed * 1000 * b.capex)} to ${fmtMoney(installed * 1000 * b.capexHigh)} for ${installed.toLocaleString('en-US')} MW`,
        lead: 'Turbine delivery: 18 to 36 months for small units; large turbines more than five years, with slots offered for 2032',
        leadSrc: ['epri', 'gev'],
        units: n, installedMw: installed, capacityFactor: cf,
        loleHours: lole(n, b.unitMw, b.forcedOutage, peak),
      },
      {
        id: 'nuclear-existing', name: 'Nuclear: an existing plant or a restart',
        start: { lo: 2027, hi: 2029, text: '2027 to 2029, only where a plant can be contracted' },
        startNote: 'The two restarts with announced dates aim at 2027 (835 MW) and the first quarter of 2029 (615 MW).',
        startSrc: ['crane', 'duane'],
        cost: { lo: 70, hi: 115, text: '70 to 115' },
        costNote: 'Analyst estimates of contract values, not contract terms.',
        costSrc: ['nucPrice'],
        capital: 'None directly; a long purchase contract',
        lead: peak > b.restartMaxMw
          ? `A plant to buy from: few exist, and the ${Math.round(peak)} MW peak is larger than either restart with an announced date`
          : 'A plant to buy from: few exist, and restarts take about three years from agreement',
        leadSrc: ['crane', 'duane'],
      },
      {
        id: 'nuclear-new', name: 'Nuclear: a new reactor',
        start: { lo: 2030, hi: 2035, text: '2030 to 2035' },
        startNote: 'The first deals of 2025 and 2026 aim at 2030 to 2035.',
        startSrc: ['kairos', 'oklo'],
        cost: { lo: 175, hi: 255, text: '175 to 255' },
        costNote: 'Unsubsidized range for new nuclear.',
        costSrc: ['lazard'],
        capital: 'No public figure for part of one reactor\'s output',
        lead: 'The reactor build: six years in EIA planning data',
        leadSrc: ['eiaAeo'],
      },
    ];
    for (const o of options) o.verdict = verdict(o.start.lo, o.start.hi, v.year);
    const waitPerYear = it * b.campusUsdPerMw * b.carry;
    return { ok: true, itMw: it, year: v.year, peakMw: peak, avgMw: avg, own, ownCapex: v.capex, ownGas: v.gas, options, waitPerYear };
  }

  function fmtMoney(usd) {
    if (usd >= 1e9) return `${(usd / 1e9).toFixed(2)} billion`;
    return `${Math.round(usd / 1e6).toLocaleString('en-US')} million`;
  }

  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const cite = keys => keys.map(k => {
    const s = SOURCES[k];
    return `${esc(s.label)}, ${s.year} <a href="#ref-${s.ref}">[${s.ref}]</a>`;
  }).join('; ');

  /** One sentence. */
  function renderAnswer(r) {
    if (!r.ok) return `<p class="tool-answer" role="alert">No result: ${r.errors.map(esc).join(' ')}</p>`;
    const gas = r.options[1];
    const grid = r.options[0];
    const firstLate = gas.verdict.key === 'late' ? ` That is ${gas.start.lo - r.year} ${gas.start.lo - r.year === 1 ? 'year' : 'years'} after ${r.year}; each year late costs about USD ${fmtMoney(r.waitPerYear)} of carrying cost on the idle campus.` : '';
    return `<p class="tool-answer"><strong>For ${r.itMw.toLocaleString('en-US')} MW wanted in ${r.year}:</strong> the supply you can secure by your own order is gas turbines on site, ${gas.units} × 35 MW, first power ${gas.start.text}, at about USD ${Math.round(gas.cost.mid)} per MWh (${Math.round(gas.cost.lo)} to ${Math.round(gas.cost.hi)}); the grid costs USD ${grid.cost.text} but its date is the utility's, ${grid.start.text}.${firstLate}</p>`;
  }

  /** Bar chart of the start ranges against the wanted year. */
  function renderChart(r) {
    if (!r.ok) return '';
    const W = 480, x0 = 122, x1 = 470, y0 = 2027, y1 = 2041;
    const X = y => (x0 + ((y - y0) / (y1 - y0)) * (x1 - x0)).toFixed(1);
    const colours = { grid: '#2a6fdb', gas: '#c2410c', 'nuclear-existing': '#0a8f7a', 'nuclear-new': '#0a8f7a' };
    const rows = r.options.map((o, i) => {
      const y = 30 + i * 40;
      const short = { grid: 'Grid', gas: 'Gas turbines', 'nuclear-existing': 'Nuclear, existing', 'nuclear-new': 'Nuclear, new' }[o.id];
      const hi = o.start.hi + 1;   // a bar runs to the end of its last year
      const tail = `<title>${esc(o.name)}: ${esc(o.start.text)}</title>`;
      const arrow = o.id === 'grid' ? `<path d="M${X(hi)} ${y} l8 7 l-8 7z" fill="${colours[o.id]}"/>` : '';
      return `<text x="${x0 - 8}" y="${y + 11}" font-size="14" text-anchor="end" fill="#1d2733">${esc(short)}</text>`
        + `<rect x="${X(o.start.lo)}" y="${y}" width="${(X(hi) - X(o.start.lo)).toFixed(1)}" height="14" rx="3" fill="${colours[o.id]}">${tail}</rect>${arrow}`;
    }).join('');
    let ticks = '';
    for (let yr = y0; yr < y1; yr += 1) {
      const lab = (yr - y0) % 2 === 0 ? `<text x="${X(yr + 0.5)}" y="${30 + r.options.length * 40 + 14}" font-size="12.5" text-anchor="middle" fill="#49616d">${yr}</text>` : '';
      ticks += `<line x1="${X(yr)}" x2="${X(yr)}" y1="22" y2="${22 + r.options.length * 40}" stroke="#dfe6ea"/>${lab}`;
    }
    const h = 30 + r.options.length * 40 + 40;
    const wx = X(Math.min(r.year + 1, y1));   // wanted: power by the end of that year
    const want = `<line x1="${wx}" x2="${wx}" y1="16" y2="${22 + r.options.length * 40}" stroke="#1d2733" stroke-width="2" stroke-dasharray="5 3"/><text x="${wx}" y="12" font-size="13" text-anchor="middle" fill="#1d2733">wanted: by the end of ${r.year}</text>`;
    const desc = r.options.map(o => `${o.name}: ${o.start.text}`).join('; ');
    return `<svg xmlns="http://www.w3.org/2000/svg" class="chart" viewBox="0 0 ${W} ${h}" role="img" aria-labelledby="tool-chart-t" aria-describedby="tool-chart-d" font-family="Segoe UI,Arial,sans-serif">`
      + `<title id="tool-chart-t">Figure 1. Earliest likely first power by supply, against the wanted year</title>`
      + `<desc id="tool-chart-d">Years of first power. ${esc(desc)}. Wanted year ${r.year}.</desc>`
      + `<rect width="${W}" height="${h}" fill="#fff"/>${ticks}${rows}${want}`
      + `<text x="${(x0 + x1) / 2}" y="${h - 8}" font-size="13" text-anchor="middle" fill="#1d2733">Year of first power, decision in January 2027</text></svg>`;
  }

  function renderTable(r) {
    if (!r.ok) return '';
    const rows = r.options.map(o => {
      let cost = `${esc(o.cost.text)}<br><span class="src">${esc(o.costNote)} ${cite(o.costSrc)}</span>`;
      if (o.cost.own !== null && o.cost.own !== undefined) cost += `<br><strong>With your values: ${o.cost.own.toFixed(1)}</strong>`;
      return `<tr><th scope="row">${esc(o.name)}</th>`
        + `<td data-label="Earliest likely first power">${esc(o.start.text)}<br><span class="verdict verdict-${o.verdict.key}">${esc(o.verdict.text)}</span><br><span class="src">${esc(o.startNote)} ${cite(o.startSrc)}</span></td>`
        + `<td data-label="Cost of power, USD per MWh">${cost}</td>`
        + `<td data-label="Capital">${esc(o.capital)}</td>`
        + `<td data-label="Longest lead item">${esc(o.lead)}<br><span class="src">${cite(o.leadSrc)}</span></td></tr>`;
    }).join('\n');
    return `<div class="tablewrap"><table class="text tool-table">\n<thead><tr><th scope="col">Supply</th><th scope="col">Earliest likely first power</th><th scope="col">Cost of power, USD per MWh</th><th scope="col">Capital</th><th scope="col">Longest lead item</th></tr></thead>\n<tbody>\n${rows}\n</tbody>\n<caption>Table 1. Supply options for ${r.itMw.toLocaleString('en-US')} MW of IT load (${Math.round(r.peakMw).toLocaleString('en-US')} MW peak) wanted in ${r.year}. Source and year under each value.</caption>\n</table></div>`;
  }

  function renderAll(r) {
    if (!r.ok) return renderAnswer(r);
    return `${renderAnswer(r)}\n<figure class="chartfig" id="figure-1">${renderChart(r)}<figcaption>Figure 1. Earliest likely first power by supply, against the wanted year</figcaption></figure>\n${renderTable(r)}`;
  }

  // Browser wiring: recompute on every change.
  if (typeof document !== 'undefined') {
    const start = () => {
      const form = document.getElementById('power-tool');
      const out = document.getElementById('power-tool-out');
      if (!form || !out) return;
      const run = () => {
        const f = name => form.elements[name].value;
        out.innerHTML = renderAll(compute({ itMw: f('itMw'), year: f('year'), capex: f('capex'), gas: f('gas') }));
      };
      form.addEventListener('input', run);
      form.addEventListener('submit', e => { e.preventDefault(); run(); });
      run();
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  }

  return { SOURCES, LIMITS, BASIS, validate, turbineCount, lole, crf, lcoe, compute, renderAnswer, renderChart, renderTable, renderAll };
}));
