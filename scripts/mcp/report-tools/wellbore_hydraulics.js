'use strict';

const { validate } = require('../../../mcp-server/validate');
const { RefusedInput } = require('../../../mcp-server/tools/common');
const { inputSchema, crossCheck } = require('../../../mcp-server/tools/wellbore-hydraulics');

const fields = {
  annular_velocity_ft_min: { type: 'number', minimum: 0 },
  annular_loss_psi: { type: 'number', minimum: 0 },
  ecd_ppg: { type: 'number', exclusiveMinimum: 0 },
  capped_cleaning_velocity_ratio: { type: 'number', minimum: 0, maximum: 1 },
};
const resultSchema = { type: 'object', additionalProperties: false, required: Object.keys(fields), properties: fields };

// Report entries for wellbore_hydraulics (format in README.md).
module.exports = {
  labels: {
    pipe_od_in: ['Pipe outside diameter', 'D_p', 'in'],
    hole_in: ['Hole diameter', 'D_h', 'in'],
    mud_ppg: ['Mud weight', 'MW', 'ppg'],
    flow_gpm: ['Pump flow rate', 'q', 'gal/min'],
    tvd_ft: ['True vertical depth', 'TVD', 'ft'],
    measured_depth_ft: ['Measured depth, flow length', 'MD', 'ft'],
    pv_cp: ['Plastic viscosity', 'PV', 'cP'],
    yp_lbf_100ft2: ['Yield point', 'YP', 'lbf/100 ft²'],
    annular_velocity_ft_min: ['Annular velocity', 'AV', 'ft/min'],
    annular_loss_psi: ['Annular friction loss', 'Δp_a', 'psi'],
    ecd_ppg: ['Equivalent circulating density', 'ECD', 'ppg'],
    capped_cleaning_velocity_ratio: ['Capped ratio to assumed cleaning velocity', 'min(AV / 120, 1)', '-'],
  },
  plot: () => ({
    checked: () => 'Laminar Bingham-plastic annular loss and ECD of one pipe-in-hole annulus',
    still: 'turbulent flow, string bore and bit losses, cuttings load, temperature effects on the mud and the fracture gradient',
    limit: { none: 'No limit is an input: ECD is not compared with a fracture gradient.' },
    sweep: { input: 'flow_gpm', span: [0.5, 1.5], y: 'ecd_ppg' },
  }),
  // Accept the tool's eight inputs, four finite results and the renderer's number formatter.
  answer(i, r, n) {
    const invalid = validate(inputSchema, i) || crossCheck(i) || validate(resultSchema, r);
    if (invalid) throw new RefusedInput(invalid);
    return `ECD is ${n(r.ecd_ppg)} ppg from an annular loss of ${n(r.annular_loss_psi)} psi. `
      + `Annular velocity is ${n(r.annular_velocity_ft_min)} ft/min. The capped ratio to the assumed 120 ft/min cleaning velocity `
      + `is ${n(r.capped_cleaning_velocity_ratio)}. Cuttings transport efficiency is unknown because slip velocity is excluded.`;
  },
};
