/**
 * interconnection_queue_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are written by hand from the invented records of the #8068 engine test in digitalmodel. No expected
 * value is read from the tool.
 */
const fs = require('fs');
const path = require('path');
const { answer } = require('../../scripts/mcp/report-answer');
const { entryFor, sweepData } = require('../../scripts/mcp/report-figures');
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('interconnection_queue_screen', () => {
  const tool = TOOLS.find(t => t.name === 'interconnection_queue_screen');
  const { call, post } = server();
  const ok = args => call('interconnection_queue_screen', args).structuredContent;

  test('the tool is listed under its share of the list limit and ports the digitalmodel screen', () => {
    expect(tool).toBeDefined();
    expect(tool.portedFrom).toEqual(['digitalmodel.economics.interconnection_queue_screen.interconnection_queue_screen']);
    const listed = post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }).json.result.tools
      .find(t => t.name === 'interconnection_queue_screen');
    expect(JSON.stringify(listed).length + 1).toBeLessThan(1300);
  });

  test('hand check: 366 and 730 days to agreement give a median of 548; one of two exited entries withdrew', () => {
    const r = ok(tool.example).result;
    expect(r.nearby_entries_any_type).toBe(5);
    expect(r.matched_entries).toBe(4);
    expect(r.study_durations_days).toEqual([366, 730]);
    expect(r.median_study_duration_days).toBe((366 + 730) / 2);
    expect(r.withdrawal_share_of_exited).toBe(1 / 2);
    expect(r.withdrawal_share_of_matched).toBe(1 / 4);
    expect(r.active_mw).toBe(200 + 150);
    expect(r.remaining_headroom_mw).toBe(500 - 350);
    expect(r.headroom_flag).toBe('within headroom');
  });

  test('500 - 350.1 leaves exactly 149.9 MW for one request, including in the report', () => {
    const queue_entries = [{ ...tool.example.queue_entries[3], mw: 350.1 }];
    const out = ok({ ...tool.example, queue_entries, mw_requested: 149.9 });
    expect(out.result).toMatchObject({ remaining_headroom_mw: 149.9, headroom_flag: 'within headroom' });
    expect(answer(out)).toBe('1 matched queue entry; the headroom flag reads "within headroom".');
  });

  test('ten tenths of solar and one tenth of storage use exactly 1.1 MW', () => {
    const solar = { ...tool.example.queue_entries[3], mw: 0.1 };
    const queue_entries = [...Array(10).fill(solar), { ...solar, resource_type: 'storage' }];
    const out = ok({ ...tool.example, queue_entries, headroom_mw: 1.1, mw_requested: 1e-15 });
    expect(out.result).toMatchObject({
      active_mw: 1, active_mw_any_type: 1.1, remaining_headroom_mw: 0, headroom_flag: 'exceeds headroom',
    });
  });

  test('a small decimal remainder uses the shared relative limit, with no absolute allowance', () => {
    const queue_entries = [{ ...tool.example.queue_entries[3], mw: 499.9999999 }];
    const request = mw_requested => ok({ ...tool.example, queue_entries, mw_requested }).result;
    expect(request(1e-7)).toMatchObject({ remaining_headroom_mw: 1e-7, headroom_flag: 'within headroom' });
    expect(request(1e-7 * (1 + 1e-10)).headroom_flag).toBe('within headroom');
    expect(request(1e-7 * (1 + 1e-6)).headroom_flag).toBe('exceeds headroom');
  });

  test('the report varies supplied headroom around 500 MW against the fixed 120 MW request', () => {
    const plot = entryFor(tool.name);
    const sweep = sweepData(plot, tool, ok(tool.example));
    expect(sweep.points[0]).toEqual({ x: 250, y: -100, line: 120 });
    expect(sweep.points.at(-1)).toEqual({ x: 750, y: 400, line: 120 });
    const { headroom_mw, ...rest } = tool.example;
    expect(sweepData(plot, tool, ok(rest)).none).toMatch(/no headroom/i);
  });

  test('withheld headroom with headroom given gives the true reason for no plot', () => {
    const { renderReport } = require('../../scripts/mcp-report');
    const { asLocalResult } = require('../../scripts/mcp/report-code');
    const plot = entryFor(tool.name);
    const incomplete = { ...tool.example, queue_entries: [{ ...tool.example.queue_entries[3], mw_complete: false }] };
    const unmatched = { ...tool.example, state_or_county: 'NM' };
    for (const args of [incomplete, unmatched]) {
      const out = ok(args);
      expect(out.result.remaining_headroom_mw).toBeNull();
      expect(sweepData(plot, tool, out).none).toBe('The saved result has no value to mark on a curve.');
      const html = renderReport(JSON.stringify(asLocalResult(out)));
      expect(html).toContain('No sensitivity plot. The saved result has no value to mark on a curve.');
      expect(html).not.toMatch(/tool refuses the inputs/);
    }
  });

  test('a county match with the type filter off takes the storage record too', () => {
    const r = ok({ ...tool.example, state_or_county: 'ALPHA', same_resource_type_only: false }).result;
    // Alpha county: operational, withdrawn and active solar, withdrawn storage.
    expect(r.matched_entries).toBe(4);
    expect(r.withdrawal_share_of_exited).toBe(2 / 3);
    expect(r.study_durations_days).toEqual([366]);
  });

  test('without headroom or a source the gaps read not established', () => {
    const { headroom_mw, ...rest } = tool.example;
    const out = ok(rest);
    expect(out.result.headroom_flag).toBe('not established: no headroom_mw given');
    expect(out.result.remaining_headroom_mw).toBeNull();
    expect(out.result.queue_basis).toBe('not established');
    expect(out.result.retrieval_date).toBe('not established');
    expect(out.warnings).toContain('queue_basis not given: the queue source is not established; cite the file and its retrieval date');
  });
  test('headroom subtracts every active type in the place: 500 - 350 solar - 80 storage = 70 MW, so 120 MW exceeds', () => {
    const rec = (type, county, mw) => ({ iso: 'ISO-A', state: 'TX', county, resource_type: type, mw, status: 'active',
      queue_date: '2021-01-01' });
    const r = ok({ iso: 'ISO-A', state_or_county: 'TX', mw_requested: 120, resource_type: 'solar', headroom_mw: 500,
      queue_entries: [rec('solar', 'Alpha', 200), rec('solar', 'Beta', 150), rec('storage', 'Alpha', 80)] }).result;
    expect(r.active_mw).toBe(350);
    expect(r.active_mw_any_type).toBe(430);
    expect(r.remaining_headroom_mw).toBe(70);
    expect(r.headroom_flag).toBe('exceeds headroom');
  });

  test('the published headroom text names every resource type and when headroom is withheld', () => {
    const page = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'mcp', 'tools', 'interconnection_queue_screen.md'), 'utf8');
    const intro = page.split('\n')[2];
    expect(intro).toMatch(/active MW of every resource type in that ISO and place/);
    expect(intro).toMatch(/500 - 350 - 80 = 70 MW/);
    expect(intro).toMatch(/withheld/);
  });

  test('pending requests can bias the median either way, and the published limit says so', () => {
    const rec = (status, agreement) => ({ iso: 'ISO-A', state: 'TX', resource_type: 'solar', mw: 10, status,
      queue_date: '2020-01-01', ...(agreement ? { agreement_date: agreement } : {}) });
    const base = { iso: 'ISO-A', state_or_county: 'TX', mw_requested: 10, resource_type: 'solar' };
    // 2020-01-01 to 2023-01-01 is 366 + 365 + 365 = 1,096 days; 2020-01-01 to 2020-12-31 is 365 days.
    const pending = ok({ ...base, queue_entries: [rec('operational', '2023-01-01'),
      ...Array.from({ length: 10 }, () => rec('active'))] }).result;
    expect(pending.median_study_duration_days).toBe(1096);
    const agreed = ok({ ...base, queue_entries: [rec('operational', '2023-01-01'),
      ...Array.from({ length: 10 }, () => rec('active', '2020-12-31'))] }).result;
    expect(agreed.median_study_duration_days).toBe(365);
    const limits = tool.evidence.known_limits.join(' ');
    expect(limits).not.toMatch(/short while/);
    expect(limits).toMatch(/biased either way/);
    const listed = require('../../mcp-server/catalogue.json');
    expect(JSON.stringify(listed)).not.toMatch(/so it is short while many are pending/);
  });
});
