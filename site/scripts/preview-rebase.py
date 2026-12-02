import os, re, sys
root, base = sys.argv[1], sys.argv[2]
names = sorted([n for n in os.listdir(root) if n != "_astro"], key=len, reverse=True)
names = [re.escape(n[:-5] if n.endswith(".html") and n != "index.html" else n) for n in names if n != "index.html"]
pat = re.compile(r'''(["'`(=])/(''' + "|".join(names) + r''')(?=[/"'`?#)\s$])''')
home = re.compile(r'(href=["\'])/(["\'#?])')
n = 0
for d, _, fs in os.walk(root):
    for f in fs:
        if not f.endswith((".html", ".js", ".css")): continue
        p = os.path.join(d, f); s = open(p, encoding="utf-8").read()
        t = pat.sub(lambda m: m.group(1) + base + "/" + m.group(2), s)
        t = home.sub(lambda m: m.group(1) + base + "/" + m.group(2), t)
        if f.endswith(".html"): t = t.replace("<head>", '<head><meta name="robots" content="noindex, nofollow">', 1)
        if t != s: open(p, "w", encoding="utf-8").write(t); n += 1
open(os.path.join(root, ".nojekyll"), "w").close()
open(os.path.join(root, "robots.txt"), "w").write("User-agent: *\nDisallow: /\n")
print("rewrote", n, "files; names:", len(names))
