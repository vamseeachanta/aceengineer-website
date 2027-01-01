'use strict';

// Design-for-manufacture screen of part features against published Protolabs design-guideline limits for one process.
// Port of digitalmodel.specialized.manufacturing.dfm_check.cad_feature_feasibility_check (#8094, part of
// digitalmodel#8063), with additional stock, texture, rib, boss and milling checks from the linked guidance.

const SOURCES = {
  sheet_metal: 'Protolabs, Sheet Metal Fabrication Design Guidelines, '
    + 'https://www.protolabs.com/services/sheet-metal-fabrication/design-guidelines/',
  draft: 'Protolabs, Draft Angle Guidelines for Injection Molding, '
    + 'https://www.protolabs.com/resources/design-tips/improving-part-moldability-with-draft/',
  wall: 'Protolabs, Injection Molding Wall Thickness Guidelines, https://www.protolabs.com/'
    + 'resources/design-tips/improving-part-design-with-uniform-wall-thickness/',
  machining: 'Protolabs, 6 Ways to Optimize Part Design for CNC Machining, https://www.'
    + 'protolabs.com/resources/design-tips/6-ways-to-optimize-part-design-for-cnc-machining/',
  milling: 'Protolabs, CNC Milling Design Guidelines, '
    + 'https://www.protolabs.com/services/cnc-machining/cnc-milling/design-guidelines/',
};
// Plastic wall thickness chart, inches (Protolabs); compared in mm.
const WALL_RANGE_IN = {
  abs: [0.045, 0.140], acetal: [0.030, 0.120], acrylic: [0.025, 0.500],
  'liquid crystal polymer': [0.030, 0.120], 'long-fiber reinforced': [0.075, 1.000],
  nylon: [0.030, 0.115], polycarbonate: [0.040, 0.150], polyester: [0.025, 0.125],
  polyethylene: [0.030, 0.200], 'polyphenylene sulfide': [0.020, 0.180],
  polypropylene: [0.025, 0.150], polystyrene: [0.035, 0.150],
  polyurethane: [0.080, 0.750],
};
const THIN_STOCK_MM = 0.036 * 25.4;
const DRAFT_MIN_DEG = { none: 0.5, light: 3.0, heavy: 5.0, shutoff: 3.0 };
const FEATURE_TYPES = {
  sheet_metal: ['hole', 'flange', 'notch', 'tab'],
  injection_moulding: ['wall', 'draft', 'rib', 'boss'],
  machining: ['hole', 'wall', 'pocket'],
};
// Fields each feature type needs, as the engine reads them (edge_distance is optional).
const NEEDS = {
  sheet_metal: { hole: ['diameter', 'thickness'], flange: ['length', 'thickness'], notch: ['width', 'length', 'thickness'],
    tab: ['width', 'length', 'thickness'] },
  injection_moulding: { wall: ['thickness'], draft: ['angle_deg'], rib: ['thickness', 'wall_thickness'],
    boss: ['thickness', 'wall_thickness'] },
  machining: { hole: ['depth', 'diameter'], wall: ['thickness'], pocket: ['depth'] },
};

const len = { type: 'number', exclusiveMinimum: 0, maximum: 10000, description: '[mm]' };

const featureSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['type'],
  properties: {
    type: { enum: ['hole', 'flange', 'notch', 'tab', 'wall', 'draft', 'rib', 'boss', 'pocket'] },
    thickness: len,
    diameter: len,
    edge_distance: len,
    length: len,
    width: len,
    depth: len,
    wall_thickness: len,
    angle_deg: { type: 'number', minimum: 0, maximum: 90, description: '[deg]' },
    texture: { enum: Object.keys(DRAFT_MIN_DEG), description: 'Default none' },
    material: { type: 'string', maxLength: 40, pattern: '^[A-Za-z0-9 .-]*$', description: 'Wall plastic' },
  },
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['process', 'features'],
  properties: {
    process: { enum: Object.keys(FEATURE_TYPES) },
    features: { type: 'array', minItems: 1, maxItems: 100, items: featureSchema },
  },
};

function crossCheck(a) {
  const types = FEATURE_TYPES[a.process];
  for (const [i, f] of a.features.entries()) {
    if (!types.includes(f.type)) return `features.${i}.type: must be one of ${types.join(', ')} for ${a.process}`;
    for (const key of NEEDS[a.process][f.type]) {
      if (!(key in f)) return `features.${i}: feature ${i} (${f.type}) needs ${key}`;
    }
  }
  return null;
}

const isClose = (x, y) => x === y || Math.abs(x - y) <= 1e-9 * Math.max(Math.abs(x), Math.abs(y));

function check(out, i, rule, value, limit, kind, severity, source) {
  const breach = kind === 'min' ? value < limit : value > limit;
  if (breach && !isClose(value, limit)) out.push({ feature: i, rule, value, limit, severity, source: SOURCES[source] });
}

function sheetMetal(i, f, stock, out) {
  const t = f.thickness;
  check(out, i, 'stock_thickness_min', t, 0.609, 'min', 'error', 'sheet_metal');
  check(out, i, 'stock_thickness_max', t, 6.35, 'max', 'error', 'sheet_metal');
  if (!isClose(t, stock)) {
    out.push({ feature: i, rule: 'stock_thickness_uniform', value: t, limit: stock, severity: 'error', source: SOURCES.sheet_metal });
  }
  if (f.type === 'hole') {
    check(out, i, 'hole_diameter_min', f.diameter, t, 'min', 'warning', 'sheet_metal');
    if ('edge_distance' in f) {
      const thin = t < THIN_STOCK_MM || isClose(t, THIN_STOCK_MM);
      check(out, i, 'hole_edge_distance_min', f.edge_distance, thin ? 0.062 * 25.4 : 3.175, 'min', 'warning', 'sheet_metal');
    }
  } else if (f.type === 'flange') {
    check(out, i, 'flange_length_min', f.length, 4.0 * t, 'min', 'error', 'sheet_metal');
  } else {
    const floor = f.type === 'notch' ? Math.max(t, 1.016) : Math.max(2.0 * t, 3.200);
    check(out, i, `${f.type}_width_min`, f.width, floor, 'min', 'error', 'sheet_metal');
    check(out, i, `${f.type}_length_max`, f.length, 5.0 * f.width, 'max', 'error', 'sheet_metal');
  }
}

// Python repr of the material as the engine writes it in not_checked (the schema pattern admits no quotes).
const pyRepr = v => (v === undefined ? 'None' : `'${v}'`);

function moulding(i, f, out, skipped) {
  if (f.type === 'wall') {
    const name = (f.material || '').trim().toLowerCase();
    const material = name === 'long-fiber reinforced plastics' ? 'long-fiber reinforced' : name;
    if (!Object.hasOwn(WALL_RANGE_IN, material)) {
      skipped.push(`feature ${i}: no wall range held for ${pyRepr(f.material)}`);
      return;
    }
    const [lo, hi] = WALL_RANGE_IN[material].map(x => 25.4 * x);
    check(out, i, 'wall_thickness_min', f.thickness, lo, 'min', 'warning', 'wall');
    check(out, i, 'wall_thickness_max', f.thickness, hi, 'max', 'warning', 'wall');
  } else if (f.type === 'draft') {
    const texture = f.texture || 'none';
    const severity = texture === 'light' || texture === 'heavy' ? 'error' : 'warning';
    check(out, i, 'draft_angle_min', f.angle_deg, DRAFT_MIN_DEG[texture], 'min', severity, 'draft');
  } else {
    const ratio = f.thickness / f.wall_thickness;
    check(out, i, `${f.type}_ratio_min`, ratio, 0.4, 'min', 'warning', 'wall');
    check(out, i, `${f.type}_ratio_max`, ratio, 0.6, 'max', 'warning', 'wall');
  }
}

function machining(i, f, out) {
  if (f.type === 'hole') {
    check(out, i, 'hole_depth_ratio_max', f.depth / f.diameter, 6.0, 'max', 'warning', 'machining');
    check(out, i, 'hole_depth_max', f.depth, 50.8, 'max', 'warning', 'milling');
  } else if (f.type === 'wall') check(out, i, 'feature_thickness_min', f.thickness, 0.5, 'min', 'warning', 'machining');
  else check(out, i, 'feature_depth_max', f.depth, 51.0, 'max', 'warning', 'machining');
}

function compute(a) {
  const out = [];
  const skipped = [];
  for (const [i, f] of a.features.entries()) {
    if (a.process === 'sheet_metal') sheetMetal(i, f, a.features[0].thickness, out);
    else if (a.process === 'injection_moulding') moulding(i, f, out, skipped);
    else machining(i, f, out);
  }
  const feasible = !out.some(v => v.severity === 'error');
  const warnings = skipped.length ? [`${skipped.length} feature(s) not checked: no rule held (see not_checked)`] : [];
  if (out.some(v => v.rule === 'hole_depth_max')) {
    warnings.push('Hole depth exceeds 50.8 mm per side. Confirm access from both sides or use another process.');
  }
  return {
    result: { process: a.process, feasible, violations: out, violation_count: out.length, not_checked: skipped },
    method: 'Each feature is compared with the published Protolabs design-guideline limit for its process; a value on a '
      + 'limit (relative 1e-9) meets it. Mandatory limits produce errors. Recommendations and practical limits '
      + 'produce warnings. A part is feasible when no error remains.',
    references: Object.values(SOURCES),
    citations: [{
      code_id: 'Protolabs design guidelines', publisher: 'Protolabs', revision: 'linked web pages',
      section: 'sheet metal, injection-moulding draft and wall thickness, CNC machining and milling',
      note: 'Based on digitalmodel specialized.manufacturing.dfm_check (#8094) with additional Protolabs limits.',
    }],
    assumptions: [
      'Lengths in mm and angles in degrees; plastic wall ranges converted from the inch chart at 25.4 mm/in.',
      'One fabricator\'s published guidelines; another shop\'s capabilities may differ.',
    ],
    validity_range: [
      'Not checked: the draft-by-depth table, hole-to-bend distance, corner radii and other fabricators\' rules.',
    ],
    warnings,
  };
}

// Synthetic sheet-metal bracket, 1.5 mm thick: a 1.0 mm hole (below t), a 5 mm flange (below 4t = 6 mm, an error)
// and a 4 mm tab 12 mm long (within 2t floor 3.2 mm and 5 x width).
const EXAMPLE = {
  process: 'sheet_metal',
  features: [
    { type: 'hole', diameter: 1.0, thickness: 1.5, edge_distance: 4.0 },
    { type: 'flange', length: 5.0, thickness: 1.5 },
    { type: 'tab', width: 4.0, length: 12.0, thickness: 1.5 },
  ],
};

module.exports = {
  name: 'cad_feature_feasibility_check',
  title: 'Design-for-manufacture feature check (sheet metal, moulding, machining)',
  description: 'DFM screen of part features against Protolabs guideline limits: rule, limit, severity, source. mm, deg.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.specialized.manufacturing.dfm_check.cad_feature_feasibility_check'],
  source: 'mcp-server/tools/cad-feature-feasibility-check.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Each rule is compared by hand with the limit the tool cites, written into its test without reading the tool or '
        + 'the digitalmodel port: sheet-metal hole diameter >= t, edge distance >= 3.175 mm above 0.9144 mm stock, flange >= 4 t '
        + '(error), tab width >= max(2 t, 3.2 mm); ABS wall 0.045 to 0.140 in; draft >= 3 deg light and 5 deg heavy texture; '
        + 'ribs 0.4 to 0.6 of the wall; machining hole depth <= 6 diameters and pocket depth <= 51 mm. The tool example, worked '
        + 'again in this batch: 1.5 mm sheet, 1.0 mm hole below 1.5 mm (warning), 5 mm flange below 6 mm (error), 4 mm tab at '
        + 'or above 3.2 mm (pass). The Protolabs pages were not reopened in this batch.',
    },
    known_limits: [
      'One fabricator\'s published guidelines: another shop may accept a feature flagged here or refuse one passed here.',
      'Features are entered by the user; no CAD geometry is read, so a feature left out is not checked.',
      'The draft-by-depth table, hole-to-bend distance and corner radii are not checked.',
    ],
  },
  catalog: {
    label: { text: 'design-for-manufacture check', intro: 'screen holes, flanges, walls and drafts against fabricator limits' },
    page: {
      summary: 'Design-for-manufacture screen of sheet-metal, injection-moulding and machining features against the '
        + 'published Protolabs design-guideline limits, with the rule, limit, severity and source of each breach.',
      basis: 'Protolabs design guidelines, as ported by digitalmodel',
      example: 'A sheet-metal bracket 1.5 mm thick has a 1.0 mm hole 4.0 mm from the edge, a 5.0 mm flange and a tab '
        + '4.0 mm wide and 12.0 mm long. Which features breach the fabricator\'s design-guideline limits?',
    },
  },
};
