# OverwatchStadiumCalc 🎯

**Tells you what to buy in Overwatch Stadium for the money you have, to get the most damage.** Pick a hero and a build type, enter your cash, and it searches every legal build (up to 6 items, at most 1 gadget) for the best one, using item stats and prices read from the in-game Range Armory. Soldier: 76 for now.

![OverwatchStadiumCalc in action](docs/screenshot.png)

## Why

Stadium items mix Weapon Power, Attack Speed, ammo and odd effects at very different prices, and the best mix changes with your budget and with what you're optimizing for. Burst damage in Soldier's 0.5 s Super Visor window favours an even WP/AS split; sustained DPS favours Weapon Power, because Attack Speed doesn't shorten the reload. Working that out by hand between rounds isn't practical.

## Usage

```
python tools/build_report.py
```

Then open `report/stadium-builds.html` in a browser. Everything runs in the page, offline.

- **Build type:** Max DPS, Max Weapon Power, Max Ability Power or Max Attack Speed.
- **Max DPS options:** optimize for the 0.5 s Super Visor burst, and whether you have the Chaingun power.
- **Money to spend:** shows the shopping list, money left over, and the next budget that buys an upgrade.

Below that: the assumptions (all editable), a WP vs AS split chart, the best build at every budget, an A/B compare, and the full captured item list.

## How it works

- **Data:** `data/soldier76.json` holds every armory item (tab, rarity, cost, stats, effect text) plus the hero's base numbers. It was captured by screenshotting the Range Armory and reading the item cards. The capture scripts only read screen pixels and only send input while the armory is open.
- **Base numbers, checked in game:** 18 body damage per shot; 9.0 shots/s and a 1.55 s reload, timed from a recording of the ammo counter over 5 magazines (`tools/ammo_timing.py`); Attack Speed doesn't change the reload; Weapon Power and Attack Speed cap at 100%.
- **Model:** damage per shot = base × (1 + WP), fire rate = base × (1 + AS), magazine = base × (1 + ammo) rounded down. Super Visor counts auto-aimed body shots in the window. Chaingun adds +0.5% WP per shot up to 100 stacks; stacks survive Helix and reset on reload or on letting go of the trigger. The page lists which item effects are counted and which aren't.
- **Search:** an exact depth-first search over every build, with dominance pruning (an item is only tried once every cheaper-or-equal item that beats it on every stat is already in the build). About 60,000 builds in ~15 ms. The best build per 250-credit budget step is then carried forward, so each budget shows the best build you can afford.

## Layout

```
data/soldier76.json        captured items, powers and base numbers
report/template.html       page markup and styles
report/engine.js           damage model and build search (no DOM; runs under node too)
report/ui.js               the page's controls, tables and chart
tools/build_report.py      inlines data + scripts into report/stadium-builds.html
tools/ow-capture.ps1       focus the game, click/press keys, screenshot, refocus
tools/ow-batch.ps1         run a list of armory steps (clicks, hovers, crops) with an armory-open guard
tools/steps_*.txt, pos_sg.json   step lists and card positions used for the capture
tools/ref_armory_header.png      reference image for the armory-open guard
tools/ammo_timing.py       time shots and reloads from a recording of the ammo counter
```

## Contributing

This is a personal tool, published as-is, and doesn't take issues or pull requests. Fork it and make it your own. 🎯

## License

MIT — see [LICENSE](LICENSE). © 2026 RelentlessOldMan.

Overwatch is a trademark of Blizzard Entertainment. This is an unofficial fan tool and isn't affiliated with or endorsed by Blizzard.
