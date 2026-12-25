'use strict';

// Supplement to the shared calculation report. Only the pressure containment
// entry requests these comparisons, their references and the pipe description.
const { PUBLISHER_EDITIONS } = require('../../mcp-server/editions');
const api = require('../../mcp-server/tools/pipe-burst');
const { escape } = require('./report-html');
const { number } = require('./report-answer');
const { rerun: run, RerunsStopped } = require('./report-code');

// Past the hosted rerun budget a comparison reads as not established.
function rerun(tool, args) {
  try {
    return run(tool, args);
  } catch (error) {
    if (error instanceof RerunsStopped) return null;
    throw error;
  }
}
const { percent, unknown } = require('./report-sensitivity');

const isoRevision = 'd28bf0239fae441a7765cf08872ff8d55380aed7';
const publisher = PUBLISHER_EDITIONS['API RP 1111'];
const actions = [
  `Check whether other codes apply, including <a href="${escape(publisher.url)}">API RP 1111 ${escape(publisher.edition)}</a>`
    + ' and <a href="https://www.iso.org/standard/61251.html">ISO 13623:2017</a>.',
  'Confirm the regulator’s requirements for the pipeline location, including pressure limits and testing.',
];

function sources(revision) {
  return [
    ['scripts/mcp/report-containment.js', revision('scripts/mcp/report-containment.js')],
    ['API comparison module', api.source + ' ' + revision(api.source)],
    ['ISO comparison source', 'digitalmodel.structural.analysis.wall_thickness_codes.iso_13623 at ' + isoRevision],
  ];
}

function context({ inputs: i, result }, yieldGrade) {
  const grade = yieldGrade ? `API 5L ${yieldGrade} by SMYS` : 'grade unconfirmed';
  const pipe = `${number(i.outside_diameter_m * 1000)} mm OD × ${number(i.wall_thickness_m * 1000)} mm wall, ${grade}`;
  const design = i.design_pressure_mpa == null ? '' : `, design pressure ${number(i.design_pressure_mpa)} MPa`;
  const base = `Base case MAOP ${number(result.maop_mpa)} MPa${design}, ${i.safety_class} safety class`;
  return {
    subject: pipe, base, id: 'maop-title',
    note: `These curves are specific to this pipe. The base case uses the supplied strengths of ${number(i.smys_mpa)} MPa (SMYS) and ${number(i.smts_mpa)} MPa (SMTS). Each run changes one input at a time.`,
  };
}

function extraNotes(e, tool) {
  const notes = [];
  if (!e.inputs.code_values) {
    const alternatives = tool.inputSchema.properties.safety_class.enum.filter(sc => sc !== e.inputs.safety_class);
    const cases = alternatives.map(sc => {
      const m = rerun(tool, { ...e.inputs, safety_class: sc })?.maop_mpa;
      return m ? `${sc} ${number(m, true)} MPa (${percent(100 * (m / e.result.maop_mpa - 1))}%)` : sc + ' ' + unknown;
    });
    notes.push('Separate safety class runs give ' + cases.join(' and ') + '.');
  }
  if (e.inputs.temperature_derating_mpa == null) notes.push('The default temperature reduction is zero.');
  if (e.inputs.design_pressure_mpa != null) notes.push('Design pressure changes the pressure ratio but leaves MAOP unchanged.');
  return notes;
}

// Port of digitalmodel.structural.analysis.wall_thickness_codes.iso_13623
// Iso13623Strategy._check_pressure_containment at isoRevision.
// Its seamless, normal-class case uses PipeGeometry.t2, not the DNV minimum wall.
function isoPressure(i) {
  if (i.safety_class !== 'normal' || i.temperature_derating_mpa) return null;
  const t2 = i.wall_thickness_m - (i.corrosion_allowance_m || 0);
  return 2 * t2 * i.smys_mpa / (i.outside_diameter_m * 1.39);
}

function codeSensitivity(e, problem) {
  const { inputs: i, result: r } = e;
  const { outside_diameter_m, smys_mpa, smts_mpa } = i;
  const burst = problem || i.temperature_derating_mpa ? null : rerun(api, {
    outside_diameter_m, wall_thickness_m: r.t1_m, smys_mpa, smts_mpa,
  })?.burst_pressure_mpa;
  const iso = problem ? null : isoPressure(i);
  const pressure = v => Number.isFinite(v) ? number(v, true) + ' MPa' : unknown;
  const change = (v, base) => Number.isFinite(v) ? percent((v / base - 1) * 100) + '%' : unknown;
  return `<h3>Code sensitivity</h3>
<table class="codes"><thead><tr><th>Method</th><th>Burst</th><th>Design limit</th><th>Change from saved case</th></tr></thead>
<tbody><tr><th>${i.code_values ? 'Supplied factors' : 'DNV-OS-F101 (2013)'}</th><td>${pressure(r.burst_resistance_mpa)}</td><td>${pressure(r.maop_mpa)} MAOP</td><td>Saved case</td></tr>
<tr><th>API RP 1111 (2009)</th><td>${pressure(burst)}</td><td>${unknown}</td><td>Burst ${change(burst, r.burst_resistance_mpa)}</td></tr>
<tr><th>ISO 13623</th><td>${unknown}</td><td>${pressure(iso)}</td><td>Design limit ${change(iso, r.maop_mpa)}</td></tr></tbody></table>
<p class="source-note">The API burst tool uses the same minimum wall and strengths. No burst design factor was supplied.
The ISO 13623 comparison assumes seamless pipe in normal safety class and uses the corroded wall without a tolerance deduction. ISO edition not established.
Neither comparison covers temperature derating. These scenarios do not set the governing limit.</p>
<h3>Regulatory setting</h3><p>Regulatory pressure limit for this case</p><ul><li>US: not established</li><li>Canada: not established</li></ul>`;
}

module.exports = { context, extraNotes, codeSensitivity, actions, sources };
