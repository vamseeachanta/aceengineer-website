/**
 * bsee_decommissioning_estimate: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * The golden rows are those of issue #919, read from the curated BSEE table of worldenergydata
 * (data/modules/cost/curated/abex_observations.csv, retrieved 14 Dec 2026) and returned as written
 * by the engine worldenergydata.decommissioning.abex_lookup (worldenergydata#3000). They are not the tool's values.
 */
const { server } = require('./mcp-tools/_helpers');
const tool = require('../../mcp-server/tools/bsee-decommissioning-estimate');

const call = args => server().call('bsee_decommissioning_estimate', args);
const result = args => call(args).structuredContent.result;
const group = (r, cls, scope) => r.groups.find(g => g.asset_class === cls && g.scope === scope);

describe('bsee_decommissioning_estimate on the BSEE deepwater table', () => {
  test('G02638 platform installed: deterministic only, 47.114903 at P50, P70 and P90', () => {
    const g = group(result({ lease: 'G02638' }), 'platform', 'installed');
    expect(g).toMatchObject({
      lease: 'G02638', usd_mm: { P50: 47.114903, P70: 47.114903, P90: 47.114903 }, deterministic_usd_mm: 47.114903,
      asset_count: 1, block_water_depth_m: 411, structure_type: 'FIXED', field_codes: ['MC194'],
    });
    expect(g.bsee_columns.P50).toBe('mv_decom_cost_totals LSE Platforms Decom Cost P50_COST + DTR_COST');
  });

  test('G02638 platform site clearance and wells installed', () => {
    const r = result({ lease: 'G02638' });
    expect(group(r, 'platform', 'site clearance').usd_mm).toEqual({ P50: 0.559178, P70: 0.61988, P90: 0.722721 });
    expect(group(r, 'well', 'installed').usd_mm).toEqual({ P50: 12.465262, P70: 12.465262, P90: 12.465262 });
  });

  test('field MC194 lists the lease; filters and one percentile narrow the answer', () => {
    expect(result({ field: 'mc 194' }).leases).toContain('G02638');
    const r = result({ lease: '2638', asset_class: 'platform', scope: 'installed', percentile: 'P90' });
    expect(r.groups).toHaveLength(1);
    expect(r.groups[0].usd_mm).toEqual({ P90: 47.114903 });
  });

  test('every answer names the file, its retrieval date and the snapshot age', () => {
    const out = call({ lease: 'G02638' }).structuredContent;
    expect(out.result.source).toMatchObject({
      address: 'https://www.data.bsee.gov/Leasing/Files/DecomCostEstRawData.zip', retrieved: '2026-12-14',
    });
    expect(out.validity_range.join(' ')).toMatch(/snapshot is \d+ days old/);
    expect(tool.ageDays('2026-12-14', new Date('2027-01-28T12:00:00Z'))).toBe(45);
  });

  test('refusals: both or neither of lease and field, a shallow or unknown lease, an absent group', () => {
    const refused = args => call(args);
    expect(JSON.stringify(refused({ lease: 'G02638', field: 'MC194' }))).toMatch(/give either lease or field, not both/);
    expect(JSON.stringify(refused({ lease: 'G99999' }))).toMatch(/G99999 is not in the BSEE deepwater table/);
    expect(JSON.stringify(refused({ field: 'ZZ999' }))).toMatch(/no lease in the BSEE deepwater table lists field ZZ999/);
    expect(JSON.stringify(refused({ lease: 'G02638', asset_class: 'floating host' }))).toMatch(/no estimate for G02638/);
  });

  test('an altered snapshot raises', () => {
    const about = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../../mcp-server/data/bsee_decommissioning_estimate.json'), 'utf8'));
    expect(() => tool.parseSnapshot(Buffer.from('x'), about)).toThrow(/sha256/);
  });
});

describe('bsee_decommissioning_estimate against the engine on every lease and field', () => {
  // tests/js/fixtures/bsee-decommissioning-engine.json is the engine's lookup on the bundled rows
  // (scripts/mcp/build_bsee_decommissioning_golden.py), never the tool's.
  const engine = require('./fixtures/bsee-decommissioning-engine.json');
  const { rows } = tool.loadSnapshot();

  test('every lease: the same groups and values', () => {
    const leases = Object.keys(engine.leases);
    expect(leases.length).toBe(369);
    for (const lease of leases) expect(tool.lookup(rows, { lease }).groups).toEqual(engine.leases[lease]);
  });

  test('every field code: the same leases', () => {
    for (const [field, leases] of Object.entries(engine.fields)) expect(tool.lookup(rows, { field }).leases).toEqual(leases);
  });
});
