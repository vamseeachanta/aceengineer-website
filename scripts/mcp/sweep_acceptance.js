'use strict';

// Which digitalmodel sweep values does this website accept? Used by
// build_sensitivity.py so that a published sensitivity line never names an
// input whose perturbed values this server refuses (PR #485, round 2).
//
// stdin:  [{ tool, case, inputs, perturb: [[path, value], ...] }, ...]
//         inputs is one case of digitalmodel docs/domains/sensitivity/inputs.yaml.
// stdout: [[refusal text or null, ...], ...] in the same order.
// The unperturbed case must be accepted; otherwise the mapping below is wrong
// and the script exits non-zero rather than drop every input.

const { calculate, TOOLS } = require('../../mcp-server/server');

// Fields that the website requires but the synthetic case does not carry.
// They do not change the swept result.
const BASIS = 'Synthetic digitalmodel sensitivity example';
const REQUIRED_HERE = {
  cathodic_protection_anode_design: { component: 'structure' },
  jtube_pull_in: { friction_basis: BASIS, back_tension_basis: BASIS, radial_clearance_basis: BASIS, allowable_basis: BASIS },
};

const clone = value => JSON.parse(JSON.stringify(value));

/** Set a.b[1][0].c in place. */
function setPath(target, path, value) {
  const keys = path.match(/[^.[\]]+/g).map(k => (/^\d+$/.test(k) ? Number(k) : k));
  let node = target;
  for (const key of keys.slice(0, -1)) {
    if (node[key] === undefined || node[key] === null) throw new Error(`No ${path} in the sweep case`);
    node = node[key];
  }
  if (!(keys[keys.length - 1] in node)) throw new Error(`No ${path} in the sweep case`);
  node[keys[keys.length - 1]] = value;
}

/** digitalmodel's input shape to this server's schema. */
function toMcp(tool, inputs) {
  const args = { ...REQUIRED_HERE[tool.name] };
  for (const [key, value] of Object.entries(inputs)) if (value !== null) args[key] = value;
  if (tool.name === 'jtube_pull_in') {
    let previous;
    args.path = args.path.map(segment => {
      const out = { ...segment, kind: segment.kind === 'arc' ? 'bend' : segment.kind };
      if (out.start_inclination_deg === 'previous') out.start_inclination_deg = previous;
      previous = out.kind === 'straight' ? out.inclination_deg : out.end_inclination_deg;
      return out;
    });
  }
  if (tool.name === 'semisub_heave') {
    args.members = args.members.map(({ name, ...member }) => member); // labels only
  }
  if (tool.name === 'semisub_stability') {
    const c = args.columns_m;
    args.columns_m = [c.length, c.width, c.spacing_long, c.spacing_trans, c.top];
    args.pontoon_m = [args.pontoon_m.width, args.pontoon_m.height];
    for (const kind of ['tanks', 'compartments']) {
      args[kind] = (args[kind] || []).map(box => ({ ...box, box_m: box.box_m.flat() }));
    }
  }
  if (args.code_values) {
    const supplied = args.code_values.values;
    const spec = tool.codeValues;
    const ours = spec.ours(args);
    const values = spec.fields.filter(f => !f.when || f.when(args))
      .map(({ field, unit }) => ({ field, unit, value: field in supplied ? supplied[field] : ours[field] }));
    args.code_values = { standard: 'Example', edition: 'A', clause: 'B', values };
  }
  return args;
}

function refusal(tool, inputs) {
  const reply = calculate({ name: tool.name, arguments: toMcp(tool, inputs) }, {});
  return reply.state === 'ok' ? null : reply.result.content[0].text;
}

function check(requests) {
  return requests.map(({ tool: name, case: example, inputs, perturb }) => {
    const tool = TOOLS.find(t => t.name === name);
    if (!tool) throw new Error(`Unknown tool ${name}`);
    const base = refusal(tool, inputs);
    if (base) throw new Error(`${name}/${example}: the unperturbed case is refused: ${base}`);
    return perturb.map(([path, value]) => {
      const changed = clone(inputs);
      setPath(changed, path, value);
      return refusal(tool, changed);
    });
  });
}

if (require.main === module) {
  const input = require('node:fs').readFileSync(0, 'utf8');
  process.stdout.write(JSON.stringify(check(JSON.parse(input))));
}

module.exports = { check, toMcp, setPath };
