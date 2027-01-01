'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const repo = 'https://github.com/vamseeachanta/aceengineer-website';

// Each question selects one result from the tool's first golden case.
// Keep the wording specific to that case, independent of the other examples.
const parts = [
  {
    id: 'well', name: 'Well',
    purpose: 'The well carries reservoir fluids up to valves on the seabed.',
    questions: [
      ['What is the true vertical depth at the last survey station?', 'well_path', 'total_tvd_m', 'm'],
      ['How much oil remains before the well reaches its production limit?', 'decline_and_eur', 'remaining_bbl', 'bbl'],
    ],
  },
  {
    id: 'flowline', name: 'Flowline',
    purpose: 'A pipe on the seabed carries the well stream to the manifold.',
    questions: [
      ['How far does the pipe sink into soft clay during laying?', 'pipe_embedment', 'as_laid_embedment_m', 'm'],
      ['How much longer does the heated pipe get if free to expand?', 'thermal_growth', 'free_growth_mm', 'mm'],
    ],
  },
  {
    id: 'manifold', name: 'Manifold',
    purpose: 'Valves on a common frame direct flow from individual wells into a shared outlet.',
    questions: [
      ['What ultimate vertical load can the foundation mat carry on clay?', 'mudmat_bearing_capacity', 'vertical_capacity_kn', 'kN'],
      ['With moments about both axes, what is the sliding utilisation ratio?', 'mudmat_vhm_capacity', 'sliding_utilisation', ''],
    ],
  },
  {
    id: 'riser', name: 'Riser',
    purpose: 'The riser carries the well stream up to the moving vessel.',
    questions: [
      ['How much steady drag does the current exert per metre of pipe?', 'current_drag', 'drag_n_per_m', 'N/m'],
      ['How many vibration modes show in-line lock-in and need further analysis?', 'riser_viv_screen', 'il_lock_in_count', 'modes'],
    ],
  },
  {
    id: 'mooring', name: 'Mooring &amp; turret',
    purpose: 'Lines connect the turret to seabed anchors while the hull turns around the turret.',
    questions: [
      ['What is the chain tension at the fairlead?', 'mooring_catenary', 'fairlead_tension_kn', 'kN'],
      ['How much elastic energy does a stretched rope store?', 'snapback_energy', 'stored_energy_kj', 'kJ'],
    ],
  },
  {
    id: 'deck', name: 'Process deck',
    purpose: 'Separators split the well stream into oil, gas and water before the oil goes into storage.',
    questions: [
      ['What bore does the sizing tool select for a water line with a velocity limit?', 'line_sizing', 'inner_diameter_m', 'm'],
      ['How much pressure does the seawater system need to overcome losses and elevation?', 'line_pressure_drop', 'total_pressure_drop_kpa', 'kPa'],
    ],
  },
  {
    id: 'hull', name: 'Hull &amp; tanks',
    purpose: 'The hull supports the deck and contains separate tanks for oil and ballast water.',
    questions: [
      ['How much does a partially filled tank reduce metacentric height?', 'slack_tank_free_surface', 'total_gm_loss_m', 'm'],
      ['How far does a box barge list when ballast goes into a starboard tank?', 'ballast_list_trim', 'steps.0.list_deg', '°'],
    ],
  },
  {
    id: 'offloading', name: 'Offloading',
    purpose: 'Pumps send stored oil through a flexible hose to the waiting tanker.',
    questions: [
      ['What is the longest period within the wave height limit?', 'weather_window', 'longest_window_hours', 'h'],
      ['How long does a calm spell last on average in the wave model?', 'hs_persistence', 'tau_calm_mean_days', 'days'],
    ],
  },
  {
    id: 'tanker', name: 'Shuttle tanker',
    purpose: 'The tanker takes on the cargo and carries it from the field to a terminal.',
    questions: [
      ['What is the wetted area of the hull at the specified draft?', 'hull_resistance_holtrop', 'wetted_surface_m2', 'm²'],
      ['How long does the ballast transfer take at constant pump flow?', 'ballast_time', 'time_h', 'h'],
    ],
  },
];

const format = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4 });

function answer(part, [question, name, field, unit], live) {
  const tool = live.get(name);
  let link = 'no tool yet';
  if (tool) {
    const guide = `docs/mcp/tools/${tool.name}.md`;
    const file = `tests/js/fixtures/mcp-golden/${tool.name}.json`;
    const golden = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
    const result = golden.cases[0].outcome.result;
    const value = field.split('.').reduce((item, key) => item?.[key], result);
    if (golden.tool !== tool.name || !Number.isFinite(value) || !fs.existsSync(path.join(root, guide))) {
      throw new Error(`Missing FPSO guide or golden result for ${tool.name}.${field}`);
    }
    link = `<a href="${repo}/blob/main/${guide}" data-cta="tool" data-src="src_web_fpso_${part.id}">${tool.name}</a>
      <strong data-result="${field}">${format.format(value)}${unit && unit !== '°' ? ' ' : ''}${unit}</strong>`;
  } else if (part.issue) {
    link += ` · <a href="${repo}/issues/${part.issue}">Open request</a>`;
  }
  return `<li>${question}<div class="field-answer">${link}</div></li>`;
}

function renderField(tools) {
  const live = new Map(tools.map(tool => [tool.name, tool]));
  return {
    labels: parts.map(({ id, name }, i) =>
      `<a href="#${id}" class="pin pin-${id}"><span>${i + 1}</span>${name}</a>`).join('\n'),
    sections: parts.map((part, i) =>
      `<section id="${part.id}" class="field-part" tabindex="-1">
        <div><h2><span>${i + 1}</span>${part.name}</h2><p>${part.purpose}</p></div>
        <ul>${part.questions.map(q => answer(part, q, live)).join('\n')}</ul>
        <a class="field-back" href="#field">↑ Drawing</a>
      </section>`).join('\n'),
  };
}

module.exports = { renderField };
