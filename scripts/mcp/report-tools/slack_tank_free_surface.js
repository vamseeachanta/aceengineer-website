'use strict';

// Report entries for slack_tank_free_surface (format in README.md).
module.exports = {
  labels: {
    displacement_t: ['Displacement', 'M', 't'],
    displaced_volume_m3: ['Displaced volume', 'V', 'm3'],
    water_density_t_m3: ['Water density', 'rho_w', 't/m3'],
    solid_gm_m: ['Solid metacentric height', 'GM_solid', 'm'],
    km_m: ['Height of the metacentre above the keel', 'KM', 'm'],
    kg_m: ['Centre of gravity above keel', 'KG', 'm'],
    total_gm_loss_m: ['Loss of GM to free surface, all tanks', 'FSC', 'm'],
    effective_gm_m: ['Effective metacentric height', 'GM_eff', 'm'],
    gm_effective_positive: ['Effective GM above zero', '—', '—'],
    ranking: ['Tanks by loss, largest first', '—', '—'],
    breadth_m: ['Tank breadth, across the ship', 'B', 'm'],
    liquid_density_t_m3: ['Liquid density', 'rho', 't/m3'],
    fill_state: ['Filling', '—', '—'],
    gm_loss_m: ['Loss of GM to free surface', 'FSC', 'm'],
    options: ['Remedies', '—', '—'],
    pressed_full: ['Tank pressed full', '—', '—'],
    emptied: ['Tank emptied', '—', '—'],
    one_more_lengthwise_bulkhead: ['One more lengthwise bulkhead', '—', '—'],
    gm_regained_m: ['Free-surface correction removed at fixed solid GM and displacement', 'dFSC', 'm'],
    arrangement: ['Arrangement', '—', '—'],
    heel_deg: ['Heel angle, large-angle mode', 'phi', 'deg'],
    fill_height_m: ['Liquid depth, upright', 'h', 'm'],
    at_heel: ['At the heel angle', '—', '—'],
    heeling_moment_t_m: ['Heeling moment of the shifted liquid', 'M_fs', 't m'],
    gz_reduction_m: ['Reduction of GZ', 'dGZ', 'm'],
    touches_top: ['Liquid touches the tank top', '—', '—'],
    uncovers_bottom: ['Liquid uncovers the tank bottom', '—', '—'],
    total_gz_reduction_m: ['Reduction of GZ, all tanks', 'dGZ', 'm'],
  },
  plot: () => ({
    checked: () => 'Loss of GM to the free surface of slack tanks',
    still: 'tanks that are not rectangular boxes, sloshing and the GZ curve against the applicable criteria; with '
      + 'heel_deg the heeling moment at that one angle only',
    limit: { none: 'No limit is an input: the effective GM is compared with zero only.' },
    sweep: { none: 'The inputs are a list of tanks, so no single input is swept.' },
  }),
  answer: (i, r, n) => `The slack tanks take ${n(r.total_gm_loss_m)} m of GM; the effective GM is `
    + `${n(r.effective_gm_m)} m${r.gm_effective_positive ? '' : ', zero or negative'}. The largest loss is in `
    + `${r.ranking[0]}.`,
};
