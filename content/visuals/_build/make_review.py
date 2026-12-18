# Builds content/review.html: every batch-1 piece in schedule order, with visuals, post text and first comment.
import re, html, glob, os
C = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # content/
order = [("No. 01, on approval","A1"),("No. 02, on approval","A2"),("No. 03, Tue 22 Dec, 9:30 am","P1"),("No. 04, Wed 23 Dec, 9:30 am","P2"),
         ("No. 05, Thu 24 Dec, 9:30 am","P8"),("No. 06, Tue 29 Dec, 9:30 am","P9"),("No. 07, Wed 30 Dec, 9:30 am","P12"),("No. 08, Thu 31 Dec, 9:30 am","P5"),
         ("No. 09, Tue 5 Jan, 9:30 am","P3"),("No. 10, Wed 6 Jan, 9:30 am","P10"),("No. 11, Thu 7 Jan, 9:30 am","P11"),("No. 12, Tue 12 Jan, 9:30 am","P4"),
         ("No. 13, Wed 13 Jan, 9:30 am","P6"),("No. 14, Thu 14 Jan, 9:30 am","P7")]
def md(path): return open(path).read()
def sect(s, name):
    m = re.search(r'## '+name+r'[^\n]*\n(.*?)(?=\n## |\Z)', s, re.S); return m.group(1).strip() if m else ''
def para(t):
    out=[]
    for b in re.split(r'\n\s*\n', t.strip()):
        b=html.escape(b).replace('\n','<br>')
        b=re.sub(r'\*\*(.+?)\*\*',r'<b>\1</b>',b); out.append(f'<p>{b}</p>')
    return '\n'.join(out)
import sys
BATCH2=[("No. 15, Thu 14 Jan","P13"),("No. 16, Tue 19 Jan","P14"),("No. 17, Wed 20 Jan","P15"),("No. 18, Thu 21 Jan","P16"),("No. 19, Wed 27 Jan","P17"),("No. 20, Thu 28 Jan","P18"),("No. 21, Fri 29 Jan (article)","A3"),("No. 22, Tue 2 Feb","P19"),("No. 23, Wed 3 Feb","P20"),("No. 24, Thu 4 Feb","P21"),("No. 25, Fri 5 Feb (article)","A4"),("No. 26, Tue 9 Feb","P22"),("No. 27, Wed 10 Feb","P23"),("No. 28, Thu 11 Feb","P24")]
OUT='review.html'
if len(sys.argv)>1 and sys.argv[1]=='2':
    order=BATCH2; OUT='review-batch2.html'
cards=[]
for when,pid in order:
    f = glob.glob(f'{C}/posts/{pid}-*.md') + glob.glob(f'{C}/articles/{pid}-*.md'); s = md(f[0])
    title = s.splitlines()[0].lstrip('# ').strip()
    vdir = f'{C}/visuals/{pid}'
    imgs = sorted(glob.glob(f'{vdir}/*slide-*.png'), key=lambda p:int(re.search(r'slide-(\d+)',p).group(1))) or (sorted(glob.glob(f'{vdir}/*cover*.png'))+sorted(glob.glob(f'{vdir}/*figure*.png'))) or sorted(glob.glob(f'{vdir}/*.png'))
    strip = ''.join(f'<img src="visuals/{pid}/{os.path.basename(p)}" loading="lazy">' for p in imgs)
    pdf = glob.glob(f'{vdir}/*.pdf')
    if pid.startswith('A'):
        body = s.split('---',2)[1] if s.count('---')>=2 else s
        text = para(body); comment=''
    else:
        text = para(sect(s,'Post text')); comment = para(sect(s,'First comment'))
        dt = re.search(r'Document title: ([^\n]+)', s)
        if dt: text = f'<p><b>Document title:</b> {html.escape(dt.group(1))}</p>' + text
    fc = para(sect(s,'Fact check'))
    cards.append(f'''<article><header><span class="when">{when}</span><h2>{html.escape(title)}</h2>
<span class="files">{'PDF: visuals/'+pid+'/'+os.path.basename(pdf[0]) if pdf else ''}</span></header>
<div class="strip {'wide' if pid.startswith('A') else ''}">{strip}</div>
<div class="cols"><div><h3>{'Article' if pid.startswith('A') else 'Post text'}</h3>{text}</div>
<div>{('<h3>First comment</h3>'+comment) if comment else ''}<h3>Fact check</h3>{fc}</div></div></article>''')
page = f'''<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><title>Neboolyte LinkedIn batch 1: review</title><style>
@font-face{{font-family:Sora;src:url(../site/node_modules/@fontsource-variable/sora/files/sora-latin-wght-normal.woff2)}}
@font-face{{font-family:Inter;src:url(../site/node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2)}}
body{{margin:0;background:#0A0F16;color:#EEF2F6;font:16px/1.55 Inter,system-ui,sans-serif}}
main{{max-width:1180px;margin:0 auto;padding:48px 24px 96px}}
h1{{font-family:Sora;font-size:40px;letter-spacing:-.02em;margin:0 0 8px}} .lead{{color:#A6B0BD;max-width:70ch}}
article{{border-top:1px solid rgba(201,207,216,.18);padding:40px 0}}
header{{display:flex;flex-wrap:wrap;align-items:baseline;gap:16px}} h2{{font-family:Sora;font-size:26px;margin:0;letter-spacing:-.01em}}
.when{{color:#DFFF3C;font-weight:600}} .files{{color:#6B7889;font-size:14px}}
.strip{{display:flex;gap:10px;overflow-x:auto;padding:18px 0}} .strip img{{height:360px;border-radius:8px;flex:none}} .strip.wide img{{height:300px}}
.cols{{display:grid;grid-template-columns:3fr 2fr;gap:40px}} h3{{font-size:13px;color:#A6B0BD;font-weight:600;margin:18px 0 6px}}
p{{margin:0 0 12px;max-width:72ch}} .cols>div:last-child p{{color:#A6B0BD;font-size:14px}}
@media (max-width:800px){{.cols{{grid-template-columns:1fr}} .strip img{{height:260px}}}}
</style></head><body><main><h1>Neboolyte Field Notes 01–14: review before publishing</h1>
<p class="lead">Fourteen pieces in schedule order (Adelaide time), repositioned: no Yesko; AI agents, AI ads, media buying, branding, development and custom tools added. Swipe each row to see every slide. Nothing is scheduled or posted until Arfan approves. Source notes: plan.md, research.md, linkedin-research.md.</p>
{''.join(cards)}</main></body></html>'''
open(f'{C}/'+OUT,'w').write(page); print('ok', len(cards))
