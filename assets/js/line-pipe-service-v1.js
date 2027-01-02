// Compare the article's table loads with two independent, assumed section
// checks. No change to the stored code results or the catalogue verdicts.
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./line-pipe-table-v1.js'));
  else root.LinePipeService = factory(root.LinePipeTable);
}(typeof self !== 'undefined' ? self : this, function (table) {
  'use strict';

  // All examples are assumptions, including the choice of safety class.
  // The original no-loss case remains the reference for the published numbers.
  const presets = {
    generic: {
      pipe: 'generic single pipe', size: 12, grade: 'X65 (worked)', pressure: 30, depth: 1500,
      density: 0, ca: 0, safety: 'normal', tension: 0, moment: 0, weight: 0, arrestors: false,
      note: 'The generic case starts with an empty single pipe. It omits service-specific contents, corrosion loss, lay loads and ballast requirements.',
    },
    production: {
      pipe: 'production flowline (single pipe)', size: 8, grade: 'X65', pressure: 30, depth: 1500,
      density: 700, ca: 3, safety: 'normal', tension: 250, moment: 45, weight: 10, arrestors: false,
      note: 'Use local shut-in pressure for the well stream. Check the empty line during installation or shutdown. Confirm the corrosion allowance for the produced fluids.',
    },
    gas: {
      pipe: 'gas export line (single pipe)', size: 20, grade: 'X65', pressure: 15, depth: 500,
      density: 90, ca: 1, safety: 'normal', tension: 450, moment: 180, weight: 30, arrestors: true,
      note: 'Gas adds little submerged weight. Check the weight target against collapse and pressure. Only exclude propagation if arrestors are justified.',
    },
    oil: {
      pipe: 'oil export line (single pipe)', size: 16, grade: 'X65', pressure: 15, depth: 1500,
      density: 850, ca: 2, safety: 'normal', tension: 400, moment: 130, weight: 20, arrestors: true,
      note: 'Oil adds weight in service. It gives no support in the empty installation case. Only exclude propagation if arrestors are justified.',
    },
    water: {
      pipe: 'water injection line (single pipe)', size: 10, grade: 'X65', pressure: 35.57, depth: 500,
      density: 1025, ca: 3, safety: 'high', tension: 250, moment: 60, weight: 10, arrestors: false,
      note: 'Use the local injection design pressure, including the specified surge case. Confirm the loss allowance against the water treatment programme.',
    },
    lift: {
      pipe: 'gas lift or gas injection line (single pipe)', size: 6, grade: 'X65', pressure: 30, depth: 500,
      density: 130, ca: 1, safety: 'normal', tension: 300, moment: 42, weight: 5, arrestors: false,
      note: 'Check the compression or injection pressure. A small pipe has less steel area to carry installation tension and bending.',
    },
    inner: {
      pipe: 'pipe-in-pipe inner pipe', size: 8, grade: 'X65', pressure: 30, depth: 1500,
      density: 700, ca: 3, safety: 'normal', component: 'inner',
      note: 'The inner pipe carries product. Enter bore design pressure against a dry annulus at zero gauge pressure. Sea pressure acts on the carrier. Depth is context only.',
    },
    carrier: {
      pipe: 'pipe-in-pipe carrier pipe', size: 12, grade: 'X65', pressure: 5, depth: 1500,
      density: 1.2, ca: 1, safety: 'normal', component: 'carrier', arrestors: false,
      note: 'The outer carrier sees the sea. Enter maximum internal annulus pressure for containment. For collapse and propagation assume a dry, depressurised annulus and no support from the inner pipe.',
    },
  };

  // Solve only monotone section criteria. A solid bar is not a pipe.
  function floorWall(od, meets) {
    let lo = 0;
    let hi = od / 2;
    if (meets(0)) return 0;
    if (!meets(hi)) return null;
    for (let i = 0; i < 52; i++) {
      const t = (hi + lo) / 2;
      if (meets(t)) hi = t;
      else lo = t;
    }
    return hi < od / 2 ? hi : null;
  }

  function section(od, smys, input) {
    if (input.component) return {};
    const { tension, moment, density, weight } = input;
    const area = d => Math.PI * d ** 2 / 4;
    const installation = tension || moment ? floorWall(od, t => {
      const bore = od - 2 * t;
      const z = Math.PI * (od ** 4 - bore ** 4) / (32 * od);
      return t > 0 && tension * 1000 / (area(od) - area(bore)) + moment * 1e6 / z <= 0.6 * smys;
    }) : 0;
    const bed = floorWall(od, t => {
      const fluid = area(od - 2 * t);
      return (7850 * (area(od) - fluid) + density * fluid - 1025 * area(od)) / 1e6 >= weight;
    });
    return { installation, weight: bed };
  }

  // A change of DNV resistance factor is equivalent to scaling demand for
  // that check alone. Never extrapolate if this takes a load out of range.
  function evaluate(index, grade, query, input, floors, answer) {
    const inner = input.component === 'inner';
    const high = input.safety === 'high';
    const pressureLoad = query.pressure_mpa * (1.308 / 1.138);
    const externalLoad = query.depth_m * (1.26 / 1.14);
    const outsidePressure = pressureLoad > index.pressures_mpa.at(-1);
    const outsideDepth = externalLoad > index.depths_m.at(-1);
    // The lookup needs both coordinates even when only one axis is used.
    // Keep the other coordinate valid and refuse that check below.
    const scaled = high && table.lookup(index, grade, {
      ...query, required_only: true,
      pressure_mpa: outsidePressure ? query.pressure_mpa : pressureLoad,
      depth_m: outsideDepth || inner ? query.depth_m : externalLoad,
    });
    const reasons = [];
    let open = false;
    const candidates = [];
    const values = index.checks.map((check, i) => {
      const pressure = check.state === 'pressure';
      const dnv = check.code === 'DNV-ST-F101';
      if ((!pressure && inner) || (input.arrestors && check.state === 'propagation')) {
        reasons[i] = inner ? 'dry annulus, no sea load' : 'separate arrestors assumed';
        return null;
      }
      const source = dnv && high ? scaled : answer;
      const outside = dnv && high && (pressure ? outsidePressure : outsideDepth);
      const t = source.required_mm[i];
      // Reserve loss on the remaining section. DNV t1 also loses fabrication tolerance.
      const nominal = t === null ? null : t + input.ca / (dnv && check.state !== 'propagation' ? 0.875 : 1);
      if (outside || t === null || nominal >= answer.od_mm / 2) {
        open = true;
        reasons[i] = outside ? 'class-adjusted load outside the grid' : source.reasons[i] || 'no bore remains';
        return null;
      }
      if (!check.api_proxy) candidates.push({ driver: check.state, code: check.code, wall: nominal });
      return nominal;
    });
    const interpolated = [answer, scaled].some(a => a && a.interpolated.some(axis => !inner || axis !== 'depth_m'));
    const unresolved = { driver: 'unresolved', wall: null, open: true, values, reasons, floors, interpolated };
    if (!candidates.some(c => c.driver === 'pressure')) return { ...unresolved, noPressure: true };
    for (const [driver, wall] of Object.entries(floors)) {
      if (wall === null) return unresolved;
      candidates.push({ driver, wall });
    }
    const first = candidates.sort((a, b) => b.wall - a.wall)[0];
    // Even when the minimum propagation wall is in range, increasing it
    // to meet another criterion can invalidate the propagation equation.
    const ratio = answer.od_mm / (first.wall - input.ca);
    const propagationOutside = values[5] !== null && !(ratio > 15 && ratio < 45);
    return { ...first, open: open || propagationOutside, propagationOutside, values, reasons, floors, interpolated };
  }

  function screen(index, grade, query, input, answer = table.lookup(index, grade, query)) {
    if (!answer.required_mm) return null;
    const floors = section(answer.od_mm, index.grades[query.grade].smys_mpa, input);
    return evaluate(index, grade, query, input, floors, answer);
  }

  // Same lookup and ranking for the cursor and every cell. Avoid computing
  // the full catalogue of purchasable walls at each map point.
  function grid(index, grade, query, input, floors) {
    return index.depths_m.map(depth_m => index.pressures_mpa.map(pressure_mpa => {
      const q = { ...query, depth_m, pressure_mpa, required_only: true };
      return evaluate(index, grade, q, input, floors, table.lookup(index, grade, q));
    }));
  }

  return { presets, screen, grid };
}));
