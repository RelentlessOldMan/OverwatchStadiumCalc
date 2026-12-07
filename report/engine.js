// Build search engine: pure functions, no DOM (also runs under node for tests).
// HEROES is injected by tools/build_report.py: {key: data/<key>.json}.

const SCEN = [
  {key: 'visor',    name: 'Super Visor',                     sub: 'Rifle damage in the visor window after Helix', unit: 'dmg', visor: true},
  {key: 'visorCg',  name: 'Super Visor + Chaingun',          sub: 'Visor at the end of a full magazine; Helix keeps your stacks', unit: 'dmg', visor: true},
  {key: 'sus',      name: 'Sustained DPS',                   sub: 'Empty magazine, reload, repeat', unit: 'DPS'},
  {key: 'susCg',    name: 'Sustained DPS + Chaingun',        sub: 'Stacks rebuild every magazine', unit: 'DPS'},
];
// Item vector fields
const NF = 27; // 0 wp, 1 as, 2 ammo, 3 crit, 4 ap, 5 hardlight wp (visor), 6 kitsune flat, 7 no-visor-needed,
                // 8 flat Health + Armor + Shields, 9 % Health, Armor, Shields (% items add together, checked in game),
                // 10 Life from credits spent (lifePerK per 1,000), 11 ability cooldown reduction %,
                // 12 % Cryo-Freeze duration, 13 conditional WP, 14 conditional AP (P.cond: Superflexor stacks etc.),
                // 15 % Max Ammo back per ability use, 16 % ammo back per Helix, 17 % WP for 3s per ability use (stacks 3),
                // Tank Shredder only: 18 % of armor's reduction ignored, 19 % AS while hitting armor, 20 % damage per 100 bonus
                // Life the target has, 21 % damage to targets below 30% Life, 22 % of the target's current Life per hit
                // after an ability (3 hits), 23 % damage to barriers, 24 % chance a hit on a barrier gives back 1 ammo,
                // Biotic Field only: 25 % Biotic Field duration, 26 s off the Biotic Field cooldown per Helix hit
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
  // Life also rises P.lifePerK per 1,000 credits spent (checked in the armory), folded into the flat Life so the
  // search's dominance check still holds; field 10 keeps the spend part alone for the free first P.lifeFree credits.
  v[10] = (P.lifePerK || 0) * it.cost / 1000;
  v[8] = (s.hp || 0) + (s.armor || 0) + (s.shields || 0) + v[10];
  v[9] = s.lifepct || 0;
  v[11] = s.cdr || 0;
  v[12] = m.cubeDur || 0;
  v[13] = (P.cond && m.cond && m.cond.wp) || 0;
  v[14] = (P.cond && m.cond && m.cond.ap) || 0;
  v[15] = m.abilityAmmo || 0;
  v[16] = m.helixAmmo || 0;
  v[17] = m.afterAbilityWP || 0;
  v[18] = m.armorPierce || 0;
  v[19] = m.vsShieldAS || 0;
  v[20] = m.perBonusLife || 0;
  v[21] = m.lowLifeDmg || 0;
  v[22] = m.pctCurLife || 0;
  v[23] = m.barrierDmg || 0;
  v[24] = m.barrierAmmo || 0;
  v[25] = m.fieldDur || 0;
  v[26] = m.helixFieldCd || 0;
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

// Full Rotation (Soldier: 76, P.rot): shot-by-shot over a fight. You fire nonstop and use Helix and Biotic Field the moment
// they're ready (checked at each shot, so never during a reload). Helix does its damage (x Ability Power) and, with Super
// Visor, gives P.window seconds of auto-aim: every shot hits the body (No Visor Needed: no auto-aim, +25% AS, +35% crit
// damage). Each ability use: Mark of the Kitsune's next hit, Commander's Clip ammo, Hardlight's 3s WP stack; Helix also
// gives Pulse Converter's ammo. Chaingun stacks (P.rot.cg) build every shot, survive Helix and reset on reload.
// With a target K (Tank Shredder: {h, a, s, bonus, barrier: {hp, cd, dur} or null}; h includes the bonus) the damage goes into it
// instead: its barrier first (when it has one), then armor (R.tank.armorDR % less damage per hit; damage over time ignores it),
// then shields, then health; when it dies a fresh one
// stands in, and the score is the target's Life (not barrier) removed per second.
function rotationOf(st, P, K) {
  const R = P.rot, T = R.fight, cdr = 1 - Math.min(100, st[11]) / 100, ap = 1 + (st[4] + st[14]) / 100;
  const M = Math.floor(P.mag * (1 + st[2] / 100)), gapAS = as => 1 / (P.rate * (1 + Math.min(100, as) / 100)), gap = gapAS(st[1]);
  const hit = P.acc / 100, crit = P.critMult + st[3] / 100 - 1, nva = st[7] > 0;
  const normal = hit * (1 + P.hs / 100 * crit), nvaMul = hit * (1 + P.hs / 100 * (crit + 0.35));
  let t = 0, ammo = M, stacks = 0, dmg = 0, helixAt = 0, fieldAt = 0, visorEnd = -1, kit = false, tt = 0;
  // powers beyond Super Visor and Chaingun (R.pw, numbers in R.pwv): Cratered and Double Helix add to Helix; Track and Field
  // speeds cooldowns while you sprint (all fight with Run and Gun, which lets you shoot while sprinting; else only during reloads)
  // and with Run and Gun gives ammo while you shoot; Aura Cloud makes your Biotic Field hurt the enemy in it,
  // Hunker Down adds a half field on every Helix; Biotic Bullseye gives ammo for crits in a field and stretches the field
  const pw = R.pw || {}, pv = R.pwv || {};
  const helixMul = (1 + (pw.cratered ? 0.15 * pv.helixExplosion / R.helixDmg : 0)) * (1 + (pw.doubleHelix ? 0.3 : 0));
  const tfAll = pw.trackField && pw.runGun, tfReload = pw.trackField && !pw.runGun;
  const cdMul = cdr / (tfAll ? 1.75 : 1), regen = tfAll ? 0.15 * M : 0, critHit = hit * P.hs / 100;
  const auraDps = pw.auraCloud ? pv.fieldHeal * ap * pv.auraIn / 100 : 0;
  let fieldEnd = -1, fieldExt = 0, hunkerEnd = -1;
  // pv.engage > 0: shoot that long, then run pv.runTime to the next target (reloading on the way); time counts only while
  // shooting, so the run moves every cooldown forward (1.75x with Track and Field) and leaves the field behind
  const eng = pv.engage > 0 ? pv.engage : Infinity, runCd = (pv.runTime || 0) * (pw.trackField ? 1.75 : 1);
  let nextRun = eng;
  // the target: L its full Life, a/h armor and health left, bar the barrier left (barAt: when it comes back)
  const B = K && K.barrier, L = K ? K.h + K.a + K.s : 0, armorMul = K ? 1 - R.tank.armorDR / 100 * (1 - Math.min(100, st[18]) / 100) : 1;
  const volM = K ? 1 + Math.min(30, st[20] * K.bonus / 100) / 100 : 1, barM = 1 + st[23] / 100, low = 1 + st[21] / 100;
  let a = K ? K.a : 0, s = K ? K.s : 0, h = K ? K.h : 0, bar = 0, barAt = B ? 0 : Infinity, barEnd = -1;
  // x damage into the target; weapon damage gets Volskaya, damage over time skips armor
  const hurt = (x, weapon, dot) => {
    if (!K) { dmg += x; return; }
    if (bar > 0) { bar -= x * barM; return; }
    if (weapon) x *= volM;
    if (a + s + h < 0.3 * L) x *= low;
    if (a > 0 && !dot) { const e = x * armorMul; if (e <= a) { a -= e; dmg += e; return; } dmg += a; x = (e - a) / armorMul; a = 0; }
    if (s > 0) { if (x <= s) { s -= x; dmg += x; return; } dmg += s; x -= s; s = 0; }
    if (x < h) { h -= x; dmg += x; } else { dmg += h; a = K.a; s = K.s; h = K.h; }
  };
  const hl = [];   // Hardlight stack end times
  const use = () => { kit = st[6] > 0; tt = st[22] > 0 ? 3 : 0; ammo = Math.min(M, ammo + M * st[15] / 100); if (st[17]) { hl.push(t + 3); if (hl.length > 3) hl.shift(); } };
  // jump from event to event (an ability ready, the visor ending, a Hardlight stack ending, the magazine running out):
  // between events every shot has the same multiplier except the Chaingun stacks, which climb by one a shot
  while (t < T) {
    if (t >= barAt) { bar = B.hp; barAt = t + B.cd; barEnd = t + B.dur; }
    if (t >= barEnd) bar = 0;
    if (t >= nextRun) {
      nextRun = t + eng; helixAt -= runCd; fieldAt -= runCd; fieldEnd = hunkerEnd = -1;
      barAt -= pv.runTime; barEnd -= pv.runTime; ammo = M; stacks = 0;
    }
    if (t >= helixAt) {
      helixAt = t + R.helixCd * cdMul; hurt(R.helixDmg * ap * helixMul); if (R.visor) visorEnd = t + P.window; use(); ammo = Math.min(M, ammo + M * st[16] / 100);
      if (pw.hunkerDown) hunkerEnd = t + pv.fieldDur / 2;
    }
    if (t >= fieldAt) { fieldAt = t + R.fieldCd * cdMul; use(); fieldEnd = t + pv.fieldDur; fieldExt = 0; }
    let n = 0, E = Math.min(T, helixAt, fieldAt, barAt, bar > 0 ? barEnd : T, fieldEnd > t && (pw.bioticBullseye || pw.auraCloud) ? fieldEnd : T, hunkerEnd > t ? hunkerEnd : T, nextRun);
    const inField = t < fieldEnd, inHunker = t < hunkerEnd;
    for (const e of hl) if (e > t) { n++; E = Math.min(E, e); }
    const inVisor = t < visorEnd;
    if (inVisor) E = Math.min(E, visorEnd);
    const as = st[1] + ((a > 0 || s > 0) && bar <= 0 ? st[19] : 0);   // Shieldbuster: faster while you're hitting armor or shields
    const g = inVisor && nva ? gapAS(as) * (1 + Math.min(100, as) / 100) / (1 + Math.min(100, as + 25) / 100) : K ? gapAS(as) : gap;
    const mul = P.dmg * (!inVisor ? normal : nva ? nvaMul : 1), w = 1 + Math.min(100, st[0] + st[13] + n * st[17]) / 100;
    // a hit on a barrier can give back ammo (Salvaged Slugs)
    const cost = bar > 0 ? 1 - st[24] / 100 * (inVisor && !nva ? 1 : hit) : 1;
    // ammo used per shot, less Track and Field's ammo over time and Biotic Bullseye's ammo for crits (the visor hits the body)
    const bull = pw.bioticBullseye && (inField || inHunker) && !inVisor ? critHit : 0, net = cost - regen * g - bull * 0.2 * M;
    let k = Math.max(1, Math.min(net > 0 ? Math.floor(ammo / net + 1e-9) : Infinity, Math.ceil((E - t) / g - 1e-9)));   // shots before the next event
    if (K) {   // ...or before the target's next layer (barrier, armor, health, 30% Life, death), at this shot's damage
      const per = mul * (w + (R.cg ? 0.005 * stacks : 0));
      const life = a + s + h, lowNow = life < 0.3 * L;
      const left = bar > 0 ? bar / barM : a > 0 ? a / armorMul / volM : (lowNow ? (s > 0 ? s : h) / low : Math.min(s > 0 ? s : Infinity, life - 0.3 * L)) / volM;
      k = Math.max(1, Math.min(k, Math.ceil(left / per - 1e-9)));
    }
    hurt(mul * (k * w + (R.cg ? 0.005 * stackSum(stacks, k, true) : 0)), true);
    if (kit) { hurt(st[6] * ap, true); kit = false; }   // lands on your next hit
    // Three-Tap Tommygun: your next 3 hits each add a % of the target's current Life, over time
    if (tt && K && bar <= 0) { for (; tt > 0; tt--) hurt(st[22] / 100 * (a + s + h), false, true); }
    if (R.cg) stacks = Math.min(100, stacks + k);
    if (auraDps) hurt(auraDps * k * g * ((inField ? 1 : 0) + (inHunker ? 0.5 : 0)), false, true);
    if (bull && inField) { const x = Math.min(5 - fieldExt, k * bull * 0.5); fieldExt += x; fieldEnd += x; }
    t += k * g; ammo = Math.min(M, ammo - k * net);
    if (ammo < 1) { if (auraDps) hurt(auraDps * P.reload * ((t < fieldEnd ? 1 : 0) + (t < hunkerEnd ? 0.5 : 0)), false, true); if (tfReload) { helixAt = Math.max(t, helixAt - 0.75 * P.reload); fieldAt = Math.max(t, fieldAt - 0.75 * P.reload); }
      t += P.reload; ammo = M; stacks = 0; }
  }
  return dmg / T;
}

// Max Life of a build, fitted to 18 armory readings for Mei (all within 3):
// (base + flat + P.lifePerK per 1,000 credits spent above P.lifeFree) x (1 + sum of % items + P.lifePerAP % per 1% AP
// from a Permafrost-style power). Fits 27 armory readings for Mei within 1.
// Biotic Field (Soldier): healing per second to an ally standing in it (with Aura Cloud, also the damage to an enemy in it):
// base healing x Ability Power x the share of the time a field is up. A field lasts its duration (+% duration items), plus 0.5s
// per crit you land in it with Biotic Bullseye (up to 5s; crits = shots x Accuracy x Headshots, firing nonstop with reloads).
// It comes back after its cooldown x (1 - CDR), counted from when you place it; each Helix hit takes Battery Pack's 1s off,
// with Helix used whenever ready.
function fieldOf(st, P, detail) {
  const R = P.rot, pv = R.pwv, cdr = 1 - Math.min(100, st[11]) / 100, ap = 1 + (st[4] + st[14]) / 100;
  const dur0 = pv.fieldDur * (1 + st[25] / 100);
  let ext = 0;
  if (R.bullseye) {
    const r = P.rate * (1 + Math.min(100, st[1]) / 100), M = Math.floor(P.mag * (1 + st[2] / 100));
    const k = 0.5 * r * M / (M + P.reload * r) * P.acc / 100 * P.hs / 100;   // seconds added per second of field
    ext = k >= 1 ? 5 : Math.min(5, k * dur0 / (1 - k));
  }
  const c0 = R.fieldCd * cdr, cd = c0 / (1 + st[26] / (R.helixCd * cdr)), up = Math.min(1, (dur0 + ext) / cd);
  const v = pv.fieldHeal * ap * up;
  return detail ? {v, up, dur: dur0 + ext, ext, cd} : v;
}

function lifeOf(st, P) {
  const free = Math.min(st[10], (P.lifePerK || 0) * (P.lifeFree || 0) / 1000);
  return (P.life + st[8] - free) * (1 + (st[9] + (P.lifePerAP || 0) * st[4]) / 100);
}

// Share of the time spent in the ice block (Cryo-Freeze) when it's used as soon as it's ready:
// duration / (duration + cooldown), with the cooldown starting when the block ends, % cooldown reductions added
// together. Gadget activations (e.g. Refresher) aren't modelled. P.cubeDur / P.cubeCd are the base numbers.
function stallOf(st, P) {
  const D = P.cubeDur * (1 + st[12] / 100), C = P.cubeCd * Math.max(0, 1 - st[11] / 100);
  return Math.min(0.95, D / (D + C));
}
// Stall + Health: how much damage it takes to kill you when damage (P.enemyDps) only lands outside the block and the
// block heals P.cubeHeal per second, scaled by Ability Power (Cryo-Freeze is listed under Ability Power). Over one
// block-and-cooldown cycle you lose enemyDps x cooldown and get back heal x duration, so the Life lasts
// Life / ((1 - block share) - heal per cycle / (enemyDps x cycle)) of the enemy's damage. If the block heals all of it
// back, you never die; that's capped at 20x Life so the search can still rank builds.
function stallScore(st, P, kind) {
  const u = stallOf(st, P), L = lifeOf(st, P);
  if (kind === 1) return 100 * u + L * 1e-6;
  const D = P.cubeDur * (1 + st[12] / 100), C = P.cubeCd * Math.max(0, 1 - st[11] / 100);
  const heal = (P.cubeHeal || 0) * D * (1 + Math.min(100, st[4] + st[14]) / 100);
  const net = (1 - u) - (P.enemyDps > 0 ? heal / (P.enemyDps * (D + C)) : 0);
  return L / Math.max(0.05, net);
}

// Output index for heroes without measured weapon numbers, 100 = no items. Weapon output scales with
// (1 + WP)(1 + AS) and ability output with (1 + AP) x uses per second, which is 1 / (1 - CDR) when the cooldown is
// most of the cycle. w = share of the hero's output that comes from the weapon with no items (from base.outputs).
// WP, AS and AP cap at 100% like the stat build types; ammo, reloads, crits and cast times are left out.
// asBase: Attack Speed a power gives while fighting (Pharah's Speed Kills at full stacks); 100 stays "no items" with it.
function outputOf(st, w, asBase = 0) {
  const wpn = (1 + Math.min(100, st[0] + st[13]) / 100) * (1 + Math.min(100, st[1] + asBase) / 100) / (1 + asBase / 100);
  const abl = (1 + Math.min(100, st[4] + st[14]) / 100) / Math.max(0.2, 1 - st[11] / 100);
  return 100 * (w * wpn + (1 - w) * abl);
}

// Rocket DPS for a hero with base.rockets (Pharah) over a fight of P.rk.fight seconds: (1 + WP) x damage of the shots /
// fight. A rocket does rk.hit on a direct hit (rk.direct of normal shots) and rk.splash on average otherwise (misses
// and splash falloff); with Triple Volley each ability use makes the next shot 3 rockets at 40% (rk.directV direct). Shots are rk.gap / (1 + AS, Speed Kills included) apart, and every rk.mag shots
// that use ammo add a rk.reload pause that Attack Speed doesn't shorten (measured in the range); volley shots use no
// ammo. An ability can be used again cooldown x (1 - CDR) after it ends (x.delay, the time it takes); uses in the fight =
// charges you start with + fight / that. With Cyclic Salvo, rk.direct of the normal shots and rk.directV of each volley's
// 3 rockets are direct hits, each taking 1s off every cooldown (each volley rocket counts: checked in game).
function rocketOf(st, P) {
  const rk = P.rk, cdr = Math.max(0, 1 - st[11] / 100);
  const dmg = (wp, as, c) => {
    const g = rk.gap / (1 + as / 100), r = rk.reload / rk.mag;   // seconds per shot, and reload time per ammo shot
    let shots = rk.fight / (g + r), volley = 0;
    // volleys save ammo, so more shots; with Cyclic Salvo more shots mean more volleys: settle it in a few rounds
    for (let k = 0; k < 8; k++) {
      // Cyclic Salvo: cooldowns run (1 + direct hits per second) times as fast
      const hits = rk.salvo ? rk.direct * (shots - volley) + 3 * (rk.directV ?? rk.direct) * volley : 0;
      const speed = 1 + hits / rk.fight;
      const uses = rk.volley ? rk.abilities.reduce((a, x) => a + (x.charges || 1) + rk.fight / ((x.delay || 0) + x.cd * c / speed), 0) : 0;
      volley = Math.min(uses, shots);
      shots = (rk.fight + volley * r) / (g + r);
    }
    const rocket = d => d * rk.hit + (1 - d) * rk.splash;
    return (1 + wp / 100) * ((shots - volley) * rocket(rk.direct) + volley * 1.2 * rocket(rk.directV ?? rk.direct)) / rk.fight;
  };
  return dmg(Math.min(100, st[0] + st[13]), Math.min(100, st[1] + (P.powerAS || 0)), cdr);
}

// obj: {stat:'wp'|'as'|'ap'}, {out: weapon share 0..1}, {rocket: true}, {life: true}, {stall: 1 (block share, Health breaks ties) | 2 (Stall + Health)}
// {rot: true} (Full Rotation) or {scen: index into SCEN}.
// Returns the best build for every budget (in 250 steps) up to the most a full build can cost.
// part {w, W}: score only every W-th branch (from the w-th), for one of W workers; merge() puts the parts together
function search(data, P, obj, part) {
  // Full Rotation keeps Weapon Jammer's on-hit Attack Speed (you're hitting all fight)
  const vp = obj.scen === undefined && !obj.rot ? {...P, jammer: false, hardlight: false, cond: obj.out !== undefined && P.cond} : obj.rot ? {...P, hardlight: false} : P;
  // fields the objective can use; all scores rise with each of them (field 7 only lowers)
  const lifeC = P.lifePerAP ? [8, 9, 4] : [8, 9];
  const comps = obj.stat ? [STAT_FIELD[obj.stat]] : obj.life ? lifeC : obj.stall ? [...lifeC, 11, 12] :
    obj.rocket ? (P.rk.volley ? [0, 1, 11, 13] : [0, 1, 13]) : obj.field ? [4, 11, 14, 25, 26, ...(P.rot.bullseye ? [1, 2] : [])] : obj.rot ? [0, 1, 2, 3, 4, 6, 11, 13, 14, 15, 16, 17, ...(obj.tank ? tankFields(P.tank) : []), ...(obj.bal ? lifeC : [])] :
    obj.out !== undefined ? [0, 1, 4, 11, 13, 14].filter(c => obj.out > 0 || ![0, 1, 13].includes(c)).filter(c => obj.out < 1 || ![4, 11, 14].includes(c)) : [0, 1, 2, 3, 4, 5, 6];
  const useful = obj.scen === undefined ? comps : [0, 1, 2, 3, 5, 6];
  let items = data.items.map(it => ({it, v: itemVec(it, vp)})).filter(x => useful.some(c => x.v[c] > 0));
  const sum = v => comps.reduce((a, c) => a + v[c], 0);
  // equal items: Shields or Armor before plain Health (both beat Health in play), so e.g. First Aid Kit wins over Exo Springs
  const sa = x => (x.it.stats && (x.it.stats.shields || 0) + (x.it.stats.armor || 0)) || 0;
  items.sort((a, b) => a.it.cost - b.it.cost || sum(b.v) - sum(a.v) || sa(b) - sa(a));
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
  let count = 0, pc = 0;
  (function rec(start, depth, g, cost) {
    if (part && depth === 2 && pc++ % part.W !== part.w) return;
    if (!part || depth >= 2 || part.w === 0) score(cost);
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
  function score(cost) {
    count++;
    let score;
    if (sf >= 0) score = Math.min(100, st[sf]); else if (obj.life) score = lifeOf(st, P); else if (obj.stall) score = stallScore(st, P, obj.stall);
    else if (obj.field) score = fieldOf(st, P);
    else if (obj.rot) score = rotationOf(st, P, obj.tank && P.tank) * (obj.bal ? lifeOf(st, P) : 1);
    else if (obj.rocket) score = rocketOf(st, P) + (st[8] - st[10] + st[9]) * 1e-6;
    else if (obj.out !== undefined) score = outputOf(st, obj.out, P.powerAS || 0) + (st[8] - st[10] + st[9]) * 1e-6; else { evalAll(st, P, out); score = out[obj.scen]; }
    const b = cost / BIN | 0;
    if (score > bestS[b]) { bestS[b] = score; bestC[b] = idx.slice(); }
  }
  const raw = {items, bestS: Array.from(bestS), bestC, BIN, nb, maxCost, count};
  return part ? raw : finish(raw);
}

// Tank fields that can change the score against this target (Slugs needs a barrier, Volskaya bonus Life, Codebreaker armor, Shieldbuster armor or shields)
function tankFields(T) {
  return [18, 19, 20, 21, 22, 23, 24].filter(f => !(f === 20 && !T.bonus) && !((f === 23 || f === 24) && !T.barrier) && !(f === 18 && !T.a) && !(f === 19 && !T.a && !T.s));
}

// The parts' results as one search's: the best score per cost bin, ties going to the build the full search would find first
function merge(parts) {
  const before = (x, y) => { for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] < y[i]; return x.length < y.length; };
  const m = {...parts[0], bestS: parts[0].bestS.slice(), bestC: parts[0].bestC.slice(), count: 0};
  for (const p of parts) {
    m.count += p.count;
    for (let b = 0; b < m.nb; b++)
      if (p.bestS[b] > m.bestS[b] || (p.bestS[b] === m.bestS[b] && p.bestC[b] && m.bestC[b] && before(p.bestC[b], m.bestC[b]))) { m.bestS[b] = p.bestS[b]; m.bestC[b] = p.bestC[b]; }
  }
  return finish(m);
}

function finish({items, bestS, bestC, BIN, nb, maxCost, count}) {
  // best within each budget = running max over cost; strict > keeps the cheaper build on ties
  const res = new Array(nb);
  let bs = -Infinity, bc = null;
  for (let b = 0; b < nb; b++) {
    if (bc === null ? bestS[b] > -Infinity : bestS[b] > bs + 1e-9 * Math.abs(bs) + 1e-9) { bs = bestS[b]; bc = bestC[b]; }
    res[b] = {score: bs, combo: bc};
  }
  return withAt({items, res, BIN, nb, maxCost, count});
}

// r.at(money): the best build within that budget (added again after a search result comes back from the page's worker)
function withAt(r) {
  r.at = money => r.res[Math.max(0, Math.min(r.nb - 1, Math.floor(money / r.BIN)))];
  return r;
}

// The search keeps the cheapest of items with the same numbers (fast: the dearer ones never need trying). With money
// given, the money left over then buys the best: each item is swapped for the dearest one with exactly the same numbers
// it pays for (Multi-Tool for Cybervenom, same score plus an effect on top), so the score never changes.
function buildInfo(R, combo, P, money) {
  const st = new Float64Array(NF); let cost = 0;
  const its = combo.map(i => R.items[i]);
  if (money !== undefined) {
    let left = money - its.reduce((a, x) => a + x.it.cost, 0);
    // same numbers, leaving out the Life every 1,000 credits spent gives (field 10, part of field 8): the dearer item only gains from it
    const same = (a, b) => a.v.every((f, k) => k === 10 || Math.abs(k === 8 ? f - a.v[10] - b.v[8] + b.v[10] : f - b.v[k]) < 1e-9);
    for (let n = 0; n < its.length; n++) {
      const x = its[n], gad = its.some(y => y !== x && y.it.gadget);
      const up = R.items.filter(y => !its.includes(y) && same(y, x) && y.it.cost > x.it.cost && y.it.cost - x.it.cost <= left && !(y.it.gadget && gad))
        .sort((a, b) => b.it.cost - a.it.cost)[0];
      if (up) { left -= up.it.cost - x.it.cost; its[n] = up; }
    }
  }
  for (const x of its) { for (let f = 0; f < NF; f++) st[f] += x.v[f]; cost += x.it.cost; }
  its.sort((a, b) => b.it.cost - a.it.cost);
  return {st, cost, its: its.map(x => x.it), mag: Math.floor(P.mag * (1 + st[2] / 100))};
}

if (typeof module !== 'undefined') module.exports = {SCEN, NF, itemVec, stackSum, evalAll, rotationOf, fieldOf, lifeOf, stallOf, stallScore, outputOf, rocketOf, search, merge, withAt, buildInfo};
