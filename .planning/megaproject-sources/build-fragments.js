#!/usr/bin/env node
// Rebuilds the generated blocks of the megaproject series road map from
// parts.json and source-checks.csv. Run from the repo root:
//   node .planning/megaproject-sources/build-fragments.js
// Each block sits between <!-- gen:NAME --> and <!-- /gen:NAME --> markers.
'use strict';
const fs = require('fs');
const path = require('path');

const here = __dirname;
const page = path.join(here, '../../content/blog/megaproject-cost-trends/series-road-map.html');
const plan = JSON.parse(fs.readFileSync(path.join(here, 'parts.json'), 'utf8'));

function parseCsv(text) {
  const rows = []; let row = []; let field = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows.filter(r => r.length > 1);
  return body.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] || ''])));
}

const checks = parseCsv(fs.readFileSync(path.join(here, 'source-checks.csv'), 'utf8'));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// House rule: no en or em dashes in article text.
const plain = s => String(s)
  .replace(/(\d)\s*[–—]\s*(\d)/g, '$1 to $2')
  .replace(/\s*[–—]\s*/g, ', ')
  .replace(/\s+/g, ' ').trim();
const t = s => esc(plain(s));

const RANK = { verified: 0, partial: 1, blocked: 2, unverified: 3, failed: 4 };
const ROLE = { capital: 'Capital cost', outturn: 'Final cost', output: 'Output', 'reference-model': 'Reference model', status: 'Project status', 'price-index': 'Prices' };
const KIND = { official: 'Official', company: 'Company', research: 'Research', press: 'Trade press', advocacy: 'Advocacy', author: 'Author' };
const CHECK = { verified: 'Verified', partial: 'Partial', blocked: 'Blocked', unverified: 'Not tested', failed: 'Failed' };
const MATRIX_ROLES = [['capital', 'Capital'], ['outturn', 'Final'], ['output', 'Output'], ['reference-model', 'Model']];

const blocks = Object.fromEntries(plan.blocks.map(b => [b.id, b]));

function sourcesFor(part) {
  const seen = new Map();
  for (const row of checks.filter(r => r.series_part === String(part.n))) {
    const key = row.url.trim() + '|' + row.role;
    const prev = seen.get(key);
    if (!prev || RANK[row.status] < RANK[prev.status]) seen.set(key, row);
  }
  return [...seen.values()].sort((a, b) => RANK[a.status] - RANK[b.status]);
}

function best(rows, role) {
  const hit = rows.filter(r => r.role === role).map(r => RANK[r.status]);
  return hit.length ? Math.min(...hit) : null;
}

// ---------- Figure 1: series map ----------
function seriesMap() {
  const W = 360, pad = 10, gap = 8, chipW = (W - 2 * pad - gap) / 2, chipH = 28, headH = 30;
  let y = 44; const out = [];
  out.push(`<text x="${pad}" y="20" font-size="13" class="muted">Colour and letter mark the group. ✓ published.</text>`);
  for (const b of plan.blocks) {
    const parts = plan.parts.filter(p => p.block === b.id);
    out.push(`<rect x="${pad}" y="${y}" width="${W - 2 * pad}" height="${headH - 6}" rx="4" class="s${b.slot} tint"/>`);
    out.push(`<rect x="${pad}" y="${y}" width="6" height="${headH - 6}" rx="2" class="s${b.slot}"/>`);
    out.push(`<text x="${pad + 14}" y="${y + 17}" font-size="13" font-weight="700">${b.id} · ${esc(b.name)}</text>`);
    y += headH;
    parts.forEach((p, i) => {
      const x = pad + (i % 2) * (chipW + gap), cy = y + Math.floor(i / 2) * (chipH + 6);
      const done = Boolean(p.href);
      out.push(`<rect x="${x}" y="${cy}" width="${chipW}" height="${chipH}" rx="6" class="chip${done ? ' done' : ''}"/>`);
      out.push(`<rect x="${x}" y="${cy}" width="6" height="${chipH}" rx="2" class="s${b.slot}"/>`);
      out.push(`<text x="${x + 13}" y="${cy + 18}" font-size="13"${done ? ' font-weight="700"' : ''}>${p.n} ${esc(p.short)}${done ? ' ✓' : ''}</text>`);
    });
    y += Math.ceil(parts.length / 2) * (chipH + 6) + 10;
  }
  const H = y;
  const desc = plan.blocks.map(b => `${b.name}: ` + plan.parts.filter(p => p.block === b.id).map(p => `${p.n} ${p.short}${p.href ? ' (published)' : ''}`).join(', ')).join('. ');
  return `<figure id="figure-1">
<div class="fig-scroll narrow-fig" tabindex="0" role="region" aria-label="Figure 1">
<svg class="chart narrow" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="f1-title f1-desc" xmlns="http://www.w3.org/2000/svg">
<title id="f1-title">The series in five groups</title>
<desc id="f1-desc">${esc(desc)}.</desc>
${out.join('\n')}
</svg>
</div>
<figcaption>Figure 1. The 24 parts in five groups. Parts that share a measure sit together, so each method is set up once and reused.</figcaption>
</figure>`;
}

// ---------- Walk-through tables ----------
const TAG = { result: ['res', 'Result'], observed: ['obs', 'Records'], modelled: ['mod', 'Model'] };
function walkTables() {
  return plan.blocks.map((b, i) => {
    const rows = plan.parts.filter(p => p.block === b.id).map(p => {
      const name = p.href ? `<a href="${p.href}">${esc(p.name)}</a>` : esc(p.name);
      const refs = p.refs.map(r => `<a href="#ref-${r}">${r}</a>`).join(', ');
      const tests = p.tests.map(([k, s]) => `<li><span class="tag ${TAG[k][0]}">${TAG[k][1]}</span> ${t(s)}</li>`).join('');
      return `<tr><th scope="row">${p.n}. ${name}</th><td class="t">${t(p.measure)} [${refs}]. <a href="#src-${p.n}">Data checks</a></td><td class="t"><ol class="tests">${tests}</ol></td></tr>`;
    }).join('\n');
    return `<div class="tbl-scroll">
<table class="categories" id="table-${i + 3}">
<caption><span class="badge b${b.slot}">${b.id}</span> Table ${i + 3}. ${esc(b.name)}</caption>
<thead><tr><th scope="col">Part and project</th><th scope="col" class="t">Measure and sources</th><th scope="col" class="t">Tests in order</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>
</div>`;
  }).join('\n\n');
}

// ---------- Figure 3: evidence matrix ----------
function matrix() {
  const W = 360, labelW = 150, colW = (W - labelW - 10) / 4, rowH = 24, headH = 22;
  const out = []; let y = 0;
  const sym = (cx, cy, rank) => {
    if (rank === null) return `<line x1="${cx - 6}" y1="${cy}" x2="${cx + 6}" y2="${cy}" class="none"/>`;
    if (rank === 0) return `<circle cx="${cx}" cy="${cy}" r="7" class="ok"/>`;
    if (rank === 1) return `<circle cx="${cx}" cy="${cy}" r="6.5" class="ring"/><path d="M${cx} ${cy - 6.5} A6.5 6.5 0 0 0 ${cx} ${cy + 6.5} Z" class="ok"/>`;
    return `<circle cx="${cx}" cy="${cy}" r="6.5" class="ring"/>`;
  };
  // legend
  const legend = [[0, 'Opened and checked'], [1, 'Opened, partly checked'], [2, 'Could not open'], [null, 'None found']];
  legend.forEach(([r, s], i) => {
    const x = 10 + (i % 2) * 175, ly = 16 + Math.floor(i / 2) * 22;
    out.push(sym(x + 7, ly - 4, r));
    out.push(`<text x="${x + 20}" y="${ly}" font-size="12">${s}</text>`);
  });
  y = 64;
  MATRIX_ROLES.forEach(([, h], i) => out.push(`<text x="${labelW + colW * i + colW / 2}" y="${y}" font-size="12" font-weight="700" text-anchor="middle">${h}</text>`));
  y += 8;
  const descParts = [];
  for (const b of plan.blocks) {
    out.push(`<text x="10" y="${y + 16}" font-size="12" font-weight="700" class="muted">${b.id} · ${esc(b.name)}</text>`);
    y += headH;
    for (const p of plan.parts.filter(q => q.block === b.id)) {
      const rows = sourcesFor(p);
      out.push(`<line x1="10" y1="${y}" x2="${W - 6}" y2="${y}" class="grid"/>`);
      out.push(`<rect x="10" y="${y + 4}" width="5" height="${rowH - 8}" rx="2" class="s${b.slot}"/>`);
      out.push(`<text x="21" y="${y + 16}" font-size="13">${p.n} ${esc(p.short)}</text>`);
      const words = [];
      MATRIX_ROLES.forEach(([role, h], i) => {
        const r = best(rows, role);
        out.push(sym(labelW + colW * i + colW / 2, y + rowH / 2, r));
        words.push(`${h.toLowerCase()} ${r === null ? 'none' : r === 0 ? 'checked' : r === 1 ? 'partly checked' : 'not opened'}`);
      });
      descParts.push(`${p.n} ${p.short}: ${words.join(', ')}`);
      y += rowH;
    }
  }
  const H = y + 6;
  return `<figure id="figure-3">
<div class="fig-scroll narrow-fig" tabindex="0" role="region" aria-label="Figure 3">
<svg class="chart narrow matrix" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="f3-title f3-desc" xmlns="http://www.w3.org/2000/svg">
<title id="f3-title">Which public evidence we could open, by part</title>
<desc id="f3-desc">${esc(descParts.join('. '))}.</desc>
${out.join('\n')}
</svg>
</div>
<figcaption>Figure 3. The best check for each kind of evidence, from the source tests below. Capital is a cost estimate, final is a reported final cost, output is production or generation records and model is a public reference cost model.</figcaption>
</figure>`;
}

// ---------- Source tables ----------
function sourceTables() {
  return plan.parts.map(p => {
    const b = blocks[p.block];
    const rows = sourcesFor(p);
    const usable = rows.filter(r => RANK[r.status] <= 1);
    const other = rows.filter(r => RANK[r.status] > 1);
    const all = checks.filter(r => r.series_part === String(p.n));
    const count = s => all.filter(r => r.status === s).length;
    const tally = `${all.length} checks: ${count('verified')} verified, ${count('partial')} partial, ${all.length - count('verified') - count('partial')} not usable`;
    const body = usable.map(r => `<tr><th scope="row" class="t"><a href="${esc(r.url.trim())}">${t(r.source)}</a><br><span class="small">${t(r.publisher)} · ${KIND[r.kind]}</span></th><td class="t">${esc(ROLE[r.role] || r.role)}</td><td class="t">${t(r.coverage)}</td><td class="t">${t(r.licence)}${/not stated|not checked|unclear|unconfirmed|copyright/i.test(r.licence) ? '. Cite figures, do not republish' : ''}</td><td class="t"><span class="chk ${r.status}">${CHECK[r.status]}</span></td></tr>`).join('\n');
    const otherNote = other.length
      ? `<p class="tnote">Not usable from a script on 17 December 2026 and marked unverified: ${other.map(r => `${t(r.source)} (${CHECK[r.status].toLowerCase()})`).join('; ')}.</p>`
      : '';
    return `<details id="src-${p.n}">
<summary><span class="badge b${b.slot}">${b.id}</span> ${p.n}. ${esc(p.name)}: ${tally}</summary>
<div class="tbl-scroll">
<table class="src">
<caption>Sources tested for part ${p.n}</caption>
<thead><tr><th scope="col" class="t">Source</th><th scope="col" class="t">Gives</th><th scope="col" class="t">Coverage seen</th><th scope="col" class="t">Licence</th><th scope="col" class="t">Check</th></tr></thead>
<tbody>
${body}
</tbody>
</table>
</div>
${otherNote}
</details>`;
  }).join('\n');
}

let html = fs.readFileSync(page, 'utf8');
const put = (name, frag) => {
  const re = new RegExp(`(<!-- gen:${name} -->)[\\s\\S]*?(<!-- /gen:${name} -->)`);
  if (!re.test(html)) throw new Error(`missing marker ${name}`);
  html = html.replace(re, `$1\n${frag}\n$2`);
};
put('map', seriesMap());
put('walk', walkTables());
put('matrix', matrix());
put('sources', sourceTables());
fs.writeFileSync(page, html);
console.log('updated', path.relative(process.cwd(), page));
