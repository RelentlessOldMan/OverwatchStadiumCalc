"""Turn OCR'd armory item cards (from ocr.ps1, cards cropped by card_box.py and upscaled SCALE x) into item records.

Card layout, top to bottom: NAME (may wrap), optional tag (HERO ITEM / GADGET), stat lines (icon, value, label,
sometimes a "(Ability, Ability)" scope line under them), effect text, then "1,500 BUY". Gadgets show their cooldown
at the top right ("20s"). The coloured stat icons make the OCR drop the value next to them now and then, so each
stat row is also OCR'd on its own in a few crops (row_crops) and the value is decided by vote (resolve)."""
import re
from collections import Counter

SCALE = 2
STATS = {
    'health': 'hp', 'armor': 'armor', 'shields': 'shields', 'weapon power': 'wp', 'ability power': 'ap',
    'attack speed': 'as', 'cooldown reduction': 'cdr', 'weapon lifesteal': 'wls', 'ability lifesteal': 'als',
    'move speed': 'ms', 'max ammo': 'ammo', 'critical damage': 'crit', 'max life': 'lifepct',
    'starting ultimate charge': 'startult', 'ultimate cost': 'ultcost', 'ultimate cost reduction': 'ultcost',
    'health, armor, shields': 'lifepct',
}
DIGIT = str.maketrans({'o': '0', 'O': '0', 'I': '1', 'l': '1', '|': '1', 'S': '5'})
STAT_RE = re.compile(r'^(?:\S{1,3}\s+(?=[+-]?[\dIO]))?([+-]?[\dIOo]{1,3})(%?)\s+([A-Za-z][A-Za-z ,]+?)\s*$')
LABEL_RE = re.compile(r'^(?:\S{1,3}\s+)?([A-Za-z][A-Za-z ,]+?)\s*$')


def clean(t):
    """Common OCR slips in prose: I/O read for 1/0 in numbers, split thousands."""
    t = re.sub(r'\bIs\b', '1s', t)
    t = re.sub(r'\bIOs\b|\bIOS\b', '10s', t)
    t = re.sub(r'\bIO\b', '10', t)
    t = re.sub(r'(\d) ,(\d)', r'\1,\2', t)
    return t


def num(s):
    return int(re.sub(r'\D', '', s.translate(DIGIT)) or 0)


def rows(lines, k=SCALE):
    """Merge OCR lines sharing a baseline into rows, left to right; split off a gadget cooldown."""
    cd, rest = None, []
    for l in lines:
        t = l['text'].strip()
        m = re.fullmatch(r'(?:\S{1,2}\s+|[^\w\s])?([0-9IOo]{1,3})\s*[sS]', t)
        if m and l['x'] > 140 * k and l['y'] < 40 * k:
            cd = num(m.group(1)); continue
        rest.append(l)
    rest.sort(key=lambda l: l['y'] + l['h'] / 2)
    out = []
    for l in rest:
        c = l['y'] + l['h'] / 2
        if out and abs(out[-1]['c'] - c) < 6 * k:
            out[-1]['parts'].append(l)
        else:
            out.append({'c': c, 'parts': [l]})
    res = []
    for r in out:
        ps = sorted(r['parts'], key=lambda l: l['x'])
        res.append({'text': ' '.join(p['text'] for p in ps).strip(), 'x': ps[0]['x'] / k, 'y': r['c'] / k})
    return res, cd


def stat_of(t):
    """(key, value) for a stat line, (key, None) for a known label whose value was lost, else None."""
    m = STAT_RE.match(t)
    if m and m.group(3).strip().lower() in STATS:
        return STATS[m.group(3).strip().lower()], num(m.group(1))
    m = LABEL_RE.match(t)
    if m and m.group(1).strip().lower() in STATS:
        return STATS[m.group(1).strip().lower()], None
    return None


def parse(lines, k=SCALE):
    """Card layout from the main OCR pass. 'statrows' are the stat-block rows (y in 1x card pixels, text)."""
    rs, cd = rows(lines, k)
    it = {'name': rs[0]['text'] if rs else '', 'tags': [], 'statrows': [], 'effect': '', 'cost': 0, 'cooldown': cd}
    i = 1
    # long names wrap onto a second all-caps row
    if i < len(rs) and rs[i]['x'] < 30 and re.fullmatch(r"[A-Z][A-Z' .:-]+", rs[i]['text']) and rs[i]['text'] not in ('HERO ITEM', 'GADGET'):
        it['name'] += ' ' + rs[i]['text']; i += 1
    while i < len(rs) and rs[i]['text'].upper() in ('HERO ITEM', 'GADGET'):
        it['tags'].append(rs[i]['text'].upper()); i += 1
    end = len(rs)
    for j in range(len(rs) - 1, i - 1, -1):
        if 'BUY' in rs[j]['text'].upper():
            it['cost'] = num(rs[j]['text'].upper().split('BUY')[0]); end = j; break
    else:   # BUY not read: a bare price on the last row ("4,000")
        m = rs and re.fullmatch(r'(.*?)\s*\b(\d{1,2}[,.]\d{3})\W*', rs[-1]['text'])
        if m and len(rs) - 1 >= i:
            it['cost'] = num(m.group(2))
            if m.group(1):
                rs[-1] = dict(rs[-1], text=m.group(1))
            else:
                end = len(rs) - 1
    # stat block: stat lines, scope lines and other indented rows; ends at the first flush-left prose line
    scope = False       # inside a "(Ability, Ability, ...)" line that wraps
    while i < end:
        t = rs[i]['text']
        if t.startswith('(') or scope:
            scope = ')' not in t
            i += 1; continue
        if stat_of(t) or rs[i]['x'] > 35:
            it['statrows'].append((rs[i]['y'], t)); i += 1; continue
        break
    eff = ' '.join(r['text'] for r in rs[i:end])
    if cd is not None and 'On Use:' in eff:
        eff = eff.replace('On Use:', f'On Use ({cd}s):', 1)
    it['effect'] = eff
    return it


def row_crops(card, y):
    """Variant crops of one stat row of a 1x card image (PIL), for the vote."""
    from PIL import Image
    out = []
    for x0, k in ((0, 2), (0, 3), (44, 2), (44, 4)):
        c = card.crop((x0, int(y - 14), card.width, int(y + 14)))
        out.append(c.resize((c.width * k, c.height * k), Image.LANCZOS))
    return out


def resolve(it, votes):
    """Final stats and effect. votes[i] = OCR texts of statrows[i] from its row crops."""
    stats, extra = {}, []
    for (y, t), vs in zip(it['statrows'], votes):
        got = [s for s in map(stat_of, [t] + list(vs)) if s]
        keys = Counter(s[0] for s in got)
        if keys:
            key = keys.most_common(1)[0][0]
            vals = Counter(s[1] for s in got if s[0] == key and s[1])
            stats[key] = vals.most_common(1)[0][0] if vals else None
        else:       # an indented line we don't map (e.g. "40% Slow Resist") or the wrap of one
            t = re.sub(r'^\S{1,4}\s+(?=[+-]?\d)|^[^\w+-]{1,3}\s+', '', t)
            if extra and not re.match(r'^[+-]?\d', t):
                extra[-1] += ' ' + t
            else:
                extra.append(t)
    pre = ' '.join(x.rstrip('.') + '.' for x in extra)
    eff = (pre + ' ' + it['effect']).strip()
    eff = clean(eff)
    out = {'name': it['name'], 'cost': it['cost'], 'hero': 'HERO ITEM' in it['tags'], 'gadget': 'GADGET' in it['tags'],
           'stats': stats, 'effect': eff}
    return out
