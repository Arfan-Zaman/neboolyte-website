# Dump outlined Geist glyphs for the wordmark as JSON.
# Run: /opt/miniconda3/bin/python -I glyphs.py <font.woff2> <wght> <out.json>
import sys, os, json
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "pylib"))
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen

src, wght, out = sys.argv[1], float(sys.argv[2]), sys.argv[3]
font = TTFont(src)
font = instancer.instantiateVariableFont(font, {"wght": wght})
gs = font.getGlyphSet()
cmap = font.getBestCmap()
res = {"unitsPerEm": font["head"].unitsPerEm, "wght": wght, "glyphs": {}}
os2 = font["OS/2"]
res["xHeight"] = getattr(os2, "sxHeight", None)
res["capHeight"] = getattr(os2, "sCapHeight", None)
for ch in "neboolyt":
    name = cmap[ord(ch)]
    pen = SVGPathPen(gs)
    gs[name].draw(pen)
    bp = BoundsPen(gs)
    gs[name].draw(bp)
    res["glyphs"][ch] = {"d": pen.getCommands(), "adv": gs[name].width, "bounds": bp.bounds}
json.dump(res, open(out, "w"))
print({k: (v["adv"], v["bounds"]) for k, v in res["glyphs"].items()}, res["xHeight"], res["unitsPerEm"])
