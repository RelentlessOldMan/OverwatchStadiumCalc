# Write a hero data file in the repo's layout: 2-space indent, one power / item per line, blank line between armory tabs.
import json, sys

def dumps(d):
    one = lambda x: json.dumps(x, ensure_ascii=False)
    head = {k: v for k, v in d.items() if k not in ('powers', 'items')}
    out = json.dumps(head, indent=2, ensure_ascii=False)[:-2] + ',\n'
    for k in ('powers', 'items'):
        xs, rows = d.get(k, []), []
        for i, x in enumerate(xs):
            gap = '\n' if i and x.get('tab') != xs[i - 1].get('tab') else ''
            rows.append(gap + '    ' + one(x))
        out += f'  "{k}": [\n' + ',\n'.join(rows) + '\n  ]' + (',\n' if k == 'powers' else '\n')
    return out + '}\n'

if __name__ == '__main__':
    p = sys.argv[1]
    d = json.load(open(p, encoding='utf-8'))
    open(p, 'w', encoding='utf-8', newline='\n').write(dumps(d))
