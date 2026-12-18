# Neboolyte content engine

Indirect marketing: posts and articles that teach first and invite a call at the end.

| File | What it is |
|---|---|
| `research.md` | Demand research with named sources (Ubersuggest AU volumes, Google autocomplete, Reddit) |
| `plan.md` | Pain points → services → platforms, batch 1 list, rhythm |
| `posts/` | Social posts: slide copy, caption, fact check |
| `articles/` | Blog articles for neboolyte.com |
| `visuals/options/` | Visual directions for approval |
| `visuals/_build/` | Sources: `cover.html` (layouts, rendered with headless Chrome) and `render_pin.py` (Blender 3D scene, free, ~20 s a frame) |

Rules: no invented proof, numbers only with a named source, Australian English, nothing posted without Arfan's yes. This repo is public: no client details or prices here.

Re-render a cover: `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars --allow-file-access-from-files --window-size=1080,1350 --screenshot=out.png "file://$PWD/visuals/_build/cover.html#C"`
Re-render the 3D pin: `/Applications/Blender.app/Contents/MacOS/Blender -b -P visuals/_build/render_pin.py -- "$PWD/visuals/_build/pin-1080.png" 200 1080`
