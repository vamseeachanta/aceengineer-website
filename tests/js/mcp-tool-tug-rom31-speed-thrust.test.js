/**
 * tug_rom31_speed_thrust: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the ROM 3.1-99 Figure 5.05 readings (Puertos del Estado, Spanish edition, p. 154, 2000 CV tug,
 * values and locators only) as tabulated in digitalmodel tug/rom31_speed_thrust.py (#8007, #8036): the separate
 * curves from 0 to 55 % speed, the band of all lines from 55 % to 90 % and the common line from 90 % to 100 %.
 * Each expected value below is a station value or a linear interpolation between two stations, written by hand,
 * not read from the tool.
 */
const fs = require('node:fs');
const path = require('node:path');
const { server, TOOLS, ROOT } = require('./mcp-tools/_helpers');

describe('tug_rom31_speed_thrust', () => {
  const tool = TOOLS.find(t => t.name === 'tug_rom31_speed_thrust');
  const { call } = server();
  const run = args => call('tug_rom31_speed_thrust', args);
  const ok = args => run(args).structuredContent;

  test('the tool is listed, ported from ahead_thrust_at_speed, with a 30 t fixed-pitch tug at 25 % speed', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual({ propeller: 'fixed_pitch', speed_fraction: 0.25, bollard_pull_t: 30 });
    expect(tool.portedFrom).toEqual(['digitalmodel.tug.rom31_speed_thrust.ahead_thrust_at_speed']);
  });

  test('tool_details uses the figure reference speed for the 0.25 example', () => {
    const { entry, worked_example: example } = call('tool_details', { tool: tool.name }).structuredContent.result;
    expect(example.prompt).toMatch(/25\s*% of Figure 5\.05['’]s reference speed/);
    expect(example.prompt).not.toMatch(/full speed/i);
    expect(entry.known_limits.join(' ')).toMatch(/full speed.*assumption/i);
    expect(example.arguments.speed_fraction).toBe(0.25);
    expect(example.result.thrust_t).toBeCloseTo(30 * 92.1 / 99.7, 12);
  });

  test('direct and MCP calls validate every field before doing arithmetic', () => {
    for (const field of ['propeller', 'speed_fraction', 'bollard_pull_t']) {
      for (const value of [false, true, null, NaN, Infinity, new Date(0), '2026-12-26', 'P1D', '1+2j',
        '1 t', '', { value: 1, mask: true }, [null, null]]) {
        const args = { ...tool.example, [field]: value };
        expect(() => tool.compute(args)).toThrow(field);
        expect(run(args).isError).toBe(true);
      }
    }
    expect(() => tool.compute({ propeller: 'fixed_pitch' })).toThrow('speed_fraction');
    expect(() => tool.compute({ speed_fraction: 0.25 })).toThrow('propeller');
    expect(() => tool.compute({ ...tool.example, bollard_pull_t: 500.01 })).toThrow('bollard_pull_t');
    expect(() => tool.compute({ ...tool.example, speed_fraction: 1.000000002 })).toThrow('speed_fraction');
  });

  test('fixed pitch at 25 % speed: 92.1 % of the 100 % mark, 92.1/99.7 of its own bollard pull', () => {
    const { result: r } = ok({ propeller: 'fixed_pitch', speed_fraction: 0.25, bollard_pull_t: 30 });
    expect(r.status).toBe('digitised');
    expect(r.legend).toBe('1. Hélices de paso fijo');
    expect(r.speed_percent).toBe(25);
    expect(r.zero_speed_thrust_percent).toBe(99.7);
    expect(r.thrust_percent).toBeCloseTo(92.1, 12);
    expect(r.fraction_of_own_bollard_pull).toBeCloseTo(92.1 / 99.7, 12);
    expect(r.thrust_t).toBeCloseTo(30 * 92.1 / 99.7, 12);
    expect(r.uncertainty_percent).toBe(1.0);
    expect(r.band_percent_low).toBeNull();
    expect(r.band_percent_high).toBeNull();
  });

  test('between stations the reading is linear: fixed pitch 52.5 % gives 75.95 %; Voith-Schneider 35 % gives 74.1 %', () => {
    expect(ok({ propeller: 'fixed_pitch', speed_fraction: 0.525 }).result.thrust_percent).toBeCloseTo(75.95, 12);
    // Curve 6 has a dash gap at 35 %: the value lies between its 30 % (75.7) and 40 % (72.5) stations.
    expect(ok({ propeller: 'voith_schneider', speed_fraction: 0.35 }).result.thrust_percent).toBeCloseTo(74.1, 12);
  });

  test.each(['method', 'tool page'])('%s explains the missing Voith-Schneider station', source => {
    const text = source === 'method'
      ? ok({ propeller: 'voith_schneider', speed_fraction: 0.35 }).method.description
      : fs.readFileSync(path.join(ROOT, 'docs/mcp/tools/tug_rom31_speed_thrust.md'), 'utf8');
    expect(text).toMatch(/curve 6 .*Voith-Schneider.*no station at 35\s*%/i);
    expect(text).toMatch(/interpolat.*10[- ](?:percentage[- ])?point gap from 30\s*% to 40\s*%/i);
  });

  test('zero speed returns each curve start; controllable pitch with nozzle starts at 125.1 %', () => {
    const starts = {
      fixed_pitch: 99.7, controllable_pitch: 107.3, fixed_pitch_nozzle: 116.9,
      controllable_pitch_nozzle: 125.1, schottel: 89.8, voith_schneider: 82.2,
    };
    for (const [propeller, start] of Object.entries(starts)) {
      const r = ok({ propeller, speed_fraction: 0 }).result;
      expect(r.thrust_percent).toBe(start);
      expect(r.fraction_of_own_bollard_pull).toBe(1);
      expect(r.thrust_t).toBeNull();
    }
  });

  test('55 % speed lands on its station (74.0 % fixed pitch), not in the band', () => {
    const r = ok({ propeller: 'fixed_pitch', speed_fraction: 0.55 }).result;
    expect(r.status).toBe('digitised');
    expect(r.thrust_percent).toBeCloseTo(74.0, 12);
  });

  test('from 55 % to 90 % only the band is given: 60 % speed spans 61.0 to 81.2 %, no single-curve value', () => {
    const envelope = ok({ propeller: 'schottel', speed_fraction: 0.6, bollard_pull_t: 30 });
    const r = envelope.result;
    expect(r.status).toBe('band');
    expect(r.thrust_percent).toBeNull();
    expect(r.fraction_of_own_bollard_pull).toBeNull();
    expect(r.thrust_t).toBeNull();
    expect(r.uncertainty_percent).toBeNull();
    expect(r.band_percent_low).toBeCloseTo(61.0, 12);
    expect(r.band_percent_high).toBeCloseTo(81.2, 12);
    expect(envelope.warnings.join(' ')).toMatch(/single-curve value is not resolved/);
  });

  test('from 90 % to 100 % one common line: 95 % gives 19.2 % (±1.5), 100 % gives zero thrust', () => {
    const r = ok({ propeller: 'voith_schneider', speed_fraction: 0.95, bollard_pull_t: 20 }).result;
    expect(r.status).toBe('common');
    expect(r.thrust_percent).toBeCloseTo(19.2, 12);
    expect(r.uncertainty_percent).toBe(1.5);
    expect(r.thrust_t).toBeCloseTo(20 * 19.2 / 82.2, 12);
    expect(ok({ propeller: 'fixed_pitch', speed_fraction: 1 }).result.thrust_percent).toBe(0);
    expect(ok({ propeller: 'fixed_pitch', speed_fraction: 0.9 }).result.status).toBe('common');
  });

  test('exact ties round to an even ninth decimal in speed percent', () => {
    const tug = { propeller: 'fixed_pitch', bollard_pull_t: 30 };
    // Products are exactly 99.9814453125 and 99.9833984375 respectively.
    expect(ok({ ...tug, speed_fraction: 0.999814453125 }).result.speed_percent).toBe(99.981445312);
    expect(ok({ ...tug, speed_fraction: 0.999833984375 }).result.speed_percent).toBe(99.983398438);
  });

  test('a speed just above 1 uses the last station only within the input tolerance', () => {
    const tug = { propeller: 'fixed_pitch', bollard_pull_t: 30 };
    expect(ok({ ...tug, speed_fraction: 1.0000000001 })).toMatchObject({
      result: { status: 'common', speed_percent: 100, thrust_percent: 0, thrust_t: 0 },
    });
    expect(run({ ...tug, speed_fraction: 1.000000002 }).content[0].text).toMatch(/Input refused.*speed_fraction/);
  });

  test('the source gaps reach the caller, and ROM 3.1-99 Figure 5.05 is cited', () => {
    const envelope = ok({ propeller: 'fixed_pitch', speed_fraction: 0.25 });
    const text = envelope.warnings.join(' ');
    expect(text).toMatch(/2000 CV tug/);
    expect(text).toMatch(/reference speed for 100 % is not stated/);
    expect(text).toMatch(/push in push mode.*not established/);
    expect(envelope.method.references.join(' ')).toMatch(/ROM 3\.1-99.*Figure 5\.05, p\. 154/);
  });

  test('a speed fraction outside 0 to 1, an unknown propeller and a non-positive bollard pull are refused', () => {
    expect(run({ propeller: 'fixed_pitch', speed_fraction: 1.01 }).isError).toBe(true);
    expect(run({ propeller: 'fixed_pitch', speed_fraction: -0.01 }).isError).toBe(true);
    expect(run({ propeller: 'rotor', speed_fraction: 0.2 }).isError).toBe(true);
    expect(run({ propeller: 'schottel', speed_fraction: 0.2, bollard_pull_t: 0 }).isError).toBe(true);
  });
});
