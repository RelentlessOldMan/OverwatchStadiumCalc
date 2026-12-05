"""Read one hero's captured armory item cards into item records.

Input: <dir>/wide/<tab>_<col>_<row>.png, each a 420-px-wide strip centred on the hovered grid cell (from the steps
file made by make_steps.py). Columns 0-2 are Common, 3-5 Rare, 6-8 Epic.
Output: <dir>/cards/ (the cards, 1x), <dir>/items.json (records in data/<hero>.json form, plus 'file')."""
import json, os, re, shutil, subprocess, sys
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from card_box import card_box
from parse_cards import parse, row_crops, resolve, num, clean, SCALE

TABS = {'weapon': 'Weapon', 'ability': 'Ability', 'survival': 'Survival', 'gadgets': 'Gadget'}
RARITY = ['Common'] * 3 + ['Rare'] * 3 + ['Epic'] * 3
HALF = 210


def ocr(folder, out):
    subprocess.run(['powershell', '-NoProfile', '-File', os.path.join(os.path.dirname(__file__), 'ocr.ps1'),
                    '-Dir', folder, '-Out', out], check=True, capture_output=True)
    return {r['file'][:-4]: r['lines'] for r in json.load(open(out, encoding='utf-8-sig'))}


def run(d):
    wide, cards, big, rowd = (os.path.join(d, x) for x in ('wide', 'cards', 'cards2', 'rows'))
    for p in (cards, big, rowd):
        shutil.rmtree(p, ignore_errors=True); os.makedirs(p)
    for f in sorted(os.listdir(wide)):
        im = Image.open(os.path.join(wide, f)).convert('RGB')
        b = card_box(im, HALF, 0)
        if not b:
            continue
        c = im.crop((b[0], b[1], b[2] + 1, b[3] + 1))
        c.save(os.path.join(cards, f))
        c.resize((c.width * SCALE, c.height * SCALE), Image.LANCZOS).save(os.path.join(big, f))
    main = ocr(big, os.path.join(d, 'ocr.json'))
    parsed = {n: parse(ls) for n, ls in main.items()}
    for n, it in parsed.items():
        card = Image.open(os.path.join(cards, n + '.png'))
        for i, (y, _) in enumerate(it['statrows']):
            for j, c in enumerate(row_crops(card, y)):
                c.save(os.path.join(rowd, f'{n}__{i}__{j}.png'))
        if not it['cost']:      # cost row missed: read the bottom strip on its own
            c = card.crop((0, card.height - 40, card.width - 60, card.height))
            c.resize((c.width * 3, c.height * 3), Image.LANCZOS).save(os.path.join(rowd, f'{n}__cost.png'))
    rows = ocr(rowd, os.path.join(d, 'ocr_rows.json'))
    for n, it in parsed.items():
        if not it['cost']:
            it['cost'] = num(' '.join(l['text'] for l in rows.get(f'{n}__cost', [])).upper().split('BUY')[0])
    items, seen = [], set()
    for n, it in sorted(parsed.items(), key=lambda kv: (list(TABS).index(kv[0].split('_')[0]), kv[0])):
        votes = [[' '.join(l['text'] for l in rows.get(f'{n}__{i}__{j}', [])) for j in range(4)]
                 for i in range(len(it['statrows']))]
        r = resolve(it, votes)
        tab, col, _ = n.split('_')
        if r['name'] in seen:       # a card left over from the previous hover
            continue
        seen.add(r['name'])
        rec = {'name': r['name'], 'tab': TABS[tab], 'rarity': RARITY[int(col)], 'cost': r['cost']}
        if r['hero']:
            rec['hero'] = True
        if tab == 'gadgets':
            rec['gadget'] = True
        rec['stats'] = r['stats']
        if r['effect']:
            rec['effect'] = r['effect']
        rec['file'] = n
        items.append(rec)
    json.dump(items, open(os.path.join(d, 'items.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    shutil.rmtree(big); shutil.rmtree(rowd)
    return items


def powers(d):
    """The 12 power cards from the Power tab crop (4 x 3 grid), plus base Life and the hero name from the
    Hero Builder shot. Writes <dir>/powers.json."""
    tmp = os.path.join(d, 'ptmp')
    shutil.rmtree(tmp, ignore_errors=True); os.makedirs(tmp)
    im = Image.open(os.path.join(d, 'powers.png')).convert('RGB')
    for r, y in enumerate((8, 243, 477)):
        for c, x in enumerate((7, 359, 711, 1063)):
            for part, box in (('n', (x + 88, y + 20, x + 300, y + 68)), ('t', (x + 12, y + 80, x + 330, y + 212))):
                p = im.crop(box)
                p.resize((p.width * 2, p.height * 2), Image.LANCZOS).save(os.path.join(tmp, f'p{r}{c}{part}.png'))
    b = Image.open(os.path.join(d, 'builder.png')).convert('RGB')
    for n, box in (('life', (385, 705, 450, 745)),):
        p = b.crop(box)
        p.resize((p.width * 3, p.height * 3), Image.LANCZOS).save(os.path.join(tmp, n + '.png'))
    res = ocr(tmp, os.path.join(tmp, 'ocr.json'))
    out = {'life': num(' '.join(l['text'] for l in res.get('life', []))), 'powers': []}
    for k in sorted(x[:3] for x in res if x.startswith('p') and x.endswith('n')):
        name = ' '.join(l['text'] for l in res[k + 'n'])
        text = ' '.join(l['text'] for l in sorted(res.get(k + 't', []), key=lambda l: l['y']))
        text = clean(text)
        if name:
            out['powers'].append({'name': name, 'text': text})
    shutil.rmtree(tmp)
    json.dump(out, open(os.path.join(d, 'powers.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    return out


if __name__ == '__main__':
    print(len(run(sys.argv[1])), 'items')
    print(json.dumps(powers(sys.argv[1]), ensure_ascii=False, indent=1))
