// Page UI for the build picker. Depends on engine.js and HEROES.
(() => {
  const $ = id => document.getElementById(id);
  const fmt = n => n.toLocaleString('en-US');
  const f1 = n => n.toFixed(1);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const COLORS = ['#e0702a', '#8a5cf0', '#c03a8a', '#2a8fd4', '#2aa86a'];
  const STAT_NAME = {wp: 'Weapon Power', as: 'Attack Speed', ap: 'Ability Power', life: 'Health'};
  const LAB = {wp: 'WP', as: 'AS', ap: 'AP', cdr: 'CDR', ammo: 'Ammo', hp: 'Health', armor: 'Armor', shields: 'Shields', ms: 'Move',
    wls: 'Wpn lifesteal', als: 'Abil lifesteal', crit: 'Crit dmg', ultcost: 'Ult cost', startult: 'Start ult', lifepct: 'Health, Armor, Shields'};
  const statsText = it => Object.entries(it.stats).map(([k, v]) => k === 'lifepct' ? `${v}% ${LAB[k]}` : `${LAB[k] || k} ${v}${['hp', 'armor', 'shields'].includes(k) ? '' : '%'}`).join(', ');
  // cls(it) adds a class to an item's chip (the budget table marks new and sold items)
  const chips = (its, cls = () => '') => '<div class="chips">' + (its.length ? its.map(it => `<span class="chip ${it.tab} ${cls(it)}" title="${esc(it.tab)} · ${fmt(it.cost)}">${esc(it.name)}</span>`).join('') : '<span class="chip">nothing</span>') + '</div>';

  const PREFS = ['role', 'hero', 'obj', 'money', 'optVisor', 'optCg', 'optLifeAP', 'optPowAS', 'optVolley', 'optSalvo', 'direct', 'acc', 'optCond', 'enemyDps', 'wacc', 'hs', 'cubeHeal', 'tankHero', 'tankLife', 'optBullseye'];
  try {
    const saved = JSON.parse(localStorage.getItem('stadiumBuilds') || '{}');
    // the hit inputs (Pharah's, Soldier: 76's accuracy) got defaults from the user's post-game stats: drop values saved before that, once
    if (!saved.v6) { delete saved.direct; delete saved.acc; delete saved.hs; }
    PREFS.forEach(k => { if (saved[k] === undefined) return; const el = $(k); if (el.type === 'checkbox') el.checked = saved[k]; else el.dataset.saved = saved[k]; });
  } catch (e) {}
  function savePrefs() {
    try { localStorage.setItem('stadiumBuilds', JSON.stringify({v6: true, ...Object.fromEntries(PREFS.map(k => [k, $(k).type === 'checkbox' ? $(k).checked : $(k).value]))})); } catch (e) {}
  }

  // the hero list, filtered by the role dropdown
  function heroList() {
    const r = $('role').value;
    $('hero').innerHTML = Object.entries(HEROES).filter(([, h]) => !r || h.role === r).sort((a, b) => a[1].hero.localeCompare(b[1].hero))
      .map(([k, h]) => `<option value="${k}">${esc(h.hero)}</option>`).join('');
  }
  if ([...$('role').options].some(o => o.value === $('role').dataset.saved)) $('role').value = $('role').dataset.saved;
  heroList();
  // the enemy tanks for Tank Shredder: every hero with a base.tank split
  $('tankHero').innerHTML = Object.entries(HEROES).filter(([, h]) => h.base.tank).sort((a, b) => a[1].hero.localeCompare(b[1].hero))
    .map(([k, h]) => `<option value="${k}">${esc(h.hero)}</option>`).join('');
  $('tankHero').value = 'dva';
  if ([...$('hero').options].some(o => o.value === $('hero').dataset.saved)) $('hero').value = $('hero').dataset.saved;
  // each hero's own output build types (base.outputs: {key, name, weapon share %, note}) go first in the hero's group
  function heroObjs(h) {
    $('obj').querySelectorAll('.heroObj').forEach(o => o.remove());
    $('heroGroup').label = h.hero;
    const first = $('heroGroup').firstChild;
    for (const o of h.base.outputs || []) {
      const el = document.createElement('option');
      el.value = 'out:' + o.key; el.textContent = o.name; el.className = 'heroObj';
      $('heroGroup').insertBefore(el, first);
    }
  }
  const outDef = () => (HEROES[$('hero').value].base.outputs || []).find(o => 'out:' + o.key === $('obj').value);
  // the note for the current output build type: the hero preset's, else the hero's note for Max Weapon/Ability Output (base.outNotes)
  const outNoteOf = () => { const d = outDef(), v = $('obj').value; return d ? d.note : ((HEROES[$('hero').value].base.outNotes || {})[v.slice(4)] || ''); };
  heroObjs(HEROES[$('hero').value]);
  // every saved value except role (restored with the hero list above); a select only takes a value it offers
  PREFS.filter(k => k !== 'role').forEach(k => { const v = $(k).dataset.saved; if (v !== undefined && [...($(k).options || [{value: v}])].some(o => o.value === v)) $(k).value = v; });

  const hero = () => HEROES[$('hero').value];
  // only heroes with measured weapon numbers get the DPS model (Soldier for now)
  const hasDps = () => hero().base.damage !== undefined;
  // only heroes with Cryo-Freeze numbers get the stall build types (Mei)
  const hasStall = () => !!hero().base.cube;
  // a power that adds % Max Life per 1% Ability Power (Mei's Permafrost)
  const lifeAPPower = () => (hero().powers || []).find(p => p.model && p.model.lifePerAP);
  // a power that gives Attack Speed while you keep hitting (Pharah's Speed Kills)
  const asPower = () => (hero().powers || []).find(p => p.model && p.model.as);
  const modelPower = k => (hero().powers || []).find(p => p.model && p.model[k]);
  // the rocket model (Pharah): base numbers from the data file, Triple Volley / Cyclic Salvo from the checkboxes
  const rkParams = () => { const r = hero().base.rockets; return r && {...r, fight: 10, // scored over a 10s fight that starts with every ability ready
    volley: !!modelPower('volley') && $('optVolley').checked,
    salvo: !!modelPower('salvo') && $('optSalvo').checked, direct: Math.max(0, Math.min(100, parseFloat($('direct').value) || 0)) / 100,

    // non-direct rockets: the accurate ones splash for about 40 on average, the rest miss
    splash: Math.max(0, (parseFloat($('wacc').value) || 0) - (parseFloat($('direct').value) || 0)) * 40 / Math.max(1, 100 - (parseFloat($('direct').value) || 0))}; };
  function params() {
    const num = id => parseFloat($(id).value);
    return {dmg: num('dmg'), rate: num('rate'), mag: num('mag'), reload: num('reload'), window: num('window'),
      slots: Math.max(1, Math.min(6, num('slots') | 0)), hs: num('hs') || 0, acc: isNaN(num('acc')) ? 100 : Math.max(0, Math.min(100, num('acc'))), critMult: num('critMult'), step: Math.max(250, num('step') || 5000),
      discrete: $('discrete').checked, jammer: $('jammer').checked, hardlight: $('hardlight').checked,
      cond: $('optCond').checked, life: hero().base.life, lifePerK: hero().base.lifePerK, lifeFree: hero().base.lifeFree, lifePerAP: lifeAPPower() && $('optLifeAP').checked ? lifeAPPower().model.lifePerAP : 0,
      cubeDur: hasStall() ? hero().base.cube.dur : 0, cubeCd: hasStall() ? hero().base.cube.cd : 0,
      rot: hero().base.rotation && {...hero().base.rotation, visor: $('optVisor').checked, cg: $('optCg').checked, bullseye: $('optBullseye').checked},
      tank: tankParams(),
      cubeHeal: hasStall() ? (num('cubeHeal') || 0) : 0, powerAS: asPower() && $('optPowAS').checked ? asPower().model.as : 0, rk: rkParams(), enemyDps: num('enemyDps') || 0};
  }
  // the enemy tank: its max Life from the box (base Life if empty), split like its base; above base is bonus Life
  function tankParams() {
    const t = HEROES[$('tankHero').value], base = t.base.life, L = Math.max(1, parseFloat($('tankLife').value) || base), k = L / base;
    const a = t.base.tank.armor * k, s = t.base.tank.shields * k;
    return {h: L - a - s, a, s, bonus: Math.max(0, L - base), barrier: t.base.tank.barrier};
  }
  function objective() {
    const o = $('obj').value;
    if (o === 'life') return {life: true, name: 'Max Health', unit: 'Life'};
    if (o === 'tank') return {rot: true, tank: true, name: 'Tank Shredder', unit: 'DPS', sub: 'the Full Rotation into one enemy tank: its Life removed per second'};
    if (o === 'field') return {field: true, name: 'Biotic Field', unit: 'healing/s', sub: 'healing per second to an ally in your Biotic Field, averaged over the fight; with Aura Cloud also the damage per second to an enemy in it'};
    if (o === 'rot') return {rot: true, name: 'Full Rotation', unit: 'DPS', sub: 'nonstop fire, Helix and Biotic Field whenever ready, reload when empty, over a 60s fight'};
    if (o === 'stall') return {stall: 1, name: 'Max Stall', unit: '% in ice block'};
    if (o === 'stallLife') return {stall: 2, name: 'Stall + Health', unit: 'effective Life'};
    if (o === 'out:weapon') return {out: 1, name: 'Max Weapon Output', unit: 'output'};
    if (o === 'out:ability') return {out: 0, name: 'Max Ability Output', unit: 'output'};
    if (o.startsWith('out:') && outDef() && outDef().rocket) return {out: 1, rocket: true, name: outDef().name, unit: 'DPS'};
    if (o.startsWith('out:')) { const d = outDef(); return {out: Math.max(0, Math.min(100, parseFloat($('outW').value) || 0)) / 100, name: d ? d.name : o, unit: 'output'}; }
    if (o !== 'dps') return {stat: o, name: 'Max ' + STAT_NAME[o], unit: '% ' + o.toUpperCase()};
    const v = $('optVisor').checked, cg = $('optCg').checked;
    const scen = v ? (cg ? 1 : 0) : (cg ? 3 : 2);
    return {scen, name: SCEN[scen].name, unit: SCEN[scen].unit, sub: SCEN[scen].sub};
  }

  // R: the search for the chosen build type; RD: sustained DPS (for the DPS line on other build types); RR: Pharah's Max DPS.
  // Searches run in a background worker so the page stays usable; results are kept by their inputs.
  let P, O, R, RD, RR;
  const cache = new Map();
  // the search is split across a few workers (one core each), leaving a core for the page and the rest of the PC
  const NW = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1));
  let workers = [], busy = '';
  const engineSrc = (document.getElementById('engineJs') || {}).textContent;
  const workerURL = engineSrc && typeof Worker !== 'undefined' && URL.createObjectURL(new Blob([engineSrc +
    '\nonmessage = e => postMessage(e.data.objs.map(o => search(HEROES[e.data.hero], e.data.P, o, e.data.part)));'], {type: 'text/javascript'}));
  // false while a search is still running (render runs again when it's done)
  function compute() {
    P = params(); O = objective();
    const objs = [O];
    if (hasDps() && O.scen !== susScen()) objs.push({scen: susScen()});
    else if (P.rk && !O.rocket) objs.push({out: 1, rocket: true});
    const keys = objs.map(o => JSON.stringify([$('hero').value, P, o]));
    const miss = objs.map((o, i) => i).filter(i => !cache.has(keys[i]));
    if (miss.length) {
      const job = miss.map(i => keys[i]).join('|');
      if (!workerURL) {   // no worker (page opened from the template, or a test): search here
        for (const i of miss) { const t0 = performance.now(), r = search(hero(), P, objs[i]); r.ms = performance.now() - t0; cache.set(keys[i], r); }
      } else {
        if (busy !== job) {
          // something changed while searching: drop that search and start this one
          if (busy) { workers.forEach(w => w.terminate()); workers = []; }
          if (!workers.length) workers = Array.from({length: NW}, () => new Worker(workerURL));
          busy = job;
          const t0 = performance.now(), parts = [];
          workers.forEach((w, n) => {
            w.onmessage = e => {
              parts.push(e.data);
              if (parts.length < NW) return;
              busy = '';
              miss.forEach((i, k) => { const r = merge(parts.map(p => p[k])); r.ms = performance.now() - t0; cache.set(keys[i], r); });
              while (cache.size > 30) cache.delete(cache.keys().next().value);
              render();
            };
            w.postMessage({hero: $('hero').value, P, objs: miss.map(i => objs[i]), part: {w: n, W: NW}});
          });
        }
        $('status').textContent = 'Searching…';
        document.body.classList.add('busy');
        return false;
      }
    }
    document.body.classList.remove('busy');
    R = cache.get(keys[0]);
    RD = objs[1] && objs[1].scen !== undefined ? cache.get(keys[1]) : null;
    RR = objs[1] && objs[1].rocket ? cache.get(keys[1]) : null;
    $('status').textContent = `Searched ${fmt(R.count)} candidate builds in ${Math.max(1, Math.round(R.ms))} ms.`;
    return true;
  }
  // Sustained DPS scenario that matches the Chaingun checkbox
  function susScen() { return $('optCg').checked ? 3 : 2; }

  function render() {
    const h = hero(), dpsHero = hasDps(), lp = lifeAPPower();
    $('h1').textContent = `${h.hero} Stadium Builds`;
    document.title = `${h.hero} Builds`;
    $('obj').querySelector('option[value=dps]').hidden = !dpsHero;
    // Full Rotation needs the hero's ability numbers (base.rotation: Soldier: 76)
    $('obj').querySelectorAll('option.rotObj').forEach(o => o.hidden = !h.base.rotation);
    if (!h.base.rotation && ['rot', 'tank', 'field'].includes($('obj').value)) $('obj').value = 'life';
    document.querySelectorAll('.rotHero').forEach(el => el.style.display = h.base.rotation ? '' : 'none');
    // Max DPS is the measured version of Max Weapon Output, so a hero with it doesn't get both
    // ... and a hero with a rocket model has its own Max DPS instead (switching heroes keeps you on Max DPS)
    const rocketKey = ((h.base.outputs || []).find(o => o.rocket) || {}).key;
    if (!dpsHero && $('obj').value === 'dps') $('obj').value = rocketKey ? 'out:' + rocketKey : 'life';
    $('obj').querySelector('option[value="out:weapon"]').hidden = dpsHero || !!rocketKey;
    if (dpsHero && $('obj').value === 'out:weapon') $('obj').value = 'dps';
    if (rocketKey && $('obj').value === 'out:weapon') $('obj').value = 'out:' + rocketKey;
    $('obj').querySelectorAll('.stallObj').forEach(o => o.hidden = !hasStall());
    if (!hasStall() && $('obj').value.startsWith('stall')) $('obj').value = 'life';
    if (!$('obj').value) $('obj').value = 'life';
    // the hero's group only shows when the hero has build types of their own
    $('heroGroup').hidden = ![...$('heroGroup').children].some(o => !o.hidden);
    // every box and checkbox depends only on the hero, so the top part is the same for every build type
    document.querySelectorAll('.outMix').forEach(el => el.style.display = (h.base.outputs || []).some(o => !o.rocket) ? '' : 'none');
    document.querySelectorAll('.rkHero').forEach(el => el.style.display = rocketKey ? '' : 'none');
    for (const [id, k] of [['optVolley', 'volley'], ['optSalvo', 'salvo']]) {
      const pw = modelPower(k);
      $(id).parentNode.style.display = pw ? '' : 'none';
      $(id + 'Text').textContent = pw ? `I have ${pw.name}` + ({volley: ' (each ability use makes the next rocket 3 rockets at 40%)', salvo: " (each direct hit takes 1s off your cooldowns, and each of a volley's 3 rockets counts; only adds damage with Triple Volley)"})[k] : '';
    }
    $('outNote').textContent = [...Object.entries(h.base.outNotes || {}).map(([k, n]) => `Max ${k === 'weapon' ? 'Weapon' : 'Ability'} Output: ${n}`),
      ...(h.base.outputs || []).map(o => `${o.name}: ${o.note}`)].join(' ');
    $('rotNote').textContent = h.base.rotation ? h.base.rotation._note.replace(/^Full Rotation: /, '') : '';
    const tk = HEROES[$('tankHero').value].base.tank;
    $('tankNote').textContent = h.base.rotation ? h.base.rotation.tank._note.replace(/^Tank Shredder: /, '') + ' ' + tk._note : '';
    document.querySelectorAll('.dpsOpt').forEach(el => el.style.display = dpsHero ? '' : 'none');
    document.querySelectorAll('.dpsHero').forEach(el => el.style.display = dpsHero ? '' : 'none');
    document.querySelectorAll('.lifeOpt').forEach(el => el.style.display = lp ? '' : 'none');
    const ap = asPower();
    $('powASLabel').style.display = ap ? '' : 'none';
    $('powASText').textContent = ap ? `I have ${ap.name} (+${ap.model.as}% Attack Speed, counted at full stacks the whole fight; it takes 3 to 5 hits to build, so it's worth less in short fights)` : '';
    document.querySelectorAll('.stallOpt').forEach(el => el.style.display = hasStall() ? '' : 'none');
    document.querySelectorAll('.stallLifeOpt').forEach(el => el.style.display = hasStall() ? '' : 'none');
    $('lifeAPText').textContent = lp ? `I have ${lp.name} (+${lp.model.lifePerAP}% Max Life per 1% AP)` : '';
    $('lifeAPNote').textContent = lp ? `With ${lp.name}, every 1% Ability Power adds ${lp.model.lifePerAP}% Max Life, added to the same percentage as the % items (checked in the armory).` : '';
    savePrefs();
    if (!compute()) return;
    renderBuy(); renderTable();
    if (dpsHero) { renderSplit(); renderCmp(); }
  }

  const scoreNum = s => O.stat ? String(s) : O.life || O.stall === 2 ? fmt(Math.round(s)) : f1(s);
  function scoreText(score) {
    return O.stat ? `${score}% ${O.stat.toUpperCase()}` : O.stall === 1 ? `${f1(score)}% of the time in the ice block` :
      O.rocket ? `${f1(score)} DPS` : O.out !== undefined ? `output ${f1(score)} (100 = no items, so ${f1(score / 100)}× the base)` : `${scoreNum(score)} ${O.unit}`;
  }

  function renderBuy() {
    const money = Math.max(0, parseFloat($('money').value) || 0);
    const e = R.at(money), b = buildInfo(R, e.combo, P, money);
    $('buyTitle').textContent = `${O.name}: buy these with ${fmt(money)}`;
    // items with exactly the same numbers as one in the build that the money left over also buys (the search buys the
    // dearest; a cheaper one shows as a way to save money, a same-cost one as a choice of effect)
    const left = money - b.cost, vec = it => Array.from(itemVec(it, {...P, lifePerK: 0})).join(), gad = b.its.some(x => x.gadget);
    // when the score counts Life, a cheaper twin gives less of the Life every 1,000 credits spent, so it isn't the same score
    const swaps = it => hero().items.filter(x => x !== it && !b.its.includes(x) && x.cost - it.cost <= left && (!x.gadget || it.gadget || !gad) && vec(x) === vec(it)
      && !((O.life || O.stall) && x.cost < it.cost)).sort((a, c) => c.cost - a.cost).slice(0, 3);
    const swapText = it => swaps(it).map(x => `<div class="swap">Same score: <span class="chip ${x.tab}">${esc(x.name)}</span> ${x.cost === it.cost ? 'same cost' : (x.cost > it.cost ? '+' : '−') + fmt(Math.abs(x.cost - it.cost))}${x.effect ? ' · ' + esc(x.effect) : ''}</div>`).join('');
    $('buy').innerHTML = '<tr><th>Item</th><th>Rarity</th><th>Tab</th><th class="n">Cost</th><th>Stats</th><th>Effect</th></tr>' +
      (b.its.length ? b.its.map(it => `<tr><td><span class="chip ${it.tab}">${esc(it.name)}</span></td><td class="r-${it.rarity}">${it.rarity}</td><td>${it.tab}${it.gadget ? ' (gadget)' : ''}</td>
        <td class="n">${fmt(it.cost)}</td><td>${statsText(it)}</td><td style="color:var(--muted)">${esc(it.effect || '')}${swapText(it)}</td></tr>`).join('')
        : '<tr><td colspan="6">Nothing useful is affordable yet.</td></tr>');
    const best = R.res[R.nb - 1].score;
    let next = '';
    for (let bin = Math.floor(money / R.BIN) + 1; bin < R.nb; bin++) {
      // Max Stall breaks ties on Health with a tiny amount, which isn't an upgrade worth showing
      if (R.res[bin].score > e.score + (O.stall === 1 || O.out !== undefined ? 0.05 : 1e-9)) {
        next = `<br>Next upgrade at <b>${fmt(bin * R.BIN)}</b>: ${scoreText(R.res[bin].score)} (+${f1(100 * (R.res[bin].score / e.score - 1))}%).`;
        break;
      }
    }
    const stats = `WP ${b.st[0]}% · AS ${b.st[1]}% · AP ${b.st[4]}%` + (hasDps() ? ` · magazine ${b.mag}` : '') + ` · ${fmt(Math.round(lifeOf(b.st, P)))} Life` +
      (O.out !== undefined || hasStall() || O.field ? ` · cooldown reduction ${b.st[11]}%` : '') +
      (O.field ? (f => ` · a field is up <b>${Math.round(100 * f.up)}%</b> of the time (lasts ${f1(f.dur)}s${f.ext ? `, ${f1(f.ext)}s of it from Biotic Bullseye` : ''}; back every ${f1(f.cd)}s)`)(fieldOf(b.st, P, true)) : '') +
      (O.out !== undefined && (b.st[13] || b.st[14]) ? ` · +${b.st[13] + b.st[14]}% conditional ${b.st[13] ? 'WP' : 'AP'}` : '') +
      (hasStall() ? ` · ${f1(100 * stallOf(b.st, P))}% in the ice block` : '') +
      (b.st[5] && O.scen !== undefined && SCEN[O.scen].visor ? ` · +${b.st[5]}% WP from Hardlight in the visor` : '') +
      (O.out !== undefined && outNoteOf() ? `<br>${esc(outNoteOf())}` : '') +
      (O.tank ? `<br>Enemy ${esc(HEROES[$('tankHero').value].hero)}: ${[[P.tank.h, 'Health'], [P.tank.a, 'Armor'], [P.tank.s, 'Shields']].filter(x => x[0] > 0).map(x => `${fmt(Math.round(x[0]))} ${x[1]}`).join(' + ')}` +
        ` (${fmt(Math.round(P.tank.bonus))} of it bonus Life)` + (P.tank.barrier ? `, barrier ${fmt(P.tank.barrier.hp)} HP` : ', no barrier') : '');
    // the same items if every shot hit, for comparison (Pharah: every rocket a direct hit; Soldier: 76 keeps the headshot share)
    const perfectP = {...P, acc: 100, rk: P.rk && {...P.rk, direct: 1, splash: 0}};
    const at100 = v => ` (<b>${f1(v)} DPS</b> at 100% accuracy${O.rocket ? ', every rocket a direct hit' : ''})`;
    let perfect = '';
    if (O.rocket && P.rk.direct < 1) perfect = at100(rocketOf(b.st, perfectP));
    else if (O.scen !== undefined && !SCEN[O.scen].visor && P.acc < 100) { const out = new Float64Array(SCEN.length); evalAll(b.st, perfectP, out); perfect = at100(out[O.scen]); }
    // every build type also shows the build's sustained DPS (what it does once the visor is over)
    let dps = '';
    if (hasDps() && O.scen !== susScen()) {
      const st = new Float64Array(NF), out = new Float64Array(SCEN.length);
      for (const it of b.its) { const v = itemVec(it, P); for (let f = 0; f < NF; f++) st[f] += v[f]; }
      evalAll(st, P, out);
      const s = out[susScen()], d = RD.at(money).score;
      if (P.acc < 100) { evalAll(st, perfectP, out); perfect = at100(out[susScen()]); }
      const what = O.stat ? STAT_NAME[O.stat] : O.out !== undefined || O.stall || O.rot || O.field ? O.name : O.life ? 'Max Health' : 'the visor burst';
      dps = `<br>Sustained DPS with these items: <b>${f1(s)} DPS</b>${$('optCg').checked ? ' with Chaingun' : ''}${perfect}. ` +
        (s < d - 0.05 ? `These items are picked for ${what}; a build picked for sustained DPS gets <b>${f1(d)} DPS</b> with this money` +
          ` (${O.scen === undefined ? 'choose Max DPS' : 'untick Super Visor'} to see it).` : `That's also the best sustained DPS for this money.`);
    } else if (P.rk && !O.rocket) {
      // same for a hero with a rocket model (Pharah)
      const s = rocketOf(b.st, P), d = RR.at(money).score;
      if (P.rk.direct < 1) perfect = at100(rocketOf(b.st, perfectP));
      const what = O.stat ? STAT_NAME[O.stat] : O.life ? 'Max Health' : O.name;
      dps = `<br>DPS with these items: <b>${f1(s)} DPS</b>${perfect}. ` +
        (s < d - 0.05 ? `These items are picked for ${what}; a build picked for Max DPS gets <b>${f1(d)} DPS</b> with this money (choose Max DPS to see it).` : `That's also the best DPS for this money.`);
    }
    $('buySum').innerHTML = `Total <b>${fmt(b.cost)}</b> (${fmt(money - b.cost)} left over) · ${stats}<br>` +
      `Result: <b>${scoreText(e.score)}</b>${O.sub ? ` (${O.sub.toLowerCase()})` : ''}${O.rot && P.acc < 100 ? at100(rotationOf(b.st, perfectP, O.tank && perfectP.tank)) : dps ? '' : perfect}. That is ${Math.round(100 * e.score / best)}% of the best build at any budget (${fmt(R.maxCost)} buys everything worth having).` + dps + next;
  }

  function renderTable() {
    $('tableTitle').textContent = `${O.name}: best build for each budget`;
    const money = Math.max(0, parseFloat($('money').value) || 0), best = R.res[R.nb - 1].score;
    let rows = '', prev = null, marked = false;
    const budgets = [];
    for (let B = P.step; B < R.maxCost; B += P.step) budgets.push(B);
    budgets.push(R.maxCost);
    for (const B of budgets) {
      const e = R.at(B);
      if (!e.combo) continue;
      const info = buildInfo(R, e.combo, P, B);
      const here = !marked && money < B + P.step && money >= B;
      if (here) marked = true;
      // mark what changed since the row above: new items outlined, sold ones struck through after them; a row with the same build is dimmed
      const has = (its, a) => its.some(b => b.name === a.name);
      const sold = prev ? prev.its.filter(a => !has(info.its, a)) : [];
      const same = prev && !sold.length && info.its.length === prev.its.length;
      rows += `<tr${same ? ' class="same"' : ''}><td class="n">${here ? '▶ ' : ''}${fmt(B)}</td><td>${chips([...info.its, ...sold], it => sold.includes(it) ? 'sold' : prev && !has(prev.its, it) ? 'new' : '')}</td>
        <td class="n">${fmt(info.cost)}</td><td class="n">${info.st[0]}</td><td class="n">${info.st[1]}</td><td class="n">${info.st[4]}</td>${hasDps() ? `<td class="n">${info.mag}</td>` : ''}
        <td class="n">${scoreNum(e.score)}<div class="bar" style="width:${Math.max(2, best ? 100 * e.score / best : 0)}%"></div></td></tr>`;
      prev = info;
    }
    $('budget').innerHTML = `<tr><th class="n">Budget</th><th>Items</th><th class="n">Cost</th><th class="n">WP%</th><th class="n">AS%</th><th class="n">AP%</th>${hasDps() ? '<th class="n">Mag</th>' : ''}<th class="n">${O.stat ? O.stat.toUpperCase() + '%' : O.stall === 1 ? '% in block' : O.unit}</th></tr>` + rows;
  }

  function scoreStats(wp, as, ammo) {
    const st = new Float64Array(NF), out = new Float64Array(SCEN.length);
    st[0] = wp; st[1] = as; st[2] = ammo; evalAll(st, P, out); return out;
  }

  function renderSplit() {
    // WP and AS each cap at 100, so the total is at most 200 and each side stays within [T-100, 100]
    const T = Math.max(0, Math.min(200, parseFloat($('splitT').value) || 0)), N = 40, W = 700, H = 260, L = 44, Rm = 12, Tp = 12, Bm = 34;
    const wLo = Math.max(0, T - 100), wHi = Math.min(T, 100), wpAt = i => wLo + (wHi - wLo) * i / N;
    const series = SCEN.map(() => []);
    for (let i = 0; i <= N; i++) { const o = scoreStats(wpAt(i), T - wpAt(i), 0); SCEN.forEach((_, s) => series[s].push(o[s])); }
    let lo = 100;
    const norm = series.map(a => { const mx = Math.max(...a); const r = a.map(v => 100 * v / mx); lo = Math.min(lo, ...r); return r; });
    lo = Math.max(0, Math.floor(lo / 5) * 5 - 5);
    const x = i => L + (W - L - Rm) * i / N, y = v => Tp + (H - Tp - Bm) * (100 - v) / (100 - lo || 1);
    let g = '';
    for (let v = lo; v <= 100; v += Math.max(1, Math.round((100 - lo) / 5))) g += `<line x1="${L}" x2="${W - Rm}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}%</text>`;
    for (let i = 0; i <= N; i += 8) g += `<text x="${x(i)}" y="${H - 16}" text-anchor="middle">${Math.round(wpAt(i))}/${Math.round(T - wpAt(i))}</text>`;
    g += `<text x="${(L + W - Rm) / 2}" y="${H - 2}" text-anchor="middle">WP / AS</text>`;
    norm.forEach((a, s) => {
      g += `<polyline fill="none" stroke="${COLORS[s]}" stroke-width="2" points="${a.map((v, i) => x(i) + ',' + y(v)).join(' ')}"/>`;
      const bi = a.indexOf(Math.max(...a));
      g += `<circle cx="${x(bi)}" cy="${y(a[bi])}" r="4" fill="${COLORS[s]}"/>`;
    });
    $('split').innerHTML = g;
    $('splitLegend').innerHTML = SCEN.map((sc, s) => {
      const bi = norm[s].indexOf(Math.max(...norm[s]));
      return `<span style="--c:${COLORS[s]}">${sc.name}: best ${Math.round(wpAt(bi))} WP / ${Math.round(T - wpAt(bi))} AS</span>`;
    }).join('');
  }

  function renderCmp() {
    const box = $('cmp');
    if (!box.dataset.init) {
      box.dataset.init = 1;
      box.innerHTML = `<div><div class="row"><b>A</b>WP <input type="number" id="aw" value="20"> AS <input type="number" id="aa" value="20"> Ammo <input type="number" id="am" value="0"></div>
        <div class="row"><b>B</b>WP <input type="number" id="bw" value="5"> AS <input type="number" id="ba" value="15"> Ammo <input type="number" id="bm" value="0"></div></div>
        <div class="scroll"><table id="cmpT"></table></div>`;
      box.querySelectorAll('input').forEach(i => i.oninput = renderCmp);
    }
    const v = id => parseFloat($(id).value) || 0;
    const A = scoreStats(v('aw'), v('aa'), v('am')), B = scoreStats(v('bw'), v('ba'), v('bm'));
    $('cmpT').innerHTML = '<tr><th>Scenario</th><th class="n">A</th><th class="n">B</th><th class="n">A vs B</th></tr>' +
      SCEN.map((sc, s) => `<tr><td>${sc.name}</td><td class="n">${f1(A[s])}</td><td class="n">${f1(B[s])}</td><td class="n">${A[s] >= B[s] ? '+' : ''}${f1(100 * (A[s] / B[s] - 1))}%</td></tr>`).join('');
  }

  function renderItems() {
    const items = hero().items;
    $('itemCount').textContent = items.length;
    $('itemTable').innerHTML = '<tr><th>Item</th><th>Tab</th><th class="n">Cost</th><th>Stats</th><th>Effect</th></tr>' +
      items.map(it => `<tr><td><span class="chip ${it.tab}">${esc(it.name)}</span></td><td>${it.tab} · ${it.rarity}${it.hero ? ' · hero' : ''}</td><td class="n">${fmt(it.cost)}</td>
        <td>${statsText(it)}</td><td style="color:var(--muted)">${esc(it.effect || '')}</td></tr>`).join('');
  }

  let timer;
  const later = () => { clearTimeout(timer); timer = setTimeout(render, 250); };
  document.querySelectorAll('#form input').forEach(i => i.addEventListener('input', later));
  ['optVisor', 'optCg', 'optBullseye', 'optLifeAP', 'optPowAS', 'optVolley', 'optSalvo', 'optCond'].forEach(k => $(k).addEventListener('change', render));
  // picking one of the hero's output types loads its weapon share estimate
  const loadW = () => { const d = outDef(); if (d) $('outW').value = d.weapon; };
  $('obj').addEventListener('change', () => { loadW(); render(); });
  $('outW').addEventListener('input', later);
  ['enemyDps', 'cubeHeal', 'direct', 'wacc', 'tankLife'].forEach(id => $(id).addEventListener('input', later));
  // a new tank starts at its base Life
  $('tankHero').addEventListener('change', () => { $('tankLife').value = HEROES[$('tankHero').value].base.life; render(); });
  $('role').addEventListener('change', () => { const h = $('hero').value; heroList(); if ([...$('hero').options].some(o => o.value === h)) $('hero').value = h; $('hero').dispatchEvent(new Event('change')); });
  $('hero').addEventListener('change', () => {
    const o = $('obj').value, wasDps = o === 'dps' || ($('obj').selectedOptions[0] || {}).textContent === 'Max DPS';
    heroObjs(hero()); if ([...$('obj').options].some(x => x.value === o)) $('obj').value = o;
    // Max DPS to Max DPS between heroes (Soldier: 76's measured rifle, Pharah's rockets)
    const rk = ((hero().base.outputs || []).find(x => x.rocket) || {}).key;
    if (wasDps) $('obj').value = hasDps() ? 'dps' : rk ? 'out:' + rk : $('obj').value;
    loadW(); renderItems(); render(); });
  loadW();
  $('money').addEventListener('input', later);
  $('splitT').addEventListener('input', renderSplit);
  renderItems();
  render();
})();
