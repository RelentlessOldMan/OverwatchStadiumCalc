# Build report/stadium-builds.html: one self-contained page with every data/*.json hero and the scripts inlined.
import json, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
heroes = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in sorted((root / "data").glob("*.json"))}
tpl = (root / "report/template.html").read_text(encoding="utf-8")

def inline(name, pre="", id=""):
    js = (root / "report" / name).read_text(encoding="utf-8")
    return (f'<script id="{id}">\n' if id else "<script>\n") + pre + js.replace("</", "<\\/") + "\n</script>"

data = "const HEROES = " + json.dumps(heroes, ensure_ascii=False).replace("</", "<\\/") + ";\n"
out = tpl.replace('<script src="engine.js"></script>', inline("engine.js", data, "engineJs")).replace('<script src="ui.js"></script>', inline("ui.js"))
(root / "report/stadium-builds.html").write_text(out, encoding="utf-8")
print("wrote report/stadium-builds.html")
