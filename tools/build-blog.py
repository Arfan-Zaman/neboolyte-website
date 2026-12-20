#!/usr/bin/env python3
"""Turn the Field Notes articles in content/articles into blog posts for the site.
Strips the planning header and the 'Fact check' notes, converts images to WebP in site/public/blog.
Run from the repo root:  python3 tools/build-blog.py
"""
import re, subprocess, pathlib, json
ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC, OUT, IMG = ROOT / "content/articles", ROOT / "site/src/content/blog", ROOT / "site/public/blog"
# Publish dates follow content/plan.md. A post dated in the future stays hidden until the site is rebuilt on or after that day.
META = {
    "A1": ("2026-12-18", "Search and Maps"), "A2": ("2026-12-18", "AI agents"),
    "A3": ("2027-01-29", "Automation"), "A4": ("2027-02-05", "Development"),
}
def webp(src: pathlib.Path) -> str:
    dst = IMG / (src.stem.replace("-1920x1080", "") + ".webp")
    if not dst.exists() or dst.stat().st_mtime < src.stat().st_mtime:
        subprocess.run(["cwebp", "-quiet", "-q", "82", "-resize", "1600", "0", str(src), "-o", str(dst)], check=True)
    return f"/blog/{dst.name}"
for f in sorted(SRC.glob("A*.md")):
    key = f.name.split("-")[0]; date, topic = META[key]
    text = f.read_text()
    title = re.match(r"# A\d+: (.+)", text).group(1).strip()
    body = text.split("\n---\n", 1)[1].split("## Fact check")[0].strip()
    lede = re.search(r"\*\*(.+?)\*\*", body, re.S).group(1).strip()
    body = body.replace(f"**{lede}**", "", 1).strip()
    body = re.sub(r"\[Image: visuals/(A\d+)/([\w-]+\.png)\]", lambda m: f"![]({webp(ROOT / 'content/visuals' / m.group(1) / m.group(2))})", body)
    body = re.sub(r"(?<![\(/\w])neboolyte\.com/book", "[neboolyte.com/book](/book)", body).replace("https://[neboolyte.com/book](/book)", "[neboolyte.com/book](/book)")
    cover = webp(ROOT / f"content/visuals/{key}/{key}-cover-1920x1080.png")
    slug = f.stem.split("-", 1)[1]
    fm = {"title": title, "description": lede, "date": date, "topic": topic, "cover": cover, "words": len(body.split())}
    (OUT / f"{slug}.md").write_text("---\n" + "\n".join(f"{k}: {json.dumps(v)}" for k, v in fm.items()) + "\n---\n\n" + body + "\n")
    print(slug, date, fm["words"], "words")
