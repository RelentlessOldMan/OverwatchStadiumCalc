// Build search engine: pure functions, no DOM (also runs under node for tests).
// HEROES is injected by tools/build_report.py: {key: data/<key>.json}.

const SCEN = [
  {key: 'visor',    name: 'Super Visor',                     sub: 'Rifle damage in the visor window after Helix', unit: 'dmg', visor: true},
  {key: 'visorCg',  name: 'Super Visor + Chaingun',          sub: 'Visor at the end of a full magazine; Helix keeps your stacks', unit: 'dmg', visor: true},
  {key: 'sus',      name: 'Sustained DPS',                   sub: 'Empty magazine, reload, repeat', unit: 'DPS'},
  {key: 'susCg',    name: 'Sustained DPS + Chaingun',        sub: 'Stacks rebuild every magazine', unit: 'DPS'},
];
// Item vector fields
const NF = 8; // 0 wp, 1 as, 2 ammo, 3 crit, 4 ap, 5 hardlight wp (visor), 6 kitsune flat, 7 no-visor-needed
const STAT_FIELD = {wp: 0, as: 1, ap: 4};

function itemVec(it, P) {
  const s = it.stats, m = it.model || {}, v = new Float64Array(NF);
  v[0] = s.wp || 0;
  v[1] = (s.as || 0) + ((P.jammer && m.onHitAS) || 0);
  v[2] = s.ammo || 0;
  v[3] = s.crit || 0;
  v[4] = s.ap || 0;
  v[5] = (P.hardlight && m.afterAbilityWP) || 0;
  v[6] = m.afterAbilityFlat || 0;
  v[7] = m.noVisorAim ? 1 : 0;
  return v;
}

// Sum of Chaingun stacks over n shots starting at S0 stacks (cap 100); the continuous form integrates.
function stackSum(S0, n, discrete) {
  if (n <= 0) return 0;
  if (discrete) {
    const m = Math.max(0, Math.min(n, 101 - S0));
    return m * S0 + m * (m - 1) / 2 + (n - m) * 100;
  }
  const m = Math.max(0, Math.min(n, 100 - S0));
  return m * S0 + m * m / 2 + (n - m) * 100;
}

// Scores for every SCEN entry from summed item vector st.
function evalAll(st, P, out) {
  // Weapon Power and Attack Speed cap at 100% in game
  const r = P.rate * (1 + Math.min(100, st[1]) / 100);
  const M = Math.floor(P.mag * (1 + st[2] / 100));
  const wpm = 1 + Math.min(100, st[0]) / 100;
  // visor window: auto-aimed body shots
  let n = P.discrete ? Math.ceil(r * P.window - 1e-9) : r * P.window;
  n = Math.min(n, M);
  const vm = wpm + st[5] / 100;
  const kit = st[6] * (1 + st[4] / 100);
  if (st[7] > 0) { out[0] = out[1] = -Infinity; }
  else {
    out[0] = P.dmg * vm * n + kit;
    // Chaingun: firing Helix keeps the stacks, so fire it late in the magazine with just enough ammo left
    const S0 = Math.min(100, Math.max(0, M - n));
    out[1] = P.dmg * (vm * n + 0.005 * stackSum(S0, n, P.discrete)) + kit;
  }
  // sustained
  // only hits do damage (Chaingun stacks build on every shot fired); headshot % is a share of the hits
  const critMul = (P.acc === undefined ? 1 : P.acc / 100) * (1 + (P.hs / 100) * (P.critMult + st[3] / 100 - 1));
  const cycle = M / r + P.reload;
  out[2] = P.dmg * critMul * wpm * M / cycle;
  out[3] = P.dmg * critMul * (wpm * M + 0.005 * stackSum(0, M, true)) / cycle;
}

// obj: {stat:'wp'|'as'|'ap'} or {scen: index into SCEN}.
// Returns the best build for every budget (in 250 steps) up to the most a full build can cost.
function search(data, P, obj) {
  const vp = obj.stat ? {...P, jammer: false, hardlight: false} : P;
  // fields the objective can use; all scores rise with each of them (field 7 only lowers)
  const comps = obj.stat ? [STAT_FIELD[obj.stat]] : [0, 1, 2, 3, 4, 5, 6];
  const useful = obj.stat ? comps : [0, 1, 2, 3, 5, 6];
  let items = data.items.map(it => ({it, v: itemVec(it, vp)})).filter(x => useful.some(c => x.v[c] > 0));
  const sum = v => comps.reduce((a, c) => a + v[c], 0);
  items.sort((a, b) => a.it.cost - b.it.cost || sum(b.v) - sum(a.v));
  const K = items.length, BIN = 250, NS = SCEN.length;
  const V = items.map(x => x.v), C = items.map(x => x.it.cost), G = items.map(x => !!x.it.gadget);
  // Item j dominates i when it is no dearer, at least as good on every field, and swapping i for j
  // keeps the build legal. A build holding i but not j is never better than the same build with j,
  // so i is only tried once all of its dominators are already in the build.
  const dom = V.map((vi, i) => {
    const d = [];
    for (let j = 0; j < i; j++) {
      if (C[j] > C[i] || (G[j] && !G[i]) || V[j][7] > vi[7]) continue;
      if (comps.every(c => V[j][c] >= vi[c])) d.push(j);
    }
    return d;
  });
  const maxCost = [...C].sort((a, b) => b - a).slice(0, P.slots).reduce((a, b) => a + b, 0);
  const nb = (maxCost / BIN | 0) + 1;
  const bestS = new Float64Array(nb).fill(-Infinity), bestC = new Array(nb);
  const st = new Float64Array(NF), out = new Float64Array(NS), idx = [], chosen = new Uint8Array(K);
  const sf = obj.stat ? STAT_FIELD[obj.stat] : -1;
  let count = 0;
  (function rec(start, depth, g, cost) {
    count++;
    let score;
    if (sf >= 0) score = Math.min(100, st[sf]); else { evalAll(st, P, out); score = out[obj.scen]; }
    const b = cost / BIN | 0;
    if (score > bestS[b]) { bestS[b] = score; bestC[b] = idx.slice(); }
    if (depth === P.slots) return;
    for (let i = start; i < K; i++) {
      if (G[i] && g) continue;
      const d = dom[i];
      let ok = true;
      for (let k = 0; k < d.length; k++) if (!chosen[d[k]]) { ok = false; break; }
      if (!ok) continue;
      const v = V[i];
      for (let f = 0; f < NF; f++) st[f] += v[f];
      idx.push(i); chosen[i] = 1;
      rec(i + 1, depth + 1, g || G[i], cost + C[i]);
      idx.pop(); chosen[i] = 0;
      for (let f = 0; f < NF; f++) st[f] -= v[f];
    }
  })(0, 0, false, 0);
  // best within each budget = running max over cost; strict > keeps the cheaper build on ties
  const res = new Array(nb);
  let bs = -Infinity, bc = null;
  for (let b = 0; b < nb; b++) {
    if (bc === null ? bestS[b] > -Infinity : bestS[b] > bs + 1e-9 * Math.abs(bs) + 1e-9) { bs = bestS[b]; bc = bestC[b]; }
    res[b] = {score: bs, combo: bc};
  }
  const at = money => res[Math.max(0, Math.min(nb - 1, Math.floor(money / BIN)))];
  return {items, res, at, BIN, nb, maxCost, count};
}

function buildInfo(R, combo, P) {
  const st = new Float64Array(NF); let cost = 0;
  const its = combo.map(i => R.items[i]);
  for (const x of its) { for (let f = 0; f < NF; f++) st[f] += x.v[f]; cost += x.it.cost; }
  its.sort((a, b) => b.it.cost - a.it.cost);
  return {st, cost, its: its.map(x => x.it), mag: Math.floor(P.mag * (1 + st[2] / 100))};
}

if (typeof module !== 'undefined') module.exports = {SCEN, NF, itemVec, stackSum, evalAll, search, buildInfo};
