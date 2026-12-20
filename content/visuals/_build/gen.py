# Field Notes deck generator: one frame for every carousel.
# Usage: python gen.py  -> writes bN-*.html decks listed in batch2.py
import html as H

CTA = '''<div class="cta" style="top:1040px"><span class="btn">Book a free 30-minute call</span><span class="where">Link in the post<br><span class="mono">neboolyte.com/book</span></span></div>'''

def foot(i, n):
    return f'<div class="foot"><span class="brand"><i></i><b>Neboolyte</b></span><span class="pg">{i}/{n}</span></div><div class="grain"></div>'

def track(k, tot):
    return '<div class="track">' + ''.join(f'<i class="{"done" if j < k else "now" if j == k else ""}"></i>' for j in range(tot)) + '</div>'

def deck(title, series, css, slides):
    """slides: list of dicts. kinds: cover{hero,h,sub,swipe,htop,stop,hsize}, step{label,h,fig,figtop,do,dotop,k,tot}, plain{label,h,fig,figtop,do,dotop}, end{h,sub}"""
    n = len(slides); out = []
    for i, s in enumerate(slides, 1):
        k = s['kind']
        if k == 'cover':
            out.append(f'''<section class="slide cover2" id="s{i}"><div class="swipe">{s.get('swipe','Swipe through')}</div>
{s['hero']}
<div class="h" style="top:{s.get('htop',720)}px;font-size:{s.get('hsize',98)}px">{s['h']}</div>
<div class="sub" style="top:{s.get('stop',1040)}px">{s['sub']}</div>
{foot(i,n)}</section>''')
        elif k in ('step', 'plain'):
            tr = track(s['k'], s['tot']) if k == 'step' else ''
            lt = '' if k == 'step' else ' style="top:84px"'
            ht = '' if k == 'step' else ' style="top:140px"'
            do = f'<div class="do" style="top:{s.get("dotop",1070)}px">{s["do"]}</div>' if s.get('do') else ''
            out.append(f'''<section class="slide" id="s{i}">{tr}
<div class="step"{lt}>{s['label']}</div>
<div class="h q"{ht}>{s['h']}</div>
<div class="fig" style="height:auto;top:{s.get('figtop',420)}px">{s['fig']}</div>
{do}
{foot(i,n)}</section>''')
        elif k == 'end':
            out.append(f'''<section class="slide end" id="s{i}"><div class="big"></div>
<div class="h" style="top:{s.get('htop',640)}px">{s['h']}</div>
<div class="sub" style="top:{s.get('stop',870)}px">{s['sub']}</div>
{CTA}
{foot(i,n)}</section>''')
    return f'''<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><title>{H.escape(title)}</title><link rel="stylesheet" href="deck.css"><link rel="stylesheet" href="batch2.css"><style>{css}</style></head>
<body style="--ser:'Field Notes {series}'"><main>
{chr(10).join(out)}
</main><script>const n=location.hash.slice(1);if(n){{document.body.classList.add('one');document.getElementById(n).classList.add('on')}}</script></body></html>'''
