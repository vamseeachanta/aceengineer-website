'use strict';

// Report entries for ballast_list_trim (format in README.md).
module.exports = {
  labels: {
    hydrostatics: ['Hydrostatics with the tank set empty', '—', '—'],
    fill_fractions: ['Fill steps', 'f', '1'],
    tank: ['Tank', '—', '—'],
    km_t_m: ['Transverse metacentre above keel', 'KM_T', 'm'],
    lcf_m: ['Centre of flotation from the aft perpendicular', 'LCF', 'm'],
    mct_t_m_per_m: ['Moment to change trim 1 m', 'MCT', 't m/m'],
    tonnes_per_m_immersion: ['Tonnes per metre immersion', 'TPM', 't/m'],
    lbp_m: ['Length between perpendiculars', 'L', 'm'],
    capacity_m3: ['Tank capacity', 'V_tank', 'm³'],
    density_t_m3: ['Tank liquid density', 'ρ', 't/m³'],
    cx_m: ['Tank centroid from the aft perpendicular', 'x', 'm'],
    cy_m: ['Tank centroid off the centreline, + starboard', 'y', 'm'],
    cz_m: ['Tank centroid above keel', 'z', 'm'],
    i_t_m4: ['Free-surface second moment, transverse', 'i_T', 'm⁴'],
    i_l_m4: ['Free-surface second moment, longitudinal', 'i_L', 'm⁴'],
    ballast_mass_t: ['Ballast taken on', 'w', 't'],
    gm_t_m: ['Transverse metacentric height, free-surface corrected', 'GM', 'm'],
    mct_effective_t_m_per_m: ['Moment to change trim 1 m, free-surface reduced', 'MCT_eff', 't m/m'],
    sinkage_m: ['Parallel sinkage', 's', 'm'],
    trim_change_m: ['Trim change, + by the stern', 'Δt', 'm'],
    trim_status: ['Trim status', '—', '—'],
    draft_change_aft_m: ['Draft change aft', 'ΔT_A', 'm'],
    draft_change_fwd_m: ['Draft change forward', 'ΔT_F', 'm'],
    list_deg: ['List, + to starboard', 'φ', '°'],
    list_status: ['List status', '—', '—'],
  },
  plot: () => ({
    checked: () => 'List and trim at each fill step of the tank set',
    still: 'large weights and angles, deck-edge immersion, the hydrostatics at the new draft, centroid shift with fill '
      + 'level and the loading-manual limits',
    limit: { none: 'No limit is an input: the tool returns list and trim, not a verdict.' },
    sweep: { none: 'The inputs are a hydrostatic set and a list of tanks; the result is already given at each fill step.' },
  }),
  answer: (i, r, n) => {
    const s = r.steps[r.steps.length - 1];
    const list = s.list_deg === null ? 'list not established' : `list ${n(s.list_deg)}° (+ to starboard)`;
    const trim = s.trim_change_m === null ? 'trim not established' : `trim change ${n(s.trim_change_m)} m (+ by the stern)`;
    return `At fill ${n(s.fill_fraction)}, ${n(s.ballast_mass_t)} t of ballast gives ${list} and ${trim}.`;
  },
};
