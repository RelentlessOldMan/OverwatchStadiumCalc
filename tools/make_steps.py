"""Write tools/steps_hero.txt: a generic ow-batch capture of one hero's Range Armory (opened on Hero Builder).
Crops: header (name), stats (base Life bar), every item cell's hover card as a 420-px strip centred on the cell
(wide/<tab>_<col>_<row>), and the Power tab."""
X = [538, 642, 746, 884, 988, 1092, 1231, 1335, 1438]
Y = [392, 509, 626, 743, 860]
TABS = [('weapon', 536), ('ability', 650), ('survival', 763), ('gadgets', 886)]
s = ['wait 600', 'shot builder', 'click 675 197', 'wait 600']
for tab, tx in TABS:
    s += [f'click {tx} 253', 'hover 1700 1000', 'wait 500', f'crop grid_{tab} 470 280 1150 680']
    for c, x in enumerate(X):
        for r, y in enumerate(Y):
            s += [f'hover {x} {y}', 'wait 350', f'crop wide/{tab}_{c}_{r} {x - 210} 150 420 930']
    s += ['hover 1700 1000']
s += ['click 767 197', 'hover 1700 1000', 'wait 700', 'crop powers 470 245 1410 700']
open('tools/steps_hero.txt', 'w').write('\n'.join(s) + '\n')
print(len(s), 'steps')
