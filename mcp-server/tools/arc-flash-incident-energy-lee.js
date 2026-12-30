'use strict';

const { below, exceeds } = require('../limits');

// Arc-flash incident energy and boundary by the Ralph Lee method (screening).
// Port of digitalmodel.power.protection.arc_flash.arc_flash_incident_energy_lee (part of digitalmodel#8056), with the
// same order of arithmetic. The engine's last warning ends with the screening notice, which the envelope states once,
// so the port leaves that sentence out. The IEEE 1584-2018 empirical model is not implemented; no PPE category is assigned.
// Two warnings are the tool's own (#648 after-merge read): the in-range warning states voltage eligibility only, and
// a boundary energy other than 1.2 cal/cm2 is named as such, because the NFPA 70E arc flash boundary is at 1.2 cal/cm2.
//
// Accepted domain: each input is a JSON number inside its schema bounds (system_voltage_kv 0.001 to 1000 kV,
// bolted_fault_current_ka 0.001 to 1000 kA, clearing_time_s 0.001 to 10 s, working_distance_mm 1 to 100000 mm,
// boundary_energy_cal_per_cm2 0.01 to 100 cal/cm2, optional). The server checks it with mcp-server/validate.js before
// compute runs: booleans, null, text, arrays, objects, missing required keys, unknown keys and non-finite numbers are
// refused. JSON carries no NaN, NumPy, masked, date, timedelta or complex values.

const LEE_CONSTANT_J = 2.142e6;
const CAL_PER_CM2_IN_J = 4.184;
const IEEE_1584_MIN_KV = 0.208;
const IEEE_1584_MAX_KV = 15.0;
// NFPA 70E arc flash boundary: the distance at which the incident energy equals 1.2 cal/cm2 (5 J/cm2).
const NFPA_70E_BOUNDARY_CAL = 1.2;

const REFERENCES = [
  'R. H. Lee, "The Other Electrical Hazard: Electric Arc Blast Burns", '
    + 'IEEE Trans. Industry Applications IA-18(3), 1982',
  'C. Inshaw and R. A. Wilson, "Arc Flash Hazard Analysis and Mitigation", 2004, '
    + 'eqs (9) and (11): E = 5.12e5 V I_bf t / D^2 [cal/cm2]; D_B at E_B = 1.2 cal/cm2',
  'IEEE 1584-2018: empirical model for 0.208 kV to 15 kV (not implemented here)',
];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['system_voltage_kv', 'bolted_fault_current_ka', 'clearing_time_s', 'working_distance_mm'],
  properties: {
    system_voltage_kv: { type: 'number', minimum: 0.001, maximum: 1000, title: 'L-L [kV]', description: 'System L-L voltage [kV]' },
    bolted_fault_current_ka: { type: 'number', minimum: 0.001, maximum: 1000, title: '3-phase [kA]', description: 'Bolted 3-phase fault current [kA]' },
    clearing_time_s: { type: 'number', minimum: 0.001, maximum: 10, title: 'Arcing [s]', description: 'Arcing (clearing) time [s]' },
    working_distance_mm: { type: 'number', minimum: 1, maximum: 100000, description: 'Arc to person [mm]' },
    boundary_energy_cal_per_cm2: {
      type: 'number', minimum: 0.01, maximum: 100, default: 1.2,
      title: '[cal/cm2], default 1.2',
      description: 'Boundary energy [cal/cm2], default 1.2',
    },
  },
};

function compute(a) {
  const volts = a.system_voltage_kv;
  const boundaryCal = a.boundary_energy_cal_per_cm2 === undefined ? NFPA_70E_BOUNDARY_CAL : a.boundary_energy_cal_per_cm2;
  const numerator = LEE_CONSTANT_J * volts * a.bolted_fault_current_ka * a.clearing_time_s;
  const energyJ = numerator / a.working_distance_mm / a.working_distance_mm;
  const boundaryJ = boundaryCal * CAL_PER_CM2_IN_J;
  const boundaryMm = Math.sqrt(numerator / boundaryJ);
  // digitalmodel: below and above use math.isclose(rel_tol=1e-9), the tolerance of limits.js.
  const isBelow = below(volts, IEEE_1584_MIN_KV);
  const within = !isBelow && !exceeds(volts, IEEE_1584_MAX_KV);

  const warnings = [];
  if (isBelow) {
    warnings.push('system voltage is below the IEEE 1584-2018 empirical range (0.208 kV to 15 kV); '
      + 'the Lee value is reported, and its accuracy at this voltage is not established '
      + 'by this module');
  }
  if (within) {
    warnings.push('system voltage is within the voltage range of the IEEE 1584-2018 empirical model (0.208 kV to 15 kV); '
      + 'whether that model applies also depends on its bolted fault current, electrode gap and working distance ranges, '
      + 'which are not checked here, and the model is not implemented here; the Lee value is reported, and that it is '
      + 'higher than the empirical model is assumed, not shown by a cited comparison');
  }
  if (boundaryCal !== NFPA_70E_BOUNDARY_CAL) {
    warnings.push(`boundary energy is ${boundaryCal} cal/cm2, not the 1.2 cal/cm2 of the NFPA 70E arc flash boundary; `
      + `arc_flash_boundary_mm is the distance at which the incident energy equals ${boundaryCal} cal/cm2, `
      + 'not the arc flash boundary');
  }
  warnings.push('PPE category not established: NFPA 70E assigns categories by its table method, '
    + 'not by incident energy');
  warnings.push('screening value from the caller\'s data; the arcing time is the caller\'s clearing '
    + 'time and no arcing-current reduction is applied; this is not an arc-flash study.');

  return {
    result: {
      incident_energy_j_per_cm2: energyJ,
      incident_energy_cal_per_cm2: energyJ / CAL_PER_CM2_IN_J,
      arc_flash_boundary_mm: boundaryMm,
      boundary_energy_j_per_cm2: boundaryJ,
      // digitalmodel within_ieee_1584_voltage_range: a method-range flag, not a pass or fail verdict.
      in_ieee_1584_voltage_range: within,
      ppe_category: null,
    },
    method: 'Ralph Lee (1982) theoretical method: incident energy E = 2.142e6 V I_bf t / D^2 [J/cm2], with V the system '
      + 'line-to-line voltage [kV], I_bf the three-phase bolted fault current [kA], t the arcing (clearing) time [s] and '
      + 'D the distance from the arc to the person [mm]; in cal/cm2 the constant is 5.12e5 (1 cal = 4.184 J). '
      + 'Distance D_B = sqrt(2.142e6 V I_bf t / E_B) [mm] at the boundary energy E_B, 1.2 cal/cm2 unless given; '
      + 'only at 1.2 cal/cm2 is D_B the NFPA 70E arc flash boundary.',
    references: [...REFERENCES],
    citations: [{
      code_id: 'Inshaw and Wilson 2004', publisher: 'ABB (free library paper)', revision: '2004',
      section: 'C. Inshaw and R. A. Wilson, "Arc Flash Hazard Analysis and Mitigation", eqs (9) and (11)',
      note: 'Lee cal/cm2 form and boundary as ported by digitalmodel power.protection.arc_flash (#8056); no standard values held.',
    }],
    assumptions: [
      "Lee's maximum-power model assumes a three-phase arc in open air. The energy equation uses bolted fault current. "
        + 'Verify clearing time at the applicable arcing current.',
      'The arcing time is the clearing time the caller gives.',
    ],
    validity_range: [
      'Screening of incident energy and boundary by the Lee method; not an arc-flash study and no PPE is selected by it.',
      'From 0.208 kV to 15 kV the voltage is in the IEEE 1584-2018 empirical model range; its current, gap and distance ranges are not checked and the model is not implemented, so the Lee value there is flagged.',
      'Below 0.208 kV the voltage is below the IEEE 1584-2018 range and the accuracy of the Lee value is not established.',
    ],
    warnings,
  };
}

// Hand-worked case of the digitalmodel arc-flash test (part of #8056): 34.5 kV, 20 kA, 0.1 s, 36 in.
const EXAMPLE = { system_voltage_kv: 34.5, bolted_fault_current_ka: 20, clearing_time_s: 0.1, working_distance_mm: 914.4 };

module.exports = {
  name: 'arc_flash_incident_energy_lee',
  listTitle: 'Arc flash',
  title: 'Arc-flash incident energy and boundary (Ralph Lee method)',
  description: 'Lee-method arc-flash incident energy at a working distance, and the boundary, from kV, bolted kA and clearing time. Not IEEE 1584-2018; no PPE category.',
  inputSchema,
  crossCheck: () => null,
  compute,
  portedFrom: ['digitalmodel.power.protection.arc_flash.arc_flash_incident_energy_lee'],
  source: 'mcp-server/tools/arc-flash-incident-energy-lee.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The first golden reference case (the tool example, from the digitalmodel test test_arc_flash_lee_8056.py), worked again in this batch: '
        + 'E = 2.142e6 x 34.5 x 20 x 0.1 / 914.4^2 = 147,798,000 / 836,127.36 = 176.765 J/cm2 (42.248 cal/cm2), boundary '
        + 'sqrt(2.142e6 x 69 / 5.0208) = 5425.60 mm at 1.2 cal/cm2, the tool values. The equation is the Lee closed form in the cal/cm2 form of '
        + 'Inshaw and Wilson (2004), eqs (9) and (11) (review basis of the golden case). No published worked example is pinned.',
    },
    known_limits: [
      'The IEEE 1584-2018 empirical model is not implemented: from 0.208 kV to 15 kV the Lee value is reported, and that it is higher than the empirical model is assumed, not shown.',
      'The arcing time is the clearing time given and no arcing-current reduction is applied, so a protective device that is slower at the reduced arcing current can make the real energy higher.',
      'No PPE category is assigned: NFPA 70E assigns categories by its table method, not by incident energy.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'arc-flash incident energy by the Lee method', intro: 'screen the incident energy and arc-flash boundary above the IEEE 1584 range' },
    page: {
      summary: 'Incident energy in J/cm2 and cal/cm2 at the working distance and the arc-flash boundary at a boundary '
        + 'energy (1.2 cal/cm2 unless given), by the Ralph Lee theoretical method, with a flag when the voltage is in '
        + 'the IEEE 1584-2018 empirical range.',
      basis: 'Ralph Lee (1982) method in the cal/cm2 form of Inshaw and Wilson (2004) eqs (9) and (11), as ported by digitalmodel',
      example: 'A 34.5 kV bus has 20 kA of bolted fault current and the protection clears in 0.1 s. What is the incident '
        + 'energy at 914.4 mm (36 in), and where is the arc-flash boundary?',
    },
  },
};
