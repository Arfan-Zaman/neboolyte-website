"""Check and lock brand colours in a generated image.

Usage:
  python colour_lock.py <image> --brand neboolyte|yesko [--out fixed.png]

What it does
  1. Measures the accent colour actually present and how far it is from the brand hex.
  2. Reports any stray colour (saturated pixels outside the brand's allowed hues).
  3. With --out, writes a corrected copy: accent pixels are moved to the exact brand hue and
     saturation (their light and shade are kept, so highlights and shadows still look real),
     and the darkest background is tinted to the exact brand ground colour.
"""
import argparse, colorsys, sys
import numpy as np
from PIL import Image

BRANDS = {
    "neboolyte": {"ground": "#0A0F16", "accents": {"neon lemon": "#DFFF3C"}},
    "yesko": {"ground": "#0C0F0E", "accents": {"volt lime": "#CCFF00", "signal pink": "#FF2E93"}},
}
HUE_WINDOW = 0.085     # how far (in hue turns) a pixel may be from an accent and still count as that accent
MIN_SAT, MIN_VAL = 0.38, 0.30


def hex_rgb(h):
    h = h.lstrip("#"); return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def rgb_to_hsv(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx, mn = a.max(-1), a.min(-1); d = mx - mn
    h = np.zeros_like(mx)
    m = d > 1e-6
    rm, gm, bm = m & (mx == r), m & (mx == g) & (mx != r), m & (mx == b) & (mx != r) & (mx != g)
    h[rm] = ((g - b)[rm] / d[rm]) % 6
    h[gm] = (b - r)[gm] / d[gm] + 2
    h[bm] = (r - g)[bm] / d[bm] + 4
    h = (h / 6) % 1
    s = np.where(mx > 1e-6, d / np.maximum(mx, 1e-6), 0)
    return h, s, mx


def hsv_to_rgb(h, s, v):
    i = np.floor(h * 6).astype(int) % 6; f = h * 6 - np.floor(h * 6)
    p, q, t = v * (1 - s), v * (1 - f * s), v * (1 - (1 - f) * s)
    out = np.zeros(h.shape + (3,), np.float32)
    for k, (r, g, b) in enumerate([(v, t, p), (q, v, p), (p, v, t), (p, q, v), (t, p, v), (v, p, q)]):
        m = i == k; out[m] = np.stack([r[m], g[m], b[m]], -1)
    return out


def hue_dist(h, target):
    d = np.abs(h - target); return np.minimum(d, 1 - d)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("image"); ap.add_argument("--brand", required=True, choices=BRANDS); ap.add_argument("--out")
    args = ap.parse_args()
    brand = BRANDS[args.brand]
    img = Image.open(args.image); alpha = img.getchannel("A") if img.mode == "RGBA" else None
    a = np.asarray(img.convert("RGB")).astype(np.float32) / 255
    h, s, v = rgb_to_hsv(a)
    coloured = (s > MIN_SAT) & (v > MIN_VAL)
    claimed = np.zeros(h.shape, bool)
    fixed_h, fixed_s = h.copy(), s.copy()
    print(f"{args.image}  ({args.brand})")
    for name, hx in brand["accents"].items():
        th, ts, tv = colorsys.rgb_to_hsv(*hex_rgb(hx))
        m = coloured & (hue_dist(h, th) < HUE_WINDOW) & ~claimed
        claimed |= m
        if m.sum() < 50:
            print(f"  {name} {hx}: not found in the image"); continue
        strong = m & (v >= np.percentile(v[m], 60))
        med = np.median(a[strong], 0)
        found = "#%02X%02X%02X" % tuple(int(round(c * 255)) for c in med)
        dh = float(np.median(hue_dist(h[strong], th))) * 360
        print(f"  {name}: target {hx}, found {found}, hue off by {dh:.1f} degrees, covers {m.mean() * 100:.1f}% of the image")
        fixed_h[m] = th
        fixed_s[m] = np.clip(s[m] * (ts / max(float(np.median(s[strong])), 1e-3)), 0, 1)   # keep soft edges soft, bring the core to target
    stray = coloured & ~claimed
    print(f"  stray colour: {stray.mean() * 100:.2f}% of the image" + ("  <-- REJECT if this is visible" if stray.mean() > 0.01 else ""))
    dark = v < 0.12
    if dark.any():
        med = np.median(a[dark], 0); print(f"  background: target {brand['ground']}, found #%02X%02X%02X" % tuple(int(round(c * 255)) for c in med))
    if args.out:
        out = hsv_to_rgb(fixed_h, fixed_s, v)
        g = np.array(hex_rgb(brand["ground"]), np.float32)
        w = np.clip(1 - v / 0.14, 0, 1)[..., None] * (s[..., None] < 0.5)      # only the darkest, uncoloured pixels
        lum = v[..., None] / max(g.max(), 1e-3)
        out = out * (1 - w) + np.clip(g * lum, 0, 1) * w
        res = Image.fromarray((out.clip(0, 1) * 255).round().astype(np.uint8))
        if alpha is not None: res.putalpha(alpha)
        res.save(args.out); print(f"  corrected copy written to {args.out}")


if __name__ == "__main__":
    sys.exit(main())
