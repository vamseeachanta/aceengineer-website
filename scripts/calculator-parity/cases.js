'use strict';

// Calculator parity cases (PRO-100): the same case through a calculator page's
// engine, its MCP tool and the digitalmodel function the tool ports.
// Deterministic: a fixed seed and fixed limit cases. Writes cases.json beside
// this file; scripts/calculator-parity/generate.py adds the digitalmodel values.
//
//   node scripts/calculator-parity/cases.js

const fs = require('fs');
const path = require('path');

const SEED = 20261220;

function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Round so that the JSON values the three engines read are exact decimals.
const round = (x, digits) => Number(x.toFixed(digits));

function buildCases(seed = SEED) {
  const rand = mulberry32(seed);
  const uniform = (lo, hi, digits) => round(lo + (hi - lo) * rand(), digits);
  const pick = list => list[Math.floor(rand() * list.length)];

  // Wall thickness page (B31.4 minimum wall) against pipe_wall_thickness b31_4.
  // External pressure 0: the page credits it, the tool and digitalmodel do not.
  const wall = [
    { D: 0.3239, SMYS: 450, P_internal: 15, F: 0.72, CA: 0.003 }, // page default
    { D: 0.0603, SMYS: 241, P_internal: 1, F: 0.72, CA: 0 }, // small, low pressure
    { D: 1.2192, SMYS: 555, P_internal: 30, F: 0.72, CA: 0.006 }, // large, high pressure
    { D: 0.508, SMYS: 360, P_internal: 10, F: 0.5, CA: 0.001 }, // low design factor
  ];
  while (wall.length < 24) {
    wall.push({
      D: uniform(0.1, 1.2, 4), SMYS: uniform(240, 555, 1), P_internal: uniform(1, 30, 3),
      F: uniform(0.4, 0.72, 3), CA: uniform(0, 0.006, 4),
    });
  }

  // Wall thickness page elastic collapse against pipe_collapse elastic pressure.
  const collapse = [
    { D: 0.3239, t: 0.0191, SMYS: 450, E: 207000, nu: 0.3 }, // page default
    { D: 0.1683, t: 0.0254, SMYS: 552, E: 207000, nu: 0.3 }, // thick wall, D/t 6.6
    { D: 1.0668, t: 0.0127, SMYS: 360, E: 207000, nu: 0.3 }, // thin wall, D/t 84
    { D: 0.6096, t: 0.02, SMYS: 450, E: 200000, nu: 0.29 }, // other modulus
  ];
  while (collapse.length < 24) {
    const D = uniform(0.1, 1.2, 4);
    collapse.push({ D, t: round(D / uniform(10, 80, 2), 5), SMYS: uniform(240, 555, 1), E: 207000, nu: 0.3 });
  }

  // On-bottom stability page against stability_weight with gamma_sc = 1.
  const obs = [
    { W_s: 1000, F_H: 124.45, F_L: 38.03, mu: 0.6 }, // forces near the page default
    { W_s: 500, F_H: 270, F_L: 50, mu: 0.6 }, // utilisation 1.0 on both forms
    { W_s: 300, F_H: 400, F_L: 250, mu: 0.3 }, // far above 1.0
    { W_s: 2000, F_H: 20, F_L: 0, mu: 0.9 }, // no lift
  ];
  while (obs.length < 24) {
    const W_s = uniform(200, 3000, 2);
    obs.push({ W_s, F_H: uniform(10, 900, 2), F_L: uniform(0, 0.9 * W_s, 2), mu: uniform(0.2, 1.0, 3) });
  }

  // Fatigue life page (DNV-RP-C203 2011) against sn_fatigue_life: one stress block.
  const CLASSES = ['B1', 'B2', 'C', 'C1', 'C2', 'D', 'E', 'F', 'F1', 'F3', 'G', 'W1', 'W2', 'W3'];
  const ENVIRONMENTS = ['air', 'seawater_cp', 'free_corrosion'];
  const sn = [
    { cls: 'D', env: 'air', t_mm: 25, S: 100 }, // reference thickness, below the knee
    { cls: 'F', env: 'seawater_cp', t_mm: 40, S: 30 }, // thickness correction, above the knee
    { cls: 'C', env: 'free_corrosion', t_mm: 60, S: 200 }, // single slope
    { cls: 'W3', env: 'air', t_mm: 25, S: 600 }, // high stress: low-cycle region
    { cls: 'B1', env: 'air', t_mm: 16, S: 900 }, // B1 itself at high stress
  ];
  for (const env of ENVIRONMENTS) {
    for (let i = 0; i < 9; i++) {
      sn.push({ cls: pick(CLASSES), env, t_mm: uniform(8, 100, 1), S: uniform(10, 500, 2) });
    }
  }

  // Decline page rate equation against the decline_and_eur rate and digitalmodel monthly_rate.
  const decline = [
    { qi: 1000, Di: 0.3, b: 0, month: 12 },
    { qi: 1000, Di: 0.3, b: 1, month: 12 },
    { qi: 1000, Di: 0.3, b: 0.5, month: 12 },
    { qi: 50, Di: 2.0, b: 0, month: 120 }, // steep decline, long horizon
  ];
  while (decline.length < 24) {
    decline.push({
      qi: uniform(10, 20000, 2), Di: uniform(0.02, 1.5, 4), b: pick([0, 0.3, 0.5, 0.8, 1]),
      month: Math.floor(1 + rand() * 240),
    });
  }

  return { seed, wall, collapse, obs, sn, decline };
}

module.exports = { SEED, buildCases, mulberry32 };

if (require.main === module) {
  const out = path.join(__dirname, 'cases.json');
  fs.writeFileSync(out, `${JSON.stringify(buildCases(), null, 1)}\n`);
  process.stdout.write(`wrote ${out}\n`);
}
