/**
 * write_report: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * The step results come from live calls of other Deckhand tools in the same server, never from this tool.
 */
const { server, TOOLS, NOTICE } = require('./mcp-tools/_helpers');
const { renderReport } = require('../../scripts/mcp-report');
const { neededFields } = require('../../mcp-server/code-values');
const { calculate } = require('../../mcp-server/server');
const { resultDigest, sha256Of } = require('../../mcp-server/digest');

const toolNamed = name => TOOLS.find(t => t.name === name);

describe('write_report', () => {
  const { call } = server();
  const envelopeOf = (name, changes = {}) => {
    const reply = server().call(name, { ...toolNamed(name).example, ...changes });
    expect(reply.isError).toBe(false);
    return reply.structuredContent;
  };
  const report = args => call('write_report', args);

  test('a report from two earlier results puts the answer first and has every section', () => {
    const hole = envelopeOf('hole_stress_concentration');
    const weld = envelopeOf('weld_preheat');
    const reply = report({ title: 'Plate and weld screen', project: 'Example 1', results: [hole, weld] });
    expect(reply.isError).toBe(false);
    const { result } = reply.structuredContent;
    expect(result.steps).toBe(2);
    const md = result.markdown;
    const headings = md.split('\n').filter(line => /^#{1,2} /.test(line));
    expect(headings).toEqual([
      '# Plate and weld screen',
      '## Answer',
      '## Inputs',
      '## Step 1: hole_stress_concentration',
      '## Step 2: weld_preheat',
      '## Assumptions and validity range',
      '## Review',
      '## Continual improvement',
    ]);
    expect(md).toContain('Project: Example 1');
    // Inputs as read, with the unit of the field in the source tool.
    expect(md).toContain('| 1 | remote_stress_mpa | 100 | MPa |');
    expect(md).toContain(`kt | ${Number(hole.result.kt.toPrecision(6))}`);
    expect(md).toContain(NOTICE);
    for (const ref of hole.method.references) expect(md).toContain(ref);
    // The review block stays blank.
    expect(md).toMatch(/\| Reviewer \|\s+\|/);
    expect(md).toMatch(/\| Decision \|\s+\|/);
  });

  const headline = result => result.markdown.split('\n## Answer\n')[1].split('\n## Inputs\n')[0];

  test('the answer includes nested pass and fail statuses even when the only utilisation is low', () => {
    const cover = envelopeOf('buried_pipe_cover_screen', { required_download_n_per_m: 10000 });
    // The sand above the springline excludes the upper half of the pipe. Rock covers the full width.
    const sandArea = 0.5 * (0.8 - 0.25) - Math.PI * 0.25 ** 2 / 2;
    // The example gives the submerged weight at SG 2.2 to one decimal place.
    const submerged = (2.2 - 1) * 1025 * 9.80665 * Math.PI * 0.25 ** 2;
    const available = Number(submerged.toFixed(1)) + 9000 * sandArea + 11000 * 0.5 * 1;
    expect(cover.result.download.available_n_per_m).toBeCloseTo(available, 9);
    expect(cover.result.download.margin_n_per_m).toBeCloseTo(available - 10000, 9);
    const { result } = report({ results: [cover] }).structuredContent;
    for (const answer of [headline(result), result.html.split('<h2>Answer</h2>')[1].split('<h2>Inputs</h2>')[0]]) {
      expect(answer).toContain('download.status = fail (FAIL)');
      expect(answer).toContain('Overall: FAIL');
      expect(answer).toContain('liquefied_backfill.f109_status = pass');
      expect(answer).toContain('liquefied_backfill.status = pass');
      expect(answer).toContain('vertical_stability_in_water.status = pass');
      expect(answer).not.toMatch(/sinking.status|berm.status|Every reported utilisation/);
    }
  });

  test('both answers use the supplied package limits and leave missing limits undecided', () => {
    const warpage = 'package_warpage_screen';
    const thermal = 'package_thermal_resistance_stack';
    // The two layers and sink give 0.05 + 0.10 + 0.50 K/W. At 150 W, Tj = 25 + 150 × 0.65.
    const hot = envelopeOf(thermal, { die_power_w: 150 });
    expect(hot.result.junction_temp_c).toBe(122.5);
    expect(hot.result.margin_k).toBe(-17.5);
    const atLimit = envelopeOf(thermal, { die_power_w: 150, tj_limit_c: 122.5 });
    const cool = envelopeOf(warpage, { reflow_delta_t_c: 60, warpage_limit_um: 500 });
    const bowed = envelopeOf(warpage, { warpage_limit_um: 500 });
    for (const [step, field, decision] of [
      [hot, 'status', 'exceeds limit'], [atLimit, 'status', 'within limit'],
      [bowed, 'limit.status', 'exceeds limit'], [cool, 'limit.status', 'within limit'],
    ]) {
      const { result } = report({ results: [step] }).structuredContent;
      for (const answer of [headline(result), result.html.split('<h2>Answer</h2>')[1].split('<h2>Inputs</h2>')[0]]) {
        expect(answer).toContain(`${field} = ${decision}`);
        expect(answer.includes('Overall: FAIL')).toBe(decision === 'exceeds limit');
      }
    }
    const noLimit = report({ results: [envelopeOf(warpage)] }).structuredContent.result;
    expect(headline(noLimit)).toContain('No step reports');
  });

  test('compact print keeps each failed package check, its value, limit and warning', () => {
    const warpage = [60, 80, 100, 120, 140, 160, 180, 200].map(delta =>
      envelopeOf('package_warpage_screen', { reflow_delta_t_c: delta, warpage_limit_um: 500 }));
    const hot = envelopeOf('package_thermal_resistance_stack', { die_power_w: 150 });
    for (const results of [warpage, Array(8).fill(hot)]) {
      const { result } = report({ results }).structuredContent;
      const count = results === warpage ? 7 : 8;
      for (const answer of [headline(result), result.html.split('<h2>Answer</h2>')[1].split('<h2>Inputs</h2>')[0]]) {
        expect(answer).toContain('Overall: FAIL');
        expect(answer.match(/status = exceeds limit \(FAIL\)/g)).toHaveLength(count);
      }
      const print = result.html.split('<section class="print">')[1].split('</section>')[0];
      const rows = print.split('<h3>Step ').slice(1);
      expect(rows).toHaveLength(8);
      rows.forEach((row, i) => {
        if (results === warpage) {
          // Equal layers, 1 mm total thickness. Sagitta over the 50 mm substrate diagonal.
          const radius = 0.001 / (1.5 * 14e-6 * warpage[i].inputs.reflow_delta_t_c);
          const bow = (radius - Math.sqrt(radius ** 2 - 0.025 ** 2)) * 1e6;
          expect(warpage[i].result.limit.governing_warpage_um).toBeCloseTo(bow, 8);
          if (bow <= 500) return;
          expect(row).toContain('limit.status = exceeds limit');
          expect(row).toContain(`limit.governing_warpage_um = ${Number(bow.toPrecision(6))}`);
          expect(row).toContain('limit.limit_um = 500');
        } else {
          expect(row).toContain('status = exceeds limit');
          expect(row).toContain('junction_temp_c = 122.5');
          expect(row).toContain('tj_limit_c = 105');
          expect(row).toContain('margin_k = -17.5');
        }
        expect(row).toContain(results[i].warnings.find(w => w.includes('exceeds the limit')));
      });
    }
  });

  test('print keeps every failed check in both a single step and a crowded summary', () => {
    const cover = envelopeOf('buried_pipe_cover_screen', { required_download_n_per_m: 10000 });
    const light = envelopeOf('buried_pipe_cover_screen', {
      required_download_n_per_m: 10000, pipe_specific_gravity: 1, pipe_submerged_weight_n_per_m: 0,
    });
    for (const results of [[cover], Array(8).fill(light)]) {
      const { html } = report({ results }).structuredContent.result;
      const print = html.split('<section class="print">')[1].split('</section>')[0];
      const rows = print.split('<th>Results</th><td>').slice(1).map(row => row.split('</td>')[0]);
      expect(rows).toHaveLength(results.length);
      for (const row of rows) {
        expect(row).toContain('download.status = fail');
        if (results.length > 1) {
          expect(row).toContain('liquefied_backfill.f109_status = fail');
          expect(row).toContain('liquefied_backfill.status = fail');
          expect(row).toContain('vertical_stability_in_water.status = fail');
        }
      }
    }
  });

  test.each([
    // 40 + 45 + 50 + 60 = 195 MW; without the 60 MW unit 135 MW serves 170 MW, a 35 MW shortfall.
    ['generation_capacity_reliability', { unit_ratings_mw: [40, 45, 50, 60], forced_outage_rates: [0.02, 0.02, 0.02, 0.02], load_mw: 170, n_plus_k: 1 },
      'n_plus_k.passes', r => expect(r.n_plus_k.margin_mw).toBeCloseTo(135 - 170, 9)],
    // 26,834.88 A available against a 25,000 A rating: 1,834.88 A over.
    ['fault_current_point_to_point', { equipment_rating_a: 25000 }, 'rating_satisfied',
      r => expect(r.rating_margin_a).toBeCloseTo(25000 - r.fault_current_a, 9)],
    // Three serviceable 600 kW units against N = 2 and k = 2 needs four.
    ['power_path_availability', { n_plus_k: 2 }, 'meets_n_plus_k', r => expect(r.units_required_n).toBe(2)],
    // Worst-case gap 0.5 - 0.5 = 0 lies below a 0.1 lower limit.
    ['tolerance_stackup_1d', { lower_spec: 0.1 }, 'worst_case.within_spec', r => expect(r.worst_case.min).toBeCloseTo(0, 12)],
  ])('a false Boolean decision of %s fails the answer and stays in print', (name, changes, field, check) => {
    const failing = envelopeOf(name, changes);
    check(failing.result);
    for (const results of [[failing], Array(8).fill(failing)]) {
      const { html, markdown } = report({ results }).structuredContent.result;
      const answers = [markdown.split('## Answer')[1].split('## Inputs')[0], html.split('<h2>Answer</h2>')[1].split('<h2>Inputs</h2>')[0]];
      for (const answer of answers) {
        expect(answer).toContain('Overall: FAIL');
        expect(answer).toContain(`${field} = false (FAIL)`);
        expect(answer).not.toContain('No step reports');
      }
      // A short report prints in full, so its results table carries the decision on paper.
      if (!html.includes('<section class="print">')) {
        expect(html).toContain(`<td>${field}</td><td>false</td>`);
        continue;
      }
      const print = html.split('<section class="print">')[1].split('</section>')[0];
      const rows = print.split('<th>Results</th><td>').slice(1).map(row => row.split('</td>')[0]);
      expect(rows).toHaveLength(results.length);
      for (const row of rows) expect(row).toContain(`${field} = false`);
    }
  });

  test('a failed power or cooling maintainability decision fails the answer and stays in print with its shortfall', () => {
    const printRows = html => html.split('<section class="print">')[1].split('</section>')[0]
      .split('<th>Results</th><td>').slice(1).map(row => row.split('</td>')[0]);
    const answerHtml = html => html.split('<h2>Answer</h2>')[1].split('<h2>Inputs</h2>')[0];
    // 2N on two 1000 kW paths: losing one path leaves 1000 kW, so the shortfall is load - 1000.
    const power = [900, 1000, 1250, 1500].map(load => envelopeOf('critical_power_capacity_screen', {
      design_it_load_kw: load, topology: '2N', path_ratings_kw: [1000, 1000], derating_factors: undefined,
    }));
    expect(power.map(p => p.result.utilisation)).toEqual([0.45, 0.5, 0.625, 0.75]);
    expect(power.map(p => p.result.worst_single_failure.shortfall_kw)).toEqual([0, 0, 250, 500]);
    expect(power.map(p => p.result.concurrently_maintainable)).toEqual([true, true, false, false]);
    for (const results of [power, Array(8).fill(power[3])]) {
      const { markdown, html } = report({ results }).structuredContent.result;
      for (const answer of [headline({ markdown }), answerHtml(html)]) {
        expect(answer).toContain('Overall: FAIL');
        expect(answer).toContain('concurrently_maintainable = false (FAIL)');
        expect(answer).not.toContain('Every reported utilisation');
      }
      const rows = printRows(html);
      expect(rows).toHaveLength(results.length);
      results.forEach((p, i) => {
        if (p.result.concurrently_maintainable) return;
        expect(rows[i]).toContain('concurrently_maintainable = false');
        expect(rows[i]).toContain(`worst_single_failure.shortfall_kw = ${p.result.worst_single_failure.shortfall_kw}`);
      });
    }
    const passing = headline(report({ results: power.slice(0, 2) }).structuredContent.result);
    expect(passing).toContain('concurrently_maintainable = true (PASS)');
    expect(passing).not.toContain('FAIL');

    // The example's N+1 chillers are maintainable; a single header is not, so the plant fails.
    const cooling = envelopeOf('cooling_redundancy_screen', { header: 'single' });
    expect(cooling.result.subsystems[0].concurrently_maintainable).toBe(true);
    expect(cooling.result.concurrently_maintainable).toBe(false);
    for (const results of [[cooling], Array(8).fill(cooling)]) {
      const { markdown, html } = report({ results }).structuredContent.result;
      for (const answer of [headline({ markdown }), answerHtml(html)]) {
        expect(answer).toContain('Overall: FAIL');
        expect(answer).toContain('cooling_redundancy_screen): concurrently_maintainable = false (FAIL)');
        // The comparison alternatives (N, 2N and so on) are not the supplied configuration.
        expect(answer).not.toContain('comparison');
      }
      for (const row of printRows(html)) {
        expect(row).toContain('concurrently_maintainable = false');
        expect(row).toContain('header = single');
        expect(row).toContain('subsystems[0].concurrently_maintainable = true');
      }
    }
    const looped = headline(report({ results: [envelopeOf('cooling_redundancy_screen')] }).structuredContent.result);
    expect(looped).toContain('concurrently_maintainable = true (PASS)');
    expect(looped).not.toContain('FAIL');
  });

  test('true Boolean decisions pass, an unassessed rating stays undecided, and an infeasible part fails', () => {
    const answerOf = env => headline(report({ results: [env] }).structuredContent.result);
    expect(answerOf(envelopeOf('generation_capacity_reliability', { load_mw: 50 }))).toContain('n_plus_k.passes = true (PASS)');
    expect(answerOf(envelopeOf('power_path_availability'))).toContain('meets_n_plus_k = true (PASS)');
    expect(answerOf(envelopeOf('tolerance_stackup_1d'))).toContain('worst_case.within_spec = true (PASS)');
    expect(answerOf(envelopeOf('semisub_stability'))).toContain('ballast.sufficient_with_one_unavailable = true (PASS)');
    expect(answerOf(envelopeOf('slack_tank_free_surface'))).toContain('gm_effective_positive = true (PASS)');
    expect(answerOf(envelopeOf('fault_current_point_to_point'))).toContain('rating_satisfied = null (not assessed)');
    const cad = answerOf(envelopeOf('cad_feature_feasibility_check'));
    expect(cad).toContain('feasible = false (FAIL)');
    expect(cad).toContain('Overall: FAIL');
  });

  test('a riser sensitivity failure stays visible without overriding the supplied cut-off', () => {
    const riser = envelopeOf('riser_viv_screen', {
      hydro_diameter_m: undefined, length_m: 2000, tension_kn: 8000, n_modes: 120, power_in: 0.3,
      current_profile: [{ depth_m: 0, speed_m_s: 1.4 }, { depth_m: 400, speed_m_s: 0.6 }, { depth_m: 2000, speed_m_s: 0.2 }],
    });
    const { result } = report({ results: [riser] }).structuredContent;
    for (const answer of [headline(result), result.html.split('<h2>Answer</h2>')[1].split('<h2>Inputs</h2>')[0]]) {
      expect(answer).toContain('screening_pass_fail = escalate');
      expect(answer).toContain('long_riser_pass_fail = pass');
      expect(answer).toContain('long_riser_pass_fail_at_5_percent = fail');
      expect(answer).toContain('long_riser_pass_fail_at_20_percent = escalate');
      expect(answer).not.toContain('Overall: FAIL');
    }
    const failed = envelopeOf('stability_weight');
    expect(headline(report({ results: [riser, failed] }).structuredContent.result)).toContain('Overall: FAIL');
  });

  test('laminar friction uses Hagen-Poiseuille alone and only non-laminar flow compares factors', () => {
    const pipe = envelopeOf('line_pressure_drop', { flow_m3_h: 1 });
    const re = 4 / (3600 * Math.PI * 0.2 * 1.05e-6);
    expect(pipe.result.reynolds).toBeCloseTo(re, 9);
    expect(pipe.result.friction_factor).toBeCloseTo(64 / re, 12);
    expect(pipe.result.swamee_jain_spread_percent).toBeNull();
    const { result } = report({ results: [pipe] }).structuredContent;
    const comparison = 'Friction factor spread between Swamee-Jain and Colebrook-White';
    for (const text of [result.markdown, result.html]) {
      expect(text).not.toContain(comparison);
      expect(text).toContain('Laminar friction factor (Hagen-Poiseuille)');
      expect(text).toContain('No independent friction factor comparison');
    }
    const compact = report({ results: Array(8).fill(pipe) }).structuredContent.result.html;
    expect(compact.split('<section class="print">')[1]).toContain('Laminar friction factor (Hagen-Poiseuille)');
    for (const flow of [2, 360]) {
      const other = envelopeOf('line_pressure_drop', { flow_m3_h: flow });
      const { markdown, html } = report({ results: [other] }).structuredContent.result;
      for (const text of [markdown, html]) expect(text).toContain(comparison);
    }
  });

  test('the supplied fatigue curve decides the answer even when the reference passes', () => {
    const { codeValues, example } = toolNamed('sn_fatigue_life');
    const values = { ...codeValues.ours(example), log10_a1: 11.2, log10_a2: 14 };
    const fatigue = envelopeOf('sn_fatigue_life', { code_values: {
      standard: 'Example', edition: 'Test', clause: 'A',
      values: neededFields(codeValues, example).map(({ field, unit }) => ({ field, unit, value: values[field] })),
    } });
    // 25 years at 10,000 cycles/year, stress above both knees.
    const damage = intercept => 25 * 10000 * 90 ** 3 / 10 ** intercept;
    expect(fatigue.result.with_supplied_values.miner_damage_over_design_life).toBeCloseTo(damage(11.2), 10);
    expect(fatigue.result.with_our_values.miner_damage_over_design_life).toBeCloseTo(damage(11.855), 10);
    const { result } = report({ results: [fatigue] }).structuredContent;
    expect(headline(result)).toContain('with_supplied_values.pass_fail = FAIL');
    expect(headline(result)).not.toContain('PASS');
    expect(result.html.split('<h2>Answer</h2>')[1].split('<h2>Inputs</h2>')[0]).not.toContain('PASS');
    const compact = report({ results: Array(8).fill(fatigue) }).structuredContent.result.html;
    const print = compact.split('<section class="print">')[1];
    expect(print.match(/pass_fail = FAIL/g) || []).toHaveLength(8);
  });

  test('a true exceedance flag is a failed check even without a utilisation', () => {
    const buckle = envelopeOf('propagating_buckle');
    const transition = 24 * 448.16 * (0.0127 / 0.32385) ** 2.4 * 1e6 / (1025 * 9.81);
    expect(buckle.result.arrestor_water_depth_limit_m).toBeCloseTo(0.8 * transition, 8);
    const answer = headline(report({ results: [buckle] }).structuredContent.result);
    expect(answer).toContain('depth_exceeds_arrestor_limit = true (FAIL)');
    expect(answer).toContain('depth_exceeds_transition = true (FAIL)');
  });

  test('a withheld decision cannot become a pass through a small ratio', () => {
    const slow = envelopeOf('berthing_energy', { approach_speed_m_s: 0.005 });
    expect(slow.result.adequate).toBeNull();
    const answer = headline(report({ results: [slow] }).structuredContent.result);
    expect(answer).toContain('adequate = null (CHECK_UNITS)');
    expect(answer).toMatch(/withheld/i);
    expect(answer).not.toMatch(/within capacity|Overall: PASS/);
  });

  test('the inclusive capacity limit allows roundoff but still counts a real overload', () => {
    const inputs = { displacement_t: 10000, approach_speed_m_s: 0.1, fender_rated_energy_kj: 52.5 };
    // 0.5 × 10,000 × 0.1² × 1.5 × 0.7 = 52.5 kJ.
    const exact = envelopeOf('berthing_energy', inputs);
    const over = envelopeOf('berthing_energy', { ...inputs, fender_rated_energy_kj: 52.5 / 1.000001 });
    expect(exact.result.adequate).toBe(true);
    expect(headline(report({ results: [exact] }).structuredContent.result)).toContain('at or below 1.0');
    expect(headline(report({ results: [exact, over] }).structuredContent.result)).toContain('1 reported utilisation(s) exceed');
  });

  test('the largest utilisation is separate from the governing weight requirement', () => {
    const berth = envelopeOf('berthing_energy');
    const stability = envelopeOf('stability_weight');
    const { result } = report({ results: [berth, stability] }).structuredContent;
    expect(result.governing).toMatchObject({ step: 2, check: 'absolute_lateral' });
    expect(result.maximum_utilisation).toMatchObject({ step: 2, field: 'lateral_utilisation', utilisation: 312.5 / 300 });
    expect(headline(result)).toContain('Maximum utilisation: lateral_utilisation = 1.04167');
    expect(headline(result)).toContain('1 reported utilisation(s) exceed 1.0');
  });

  test('uplift governs despite a higher slip ratio', () => {
    const uplift = envelopeOf('stability_weight', {
      horizontal_peak_n_per_m: 100, lift_peak_n_per_m: 200,
      passive_resistance_n_per_m: 130, passive_resistance_basis: 'prior_loading',
    });
    // Lateral weight (1.25 × (100 + 0.5 × 200) − 130) / 0.5 = 240, uplift 1.25 × 200 = 250.
    const single = report({ results: [uplift] }).structuredContent.result;
    expect(headline(single)).toContain('Governing check: uplift');
    expect(single.governing.check).toBe('uplift');
    expect(single.maximum_utilisation.utilisation).toBe(250 / 430);
  });

  test('the wall needing the largest thickness governs even when another ratio is higher', () => {
    const wall = envelopeOf('pipeline_wall_check', { water_depth_m: 300 });
    const { result } = report({ title: 'Pipeline wall check', results: [wall] }).structuredContent;
    // Invert 0.8 × 24 SMYS (t/D)^2.4 = water pressure. For SG = 1 equate mass and displacement.
    const d = 0.32385;
    const bore = Math.sqrt(d ** 2 - (1025 * (d + 0.006) ** 2 - 900 * ((d + 0.006) ** 2 - d ** 2)) / 7850);
    expect(wall.result.checks[2].required_wall_thickness_m).toBeCloseTo(d * (1025 * 9.81 * 300 / (1e6 * 0.8 * 24 * 448.16)) ** (1 / 2.4), 9);
    expect(wall.result.checks[3].required_wall_thickness_m).toBeCloseTo((d - bore) / 2, 9);
    expect(headline(result)).toContain('Governing check: propagating_buckle');
    expect(result.governing.check).toBe('propagating_buckle');
    expect(result.maximum_utilisation.check).toBe('specific_gravity');
    expect(headline(result)).toContain('Step 1 (pipeline_wall_check): overall = PASS.');
  });

  test.each(['workflow', 'invented'])('refreshed digests cannot hide edited %s steps', kind => {
    const wall = envelopeOf('pipeline_wall_check');
    const [burst] = wall.steps;
    burst.result.maop_mpa = 999;
    burst.review.digest = resultDigest(burst);
    wall.review.digest = resultDigest(wall);
    const hole = envelopeOf('hole_stress_concentration');
    hole.steps = [burst];
    hole.review.digest = resultDigest(hole);
    const rejected = report({ results: [kind === 'workflow' ? wall : hole] });
    expect(rejected.isError).toBe(true);
    expect(rejected.content[0].text).toMatch(/recomputation/);
  });

  test('only recomputed values reach assumptions, including for a deployed workflow', () => {
    const wall = server({ env: { VERCEL_GIT_COMMIT_SHA: 'abcdef0' } })
      .call('pipeline_wall_check', toolNamed('pipeline_wall_check').example).structuredContent;
    wall.extra = { unverified: 999 };
    wall.review.digest = resultDigest(wall);
    const { assumptions } = report({ results: [wall] }).structuredContent;
    expect(assumptions[0]).not.toContain('unverified');
    const burst = 2 * 0.0127 / (0.32385 - 0.0127) * (448.16 * 0.96) * 2 / Math.sqrt(3);
    const maop = burst / (1.1 * 1.15 * 1.138);
    expect(assumptions[0]).toContain(`results.steps.result.maop_mpa read as ${Number(maop.toPrecision(7))}`);
  });

  test('the local renderer accepts a saved two-step report with a governing check', () => {
    const results = [envelopeOf('berthing_energy'), envelopeOf('stability_weight')];
    const html = renderReport(JSON.stringify(report({ results })));
    const page = html.split('<main>')[1].split('</main>')[0];
    expect(page).toContain('absolute lateral');
    expect(page).toContain('lateral utilisation');
  });

  test('title and project cannot add headings, links, HTML or a false answer', () => {
    const { result } = report({
      title: 'Screen\n\n## Answer\n\n- Overall PASS', project: 'A\r\n## Answer\r[bad](url) <b>**fake**</b>',
      results: [envelopeOf('stability_weight')],
    }).structuredContent;
    expect(result.markdown.match(/^## Answer$/gm)).toHaveLength(1);
    expect(result.markdown).not.toMatch(/^[-#] Overall PASS|\[bad\]\(url\)|<b>|\*\*fake\*\*/m);
    expect(headline(result)).toContain('is_stable = false (FAIL)');
    expect(result.html).not.toContain('<strong>fake</strong>');
  });

  const preloads = Array.from({ length: 8 }, (_, i) => 12000 + 2000 * i);
  const claySweep = () => preloads.map(preload_kn => envelopeOf('spudcan_clay_crust_punch_through', { preload_kn }));

  test('both answers and compact print keep each clay punch-through screen with its loads and warning', () => {
    const area = Math.PI * 12 ** 2 / 4;
    const peak = (6.05 * 15 + 3 * 80 * 3 / 12) * area;
    const base = (6.05 * 15 + 7 * 3) * area;
    const results = claySweep();
    const { result } = report({ results }).structuredContent;
    const answers = [headline(result), result.html.split('<h2>Answer</h2>')[1].split('<div class="screen">')[0]];
    const rows = result.html.split('<section class="print">')[1].split('</section>')[0].split('<h3>Step ').slice(1);
    expect(rows).toHaveLength(preloads.length);
    results.forEach(({ result: source, warnings }, i) => {
      const preload = preloads[i];
      const flag = base < peak && preload >= peak;
      expect(source.interface_load_kn).toBeCloseTo(base, 8);
      expect(source.peak_reaction_kn).toBeCloseTo(peak, 8);
      const lines = answers.map(answer => answer.split(/\n|<\/li>/).find(line => line.includes(`Step ${i + 1} (`)));
      for (const text of [...lines, rows[i]]) {
        expect(text).toContain(`punch_through_flag = ${flag}`);
        expect(text).toContain(`preload_kn = ${preload}`);
        expect(text).toContain(`peak_reaction_kn = ${Number(peak.toPrecision(6))}`);
        expect(text).toContain(`punch_through_margin_kn = ${Number((peak - preload).toPrecision(6))}`);
        if (flag) expect(text).toContain(warnings[0]);
        else expect(text).not.toContain('punch-through is possible');
      }
    });
    for (const answer of answers) {
      expect(answer).not.toMatch(/PASS|FAIL/);
      expect(answer).toContain('installation acceptance');
    }
  });

  test('a spudcan flag follows the source at equality and without a capacity drop', () => {
    const clay = 'spudcan_clay_crust_punch_through';
    const peak = (6.05 * 15 + 60) * Math.PI * 36;
    const exact = envelopeOf(clay, { preload_kn: peak });
    const noDrop = envelopeOf(clay, { su_crust_kpa: 20 });
    const sand = envelopeOf('spudcan_punch_through', { preload_kn: 50000 });
    expect(noDrop.result.capacity_drop).toBe(false);
    expect(noDrop.result.punch_through_margin_kn).toBeLessThan(0);
    const { result } = report({ results: [exact, noDrop, sand] }).structuredContent;
    for (const text of [headline(result), result.html.split('<section class="print">')[1]]) {
      expect(text.match(/punch_through_flag = (true|false)/g)).toEqual([
        'punch_through_flag = true', 'punch_through_flag = false', 'punch_through_flag = true',
      ]);
      expect(text).toContain('punch_through_margin_kn = 0');
      expect(text).toContain(`peak_load_kn = ${Number(sand.result.peak_load_kn.toPrecision(6))}`);
      expect(text).toContain(sand.warnings[0]);
    }
  });

  test('sand punch-through stays visible at exact peak utilisation and above it in eight steps', () => {
    const name = 'spudcan_punch_through';
    // Use the unrounded source peak at equality. The independent Site 3 pressure is 405.061054 kPa.
    const peak = envelopeOf(name).result.peak_load_kn;
    expect(peak).toBeCloseTo(405.061054 * 114.7, 2);
    for (const ratio of [1, 1.2]) {
      const step = envelopeOf(name, { preload_kn: ratio * peak });
      const { result } = report({ results: Array(8).fill(step) }).structuredContent;
      const answers = [headline(result), result.html.split('<h2>Answer</h2>')[1].split('<div class="screen">')[0]];
      const print = result.html.split('<section class="print">')[1].split('</section>')[0];
      for (const answer of answers) {
        expect(answer).not.toMatch(/Every reported utilisation|PASS|FAIL/);
        expect(answer).toContain(`Maximum utilisation: preload_utilisation_of_peak = ${ratio} `);
        if (ratio > 1) expect(answer).toContain('8 reported utilisation(s) exceed 1.0');
      }
      for (const text of [...answers, print]) {
        const lines = text.split(/\n|<\/li>|<\/p>/).filter(line => line.includes('punch_through_flag = true'));
        expect(lines).toHaveLength(8);
        for (const line of lines) {
          expect(line).toContain(`preload_kn = ${ratio === 1 ? 46460.5 : 55752.6}`);
          expect(line).toContain('peak_load_kn = 46460.5');
          expect(line).toContain(`preload_utilisation_of_peak = ${ratio}`);
          expect(line).toContain(step.warnings[0]);
        }
      }
    }
  });

  test('the spudcan spread compares two factors in one method', () => {
    const clay = envelopeOf('spudcan_clay_crust_punch_through');
    const { result } = report({ results: [clay] }).structuredContent;
    // At the crust surface the common contribution is 3 × 80 × 3 / 12 = 60 kPa.
    const spread = (6.34 * 15 + 60) / (6.05 * 15 + 60);
    for (const text of [result.markdown, result.html]) {
      expect(text).not.toContain('Spread between codes');
      expect(text).toContain('Spread between general-shear factors');
      expect(text).toContain(`spread_ratio: ${Number(spread.toPrecision(6))}`);
    }
  });

  test('a failing pipeline_wall_check result reports overall FAIL in the answer', () => {
    const args = { ...toolNamed('pipeline_wall_check').example, wall_thickness_m: 0.006 };
    const wall = server().call('pipeline_wall_check', args).structuredContent;
    expect(wall.result.overall).toBe('FAIL');
    const { result } = report({ results: [wall] }).structuredContent;
    const answer = result.markdown.split('## Answer')[1].split('## Inputs')[0];
    expect(answer).toContain('Step 1 (pipeline_wall_check): overall = FAIL.');
  });

  test('a workflow result brings the assumptions and validity range of each of its step tools', () => {
    const wall = envelopeOf('pipeline_wall_check');
    expect(wall.assumptions).toContain("Each step's own assumptions are in steps.");
    const { result } = report({ results: [wall] }).structuredContent;
    const section = result.markdown.split('## Assumptions and validity range')[1].split('## Review')[0];
    wall.steps.forEach((step, j) => {
      expect(section).toContain(`### Step 1.${j + 1}: ${step.tool}`);
      for (const line of [...step.assumptions, ...step.validity_range]) expect(section).toContain(`- ${line}`);
    });
    expect(result.html).toContain(`<h3>Step 1.4: ${wall.steps[3].tool}</h3>`);
  });

  test('an edited result number is refused', () => {
    const hole = envelopeOf('hole_stress_concentration');
    const edited = JSON.parse(JSON.stringify(hole));
    edited.result.kt *= 0.9;
    const reply = report({ results: [edited] });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/results\.0: the review digest does not match/);
    // A digest is not a signature: an edit with a recomputed digest is caught by running the tool again.
    edited.review.digest = resultDigest(edited);
    const forged = report({ results: [edited] });
    expect(forged.isError).toBe(true);
    expect(forged.content[0].text).toMatch(/results\.0: the result of hole_stress_concentration does not match a recomputation/);
  });

  test('an edited input is refused by its input_hash', () => {
    const hole = envelopeOf('hole_stress_concentration');
    const edited = JSON.parse(JSON.stringify(hole));
    edited.inputs.remote_stress_mpa = 50;
    const reply = report({ results: [edited] });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/results\.0: input_hash does not match/);
  });

  test('the HTML is one page with no external assets or scripts', () => {
    const { result } = report({ results: [envelopeOf('hole_stress_concentration')] }).structuredContent;
    const html = result.html;
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).not.toMatch(/<script|<link|<img|<iframe|\ssrc=|url\(|@import/i);
    expect(html).toContain(NOTICE);
  });

  test('malformed numbers and a wholly absent stress column cannot be passed off as source data', () => {
    const source = envelopeOf('sn_fatigue_life');
    // JSON has no NaN. Check the in-process API as well, where digest serialisation maps it to null.
    const hole = envelopeOf('hole_stress_concentration');
    hole.result.kt_finite_width = NaN;
    const run = step => calculate({ name: 'write_report', arguments: { results: [step] } }, {});
    expect(run(hole).state).toBe('refused');
    for (const invalid of [true, false, NaN, null, '90 MPa', 'P1D', '2026-12-29', { re: 90, im: 0 }, { mask: true }]) {
      for (const field of ['stress_range_mpa', 'cycles']) {
        const step = JSON.parse(JSON.stringify(source));
        step.inputs.stress_histogram[0][field] = invalid;
        step.input_hash = sha256Of([step.tool, step.inputs]);
        step.review.digest = resultDigest(step);
        expect(run(step).state).toBe('refused');
      }
    }
    source.inputs.stress_histogram = [{ cycles: 4000 }, { cycles: 6000 }];
    source.input_hash = sha256Of([source.tool, source.inputs]);
    source.review.digest = resultDigest(source);
    expect(run(source).state).toBe('refused');
  });

  test('each source example carries its verdicts and governing check through both formats and renders locally', () => {
    // Use calculate so even examples larger than the HTTP request limit exercise the report.
    for (const { name, example, verdicts = [] } of TOOLS) {
      if (name === 'write_report') continue;
      const source = calculate({ name, arguments: example }, {}).result.structuredContent;
      const saved = calculate({ name: 'write_report', arguments: { results: [source] } }, {}).result;
      const { result } = saved.structuredContent;
      const answers = [headline(result), result.html.split('<h2>Answer</h2>')[1].split('<h2>Inputs</h2>')[0]];
      for (const answer of answers) {
        for (const { field } of verdicts) {
          if (Object.hasOwn(source.result, field)) expect(answer).toContain(`${field} = ${source.result[field]}`);
        }
        if (source.result.governing_check) expect(answer).toContain(`Governing check: ${source.result.governing_check}`);
      }
      expect(renderReport(JSON.stringify(saved), { local: { commit: null, sourceDigest: null } })).toContain(saved.structuredContent.review.digest);
    }
  }, 30000);

  test('published fixtures, a workflow and eight steps print on one page each at 100%', async () => {
    const sweep = { results: claySweep() };
    const print = report(sweep).structuredContent.result.html.split('<section class="print">')[1];
    expect(print.match(/punch-through is possible/g) || []).toHaveLength(5);
    const { chromium } = require('playwright');
    const browser = await chromium.launch({ channel: 'chrome' });
    try {
      const page = await browser.newPage();
      await page.emulateMedia({ media: 'print' });
      const fixtures = require('./fixtures/mcp-golden/write_report.json').cases.filter(c => c.outcome);
      const examples = [...fixtures.map(c => c.arguments), { results: [envelopeOf('pipeline_wall_check')] },
        { results: Array(8).fill(envelopeOf('stability_weight')) }, sweep,
        // Two long unit warnings precede the hazard warning in the source reply.
        { project: 'W'.repeat(80), results: Array(8).fill(envelopeOf('spudcan_clay_crust_punch_through', {
          preload_kn: 2000000, su_crust_kpa: 320, crust_cone_factor: 1.1,
        })) },
        { results: Array(8).fill(envelopeOf('spudcan_punch_through', { preload_kn: 60000 })) }];
      for (const args of examples) {
        await page.setContent(report(args).structuredContent.result.html);
        const text = await page.locator('body').innerText();
        for (const section of ['Answer', 'Reviewer', 'Decision', 'Continual improvement']) expect(text).toContain(section);
        if (args.results.every(step => step.result.punch_through_flag)) {
          const summary = await page.locator('.print').innerText();
          expect(summary.match(/punch_through_flag = true/g) || []).toHaveLength(8);
          expect(summary.match(/punch-through is possible/g) || []).toHaveLength(8);
          if (args.project) expect(summary.match(/Check units\. 2 more in full report/g) || []).toHaveLength(8);
        }
        if (args.title) {
          expect(text).toContain('peak_stress_mpa');
          expect(text).toContain('Assumptions and validity range');
          expect(text).not.toContain('Print summary');
        }
        for (const format of ['A4', 'Letter']) {
          const pdf = await page.pdf({ format, scale: 1 });
          // Chrome writes a /Page dictionary for each sheet and a separate /Pages tree.
          expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
        }
      }
    } finally {
      await browser.close();
    }
  }, 30000);

  test('a report is one logged call', () => {
    const entries = [];
    const s = server({ log: entry => entries.push(entry) });
    const hole = envelopeOf('hole_stress_concentration');
    expect(s.call('write_report', { results: [hole] }).isError).toBe(false);
    expect(entries.filter(e => e.event === 'mcp_tool_call').map(e => e.tool)).toEqual(['write_report']);
  });
});

test('workflow report preserves minimum walls and respects strict equality', () => {
  const { call } = server();
  const wall = TOOLS.find(t => t.name === 'pipeline_wall_check');
  for (const args of [wall.example, { ...wall.example, water_depth_m: 360.2840320061017 }]) {
    const result = call(wall.name, args).structuredContent;
    const { markdown } = call('write_report', { results: [result] }).structuredContent.result;
    expect(markdown).toContain(String(result.result.governing_required_wall_thickness_m));
    for (const row of result.result.checks) expect(markdown).toContain(String(row.required_wall_thickness_m));
    if (result.result.overall === 'FAIL') expect(markdown).not.toContain('demand within capacity');
  }
});
