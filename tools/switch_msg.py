"""Which hero the armory shows, from an armory screenshot: OCR of the 'X switched to HERO (was OLD)' chat line under the
build panel, else the hero name under RANGE ARMORY in the header. Prints HERO, or NONE: <text read>."""
import os, re, subprocess, sys, json, tempfile
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB')
d = tempfile.mkdtemp()
for n, box in (('a_chat', (55, 920, 760, 995)), ('b_title', (165, 90, 700, 140))):
    c = im.crop(box)
    if n == 'a_chat':       # keep only the cyan chat text; the grey SAVE BUILD label overlaps a wrapped line
        c = c.point(lambda v: v)
        px = c.load()
        for y in range(c.height):
            for x in range(c.width):
                r, g, b = px[x, y]
                px[x, y] = (0, 0, 0) if (b - r < 60 or b < 150) else (255, 255, 255)
    c.resize((c.width * 3, c.height * 3), Image.LANCZOS).save(os.path.join(d, n + '.png'))
subprocess.run(['powershell', '-NoProfile', '-File', os.path.join(os.path.dirname(__file__), 'ocr.ps1'),
                '-Dir', d, '-Out', os.path.join(d, 'o.json')], check=True, capture_output=True)
res = {r['file']: ' '.join(l['text'] for l in r['lines']) for r in json.load(open(os.path.join(d, 'o.json'), encoding='utf-8-sig'))}


def fuzzy_in(name, text):
    """Does text contain something within OCR-slip distance of name (before the '(was OLD)' part)?"""
    from difflib import SequenceMatcher
    n = len(name)
    return any(SequenceMatcher(None, name.lower(), text[i:i + n].lower()).ratio() >= 0.75 for i in range(max(1, len(text) - n + 1)))


m = re.search(r'switched to (.+?) \(was', res.get('a_chat.png', ''))
title = res.get('b_title.png', '').strip()
if m and len(sys.argv) > 2:
    print(sys.argv[2] if fuzzy_in(sys.argv[2], m.group(1)) else 'NONE: wrong hero: ' + m.group(1))
elif m:
    print(m.group(1))
elif len(sys.argv) > 2 and fuzzy_in(sys.argv[2], res.get('a_chat.png', '').split('was')[0]):
    print(sys.argv[2])      # the line is garbled (e.g. wrapped under the SAVE BUILD button) but names the hero
else:
    print('NONE: ' + res.get('a_chat.png', '') + ' | ' + title)
