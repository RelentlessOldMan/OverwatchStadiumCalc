"""Sanity report for captured heroes: item count, items with cost 0, no stats or an unread stat value, odd costs."""
import json, os, sys
for d in sys.argv[1:]:
    p = os.path.join(d, 'items.json')
    if not os.path.exists(p):
        print(d, 'no items.json'); continue
    it = json.load(open(p, encoding='utf-8'))
    bad = {'cost0': [i['name'] for i in it if not i['cost']],
           'oddcost': [f"{i['name']}={i['cost']}" for i in it if i['cost'] and (i['cost'] % 250 or i['cost'] > 15000)],
           'nostats': [i['name'] for i in it if not i['stats'] and not i.get('effect')],
           'nullstat': [i['name'] for i in it if None in i['stats'].values()]}
    print(os.path.basename(d), len(it), sum(1 for i in it if i.get('hero')), {k: v for k, v in bad.items() if v})
