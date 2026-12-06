"""Assemble data/<hero>.json from a capture folder (items.json + powers.json from cards_to_items.py).

Names come off the cards in capitals; they are matched to the names already in data/*.json (fuzzy, which also fixes
OCR slips like "LUM�RICO") and otherwise put in title case. Base Life comes from the Hero Builder shot.
Usage: python tools/make_hero_json.py shots/all/juno "Juno" data/juno.json"""
import datetime, difflib, glob, json, os, re, sys

sys.path.insert(0, os.path.dirname(__file__))
from write_hero import dumps

ROOT = os.path.join(os.path.dirname(__file__), '..')
# generic items whose bonus Weapon/Ability Power holds while a condition lasts; counted when "conditional" is ticked
COND = {'Superflexor': {'ap': 25}, 'Vitality Amplifier': {'ap': 10}, 'Charged Plating': {'ap': 10}}
SMALL = {'of', 'the', 'a', 'an', 'and', 'or', 'to', 'in', 'on', 'for'}


def known_names():
    names = set()
    for p in glob.glob(os.path.join(ROOT, 'data', '*.json')):
        d = json.load(open(p, encoding='utf-8'))
        names.update(x['name'] for x in d.get('items', []) + d.get('powers', []))
    return sorted(names)


ROLE = {**dict.fromkeys('dva doomfist hazard junkerqueen orisa ramattra reinhardt sigma winston zarya'.split(), 'Tank'),
        **dict.fromkeys('ashe cassidy freja genji junkrat mei pharah reaper soldier76 sojourn torbjorn tracer vendetta'.split(), 'Damage'),
        **dict.fromkeys('ana brigitte jetpackcat juno kiriko lucio mercy moira wuyang zenyatta'.split(), 'Support')}


def title(s):
    words = s.lower().split(' ')
    out = []
    for i, w in enumerate(words):
        if i and w in SMALL:
            out.append(w)
        else:   # capitalise each hyphen/apostrophe part: "z-series" -> "Z-Series", "amari's" stays "Amari's"
            out.append(re.sub(r"(^|-)([a-z])", lambda m: m.group(1) + m.group(2).upper(), w))
            out[-1] = re.sub(r"\.([a-z])", lambda m: '.' + m.group(1).upper(), out[-1])
    return ' '.join(out)


def fix_name(s, known):
    s = re.sub(r"(?<=[A-Z])TM\b", "™", s)        # the trademark sign reads as "TM"
    up = {k.upper(): k for k in known}
    m = difflib.get_close_matches(s.upper(), list(up), n=1, cutoff=0.85)
    return up[m[0]] if m else title(s)


def fix_text(t):
    # stat icons read as a stray symbol (and maybe one letter) in front of a number: "•k 35%", "@ 10%"
    t = re.sub(r'(^|\s)[^\w\s\[\]()+-]\w?\s+(?=\d)', r'\1', t).strip()
    if t and t[-1] not in '.)!':
        t += '.'
    return t


def main(src, hero, out):
    known = known_names()
    items = json.load(open(os.path.join(src, 'items.json'), encoding='utf-8'))
    pw = json.load(open(os.path.join(src, 'powers.json'), encoding='utf-8'))
    recs = []
    for it in items:
        r = {k: v for k, v in it.items() if k != 'file'}
        r['name'] = fix_name(r['name'], known)
        if r.get('effect'):
            r['effect'] = fix_text(r['effect'])
        if r['name'] in COND:
            r['model'] = {'cond': COND[r['name']]}
        recs.append(r)
    old = json.load(open(out, encoding='utf-8')) if os.path.exists(out) else {}
    d = {'hero': hero, 'role': old.get('role') or ROLE.get(re.sub(r'\W', '', hero.lower())), 'captured': old.get('captured') or datetime.date.today().isoformat(),
         'base': old.get('base') or {
             '_note': f"Life {pw['life']} from the armory stat bar. Weapon and ability numbers are not shown in the armory "
                      "and are not measured, so there is no DPS model. Life per 1,000 credits spent is assumed to work "
                      "as measured for Mei (not checked for this hero).",
             'life': pw['life'], 'lifePerK': 1, 'lifeFree': 3500},
         'powers': [{'name': fix_name(p['name'], known), 'text': fix_text(p['text'])} for p in pw['powers']],
         'items': recs}
    # keep hand-added models from an earlier version of the file
    for k in ('powers', 'items'):
        om = {x['name']: x['model'] for x in old.get(k, []) if 'model' in x}
        for x in d[k]:
            if x['name'] in om:
                x['model'] = om[x['name']]
    open(out, 'w', encoding='utf-8', newline='\n').write(dumps(d))
    return d


if __name__ == '__main__':
    d = main(*sys.argv[1:4])
    print(len(d['powers']), 'powers,', len(d['items']), 'items, life', d['base']['life'])
