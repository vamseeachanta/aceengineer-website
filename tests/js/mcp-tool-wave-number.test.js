/**
 * wave_number: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('wave_number', () => {
  test.each([[0.1, 12000], [3, 1.5], [10, 20], [10, 24.84], [12, 100], [600, 50], [90000, 0.01]])(
    'wave_number satisfies the dispersion relation for T = %s s and h = %s m', (period, depth) => {
      const { result } = server().call('wave_number', { period_s: period, water_depth_m: depth }).structuredContent;
      const k = result.wave_number_rad_per_m;
      const omega = 2 * Math.PI / period;
      expect(9.80665 * k * Math.tanh(k * depth) / omega ** 2).toBeCloseTo(1, 12);
      expect(result.wavelength_to_deep_water_wavelength).toBeLessThanOrEqual(1 + 1e-12);
      expect(result.wavelength_to_shallow_water_wavelength).toBeLessThanOrEqual(1 + 1e-12);
    });

  test('wave_number warns against the deep-water wavelength outside deep water', () => {
    const at = depth => server().call('wave_number', { period_s: 10, water_depth_m: depth }).structuredContent;
    expect(at(200).result.depth_regime).toBe('deep');
    expect(at(200).warnings).toEqual([]);
    expect(at(20).result.depth_regime).toBe('intermediate');
    expect(at(20).warnings.join(' ')).toMatch(/not deep water.*wavelength_m/);
    expect(at(1).result.depth_regime).toBe('shallow');
  });

  test('a tidal period returns the Airy result with a warning about rotation', () => {
    const { result, warnings } = server().call('wave_number', { period_s: 43200, water_depth_m: 50 }).structuredContent;
    expect(result.phase_speed_m_s).toBeCloseTo(Math.sqrt(9.80665 * 50), 5);
    expect(warnings.join(' ')).toMatch(/neglects Earth's rotation.*tidal periods.*check/i);
    expect(warnings.join(' ')).not.toMatch(/the result stands/i);
  });

  test('wave_number refuses non-finite arithmetic even when called directly', () => {
    const tool = TOOLS.find(t => t.name === 'wave_number');
    expect(() => tool.compute({ period_s: NaN, water_depth_m: 20 })).toThrow(/numeric range/);
  });
});
