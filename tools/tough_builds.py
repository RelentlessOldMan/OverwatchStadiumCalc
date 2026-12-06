# Rough "how long do I live" search for tank-style builds (Orisa, Soldier 76).
# Not part of the page; a loose estimate with assumed numbers, listed below.
# Usage: python tools/tough_builds.py [budget ...]
#
# Model: one enemy pours D weapon DPS into you in small hits (rifle-like), you have no healer.
#   Life = (base + Health + Armor + Shields + 1 per 1,000 credits above 3,500) x (1 + % Life)   (as measured for Mei)
#   Armor takes 30% less damage from each hit (live Overwatch value, assumed for Stadium).
#   Damage reductions multiply: Crusader Hydraulics 10% (weapon), Ogundimu 10% (full 20 stacks while being shot),
#   Nebula Conduit pushes 15% of damage 3s later (worth 3s x 15% of D at the end), Rustung 10% for the last 30% of Life,
#   Iron Eyes 20% of crit bonus (enemy crit share assumed 10% of hits at x2).
#   Regen: Martian Mender 3% of max Life every 1s (assumed max Life, not current).
#   Gadgets: at most one, counted only for passive stats (user rule).
# Orisa (live Overwatch numbers, unmeasured in Stadium): Fortify 40% damage reduction for 4s, 12s cooldown
#   (cooldown starts when it ends), so uptime 4/16; Efi's Theorem +50% duration -> 6/18.
#   Restortify: 5% max Life per 1s during Fortify. Charged Chassis: Overhealth 10% of max Life each Fortify.
import itertools, json, sys

D = 300.0          # enemy weapon DPS
ARMOR_DR = 0.30

def load(h):
    return json.load(open(f'data/{h}.json', encoding='utf-8'))

# effects not in stats; name -> function(state) edits
def ttd(base, items, cost, hero):
    s = {}
    for i in items:
        for k, v in i['stats'].items():
            s[k] = s.get(k, 0) + v
    names = {i['name'] for i in items}
    flat = base + s.get('hp', 0) + s.get('armor', 0) + s.get('shields', 0) + max(0, cost - 3500) / 1000
    if 'Vishkar Condensor' in names: pass                      # converts Health to Shields: no change to the total
    life = flat * (1 + s.get('lifepct', 0) / 100)
    armor = s.get('armor', 0) * (1 + s.get('lifepct', 0) / 100)
    if 'Vital-E-Tee' in names: armor += 100
    if hero == 'orisa': armor += 0                              # Orisa's base Life is part Armor in live OW; ignored
    m = 1.0
    if 'Crusader Hydraulics' in names: m *= 0.90
    if 'Ogundimu Reduction Field' in names: m *= 0.90
    # Bloodbound (15% vs the one enemy who last killed you) left out: too situational
    if 'Iron Eyes' in names: m *= 1 - 0.2 * 0.1 / 1.1
    regen = 0.03 * life if 'Martian Mender' in names else 0
    if hero == 'orisa':
        up, dur = (6, 18) if "Efi's Theorem" in names else (4, 16)
        frac = up / dur
        m *= 1 - 0.40 * frac
        regen += 0.05 * life * frac                              # Restortify
        if 'Charged Chassis' in names: regen += 0.10 * life / dur
    # Armor soaks hits 30% better: count it as extra Life
    eff = life + armor * ARMOR_DR / (1 - ARMOR_DR)
    if 'Rüstung von Wilhelm' in names or 'R�stung von Wilhelm' in names:
        eff += 0.3 * life * (1 / 0.9 - 1)
    if 'Nebula Conduit' in names:
        eff += 3 * 0.15 * D * m
    net = D * m - regen
    return eff / net if net > 0 else float('inf'), life, eff, m, regen

def search(hero, budget, base):
    d = load(hero)
    pool = [i for i in d['items'] if i['tab'] == 'Survival' or i['name'] in (
        "Efi's Theorem", 'Lumérico Fusion Drive', 'Lum�rico Fusion Drive', 'Colossus Core', 'Kitsune Charm', 'Vortex Vial')
        or (i['stats'].get('hp', 0) + i['stats'].get('armor', 0) + i['stats'].get('shields', 0)) >= 50]
    # keep the items that can matter: big pools or a damage-reduction/regen effect
    keep = {'Crusader Hydraulics', 'Ogundimu Reduction Field', 'Martian Mender', 'Nebula Conduit', 'Meka Z-Series',
            'Iron Eyes', 'Vital-E-Tee', 'Charged Chassis', "Efi's Theorem"}
    pool = [i for i in pool if i['name'] in keep or 'Wilhelm' in i['name'] or
            (i['stats'].get('hp', 0) + i['stats'].get('armor', 0) + i['stats'].get('shields', 0)) >= 50]
    best = []
    for combo in itertools.combinations(pool, 6):
        cost = sum(i['cost'] for i in combo)
        if cost > budget or sum(1 for i in combo if i.get('gadget')) > 1:
            continue
        t = ttd(base, combo, cost, hero)
        best.append((t[0], cost, [i['name'] for i in combo], t))
    best.sort(key=lambda r: -r[0])
    return best[:3]

if __name__ == '__main__':
    budgets = [float(b) for b in sys.argv[1:]] or [30000, 50000, 70000]
    for hero, base in (('orisa', 600), ('soldier76', 250)):
        for b in budgets:
            r = search(hero, b, base)
            if not r:
                print(f'{hero:9} budget {b:>6.0f}: no 6 candidate items fit'); continue
            t, cost, names, (_, life, eff, m, regen) = r[0]
            print(f'{hero:9} budget {b:>6.0f}: {t:5.1f}s vs {D:.0f} DPS  (Life {life:.0f}, effective {eff:.0f}, '
                  f'damage x{m:.2f}, regen {regen:.0f}/s)  cost {cost}  {", ".join(names)}')
        print(f'{hero:9} with nothing: {ttd(base, [], 0, hero)[0]:.1f}s')
