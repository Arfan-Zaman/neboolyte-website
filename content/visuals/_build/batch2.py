# Batch 2 carousel specs (Field Notes 15-28). Run: /opt/miniconda3/bin/python -I batch2.py
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen import deck

def wt(when, it, hot=True):
    return f'''<div class="wt"><div class="card"><span class="tag">When</span><div class="big2">{when}</div></div><div class="ln"></div>
<div class="card{' hot' if hot else ''}"><span class="tag">It</span><div class="mid" style="color:var(--t)">{it}</div></div></div>'''
def cards(items):  # items: (cls, icon, title, label)
    out = []
    for c, ic, t, l in items:
        icon = '<span class="tick">✓</span>' if ic == 'y' else '<span class="cross">✕</span>' if ic == 'n' else f'<span class="tick">{ic}</span>' if ic else ''
        out.append(f'<div class="card {c} row">{icon}<div><div class="big2">{t}</div>{f"<div class=lbl>{l}</div>" if l else ""}</div></div>')
    return '<div class="col" style="gap:22px">' + ''.join(out) + '</div>'
def checks(items):
    return '<div class="panel chk" style="padding:40px 44px">' + ''.join(f'<div class="row"><span class="tick">✓</span>{x}</div>' for x in items) + '</div>'

D = {}

# ---- P13 / No. 15: 5 automations ----
auto = [("Missed-call text back", "A call goes unanswered", "Texts the caller straight away: sorry we missed you, here's how to book."),
        ("Quote follow-up", "A quote has had no reply for a few days", "Sends a friendly check-in, and reminds you to call."),
        ("Appointment reminder", "A booking is a day away", "Sends the time, the address and a link to reschedule."),
        ("Review request", "A job is marked done", "Texts a thank-you and your Google review link."),
        ("Invoice reminder", "An invoice is overdue", "Sends a polite reminder with a link to pay.")]
s = [dict(kind='cover', swipe='Swipe for all five', hero='<div style="position:absolute;left:88px;right:88px;top:140px;display:grid;gap:14px">' + ''.join(f'<div class="tog">{a[0]}<span class="sw"></span></div>' for a in auto) + '</div>',
          h='5 automations every service business should have', sub='Set them up once. They work every day.', htop=740, hsize=92, stop=1060)]
for i, (t, w, it) in enumerate(auto):
    s.append(dict(kind='step', k=i, tot=5, label=f'Automation {i+1} of 5', h=t, fig=wt(w, it), figtop=360,
                  do='<b>Why it matters:</b> ' + ["a quick reply can catch the customer before they ring the next business on the list.",
                                                  "quotes often go quiet because people get busy, not because they said no.",
                                                  "fewer no-shows, and fewer calls asking \"what time was it again?\"",
                                                  "the best time to ask is while the customer is still pleased.",
                                                  "you get paid without the awkward phone call."][i], dotop=1060))
s.append(dict(kind='end', h='We set these up for you.', sub='Connected to the phone, calendar, CRM and invoicing you already use.'))
D['P13'] = ('P13: 5 automations every service business should have', '15', '', s)

# ---- P14 / No. 16: homepage before they scroll ----
mock = '''<div class="bw"><div class="bar"><i></i><i></i><i></i><span>smithelectrical.com.au</span></div><div class="pgc">
<div style="font-family:Sora;font-weight:700;font-size:44px;line-height:1.15"><span class="nb">1</span>Electrician in Unley</div>
<div style="font-size:28px;color:#C9CFD8;margin-top:16px"><span class="nb">2</span>Unley and the eastern suburbs</div>
<div style="font-size:28px;color:var(--l);margin-top:16px"><span class="nb">3</span>★★★★★ Google reviews</div>
<div style="margin-top:26px"><span class="nb">4</span><span class="btnm">Book a job</span>&nbsp;&nbsp;<span class="nb">5</span><span class="ghost" style="margin-left:0">08 7010 0123</span></div>
<div class="skel" style="width:70%;margin-top:34px"></div><div class="skel" style="width:52%"></div>
</div></div>'''
s = [dict(kind='cover', swipe='Swipe for the five', hero=f'<div style="position:absolute;left:88px;right:88px;top:120px;transform:scale(.86);transform-origin:top center">{mock}</div>',
          h='5 things your homepage must show', sub='Before the visitor scrolls, the first screen does the selling.', htop=650, hsize=96, stop=1000),
     dict(kind='plain', label='The first screen', h='Everything above the fold', figtop=330, fig=mock + '''<div class="col" style="gap:18px;margin-top:30px;font-size:32px;color:#C9CFD8">
<div><span class="nb">1</span>What you do &nbsp;<span class="nb">2</span>Where &nbsp;<span class="nb">3</span>Real proof</div><div><span class="nb">4</span>One clear action &nbsp;<span class="nb">5</span>A tap-to-call number</div></div>'''),
     dict(kind='plain', label='Common miss', h='Say what you do, not how you feel', figtop=380,
          fig=cards([('dead', 'n', '"Welcome to our website"', 'Says nothing to a visitor or to Google'), ('dead', 'n', '"Excellence in every job"', 'Every competitor says this too'), ('hot', 'y', '"Electrician in Unley and the eastern suburbs"', 'Service and place, in plain words')]),
          do='<b>Proof must be real:</b> your actual rating, real job photos, genuine reviews. Never stock photos pretending to be your work.', dotop=1050),
     dict(kind='plain', label='Test it', h='Check it on a phone, not a laptop', figtop=360,
          fig=checks(['Can you tell what the business does in one glance?', 'Is the area served on the first screen?', 'Is there one obvious button?', 'Does the number call when you tap it?', 'Does it load fast on mobile data?']),
          do='Hand your phone to someone who doesn\'t know your business. Ask them what you do and how to book.', dotop=1030),
     dict(kind='end', h='Want a homepage that works?', sub='We design and build websites, online shops and apps, starting from what your customers need to see first.')]
D['P14'] = ('P14: Before they scroll: 5 things your homepage must show', '16', '', s)

# ---- P15 / No. 17: anatomy of an ad ----
admock = '''<div class="bw" style="max-width:640px;margin:0 auto"><div class="pgc" style="padding:24px">
<div style="display:flex;gap:14px;align-items:center"><span style="width:52px;height:52px;border-radius:50%;background:#3A4452;display:block"></span><div><div style="font-family:Sora;font-weight:600;font-size:24px">Smith Plumbing</div><div style="font-size:18px;color:var(--steel)">Sponsored</div></div></div>
<div style="font-size:26px;margin:18px 0;line-height:1.35"><b>Water backing up in the shower?</b> Same-day drain clearing in Unley. Fixed price before we start.</div>
<div style="height:300px;border-radius:16px;background:radial-gradient(60% 60% at 60% 40%,rgba(223,255,60,.28),transparent 70%),linear-gradient(160deg,#C9CFD8,#4A5564 55%,#16212F);position:relative"><span style="position:absolute;left:16px;bottom:14px;font-size:20px;color:#fff">Real job photo</span></div>
<div style="display:flex;justify-content:space-between;align-items:center;margin-top:16px"><span style="font-size:22px;color:#C9CFD8">smithplumbing.com.au</span><span class="btnm" style="font-size:22px;padding:12px 22px">Book now</span></div>
</div></div>'''
tags = '<span class="pin" style="left:{}px;top:{}px;width:auto;padding:0 18px;border-radius:25px;font-size:22px">{}</span>'
cov = f'<div style="position:absolute;left:88px;right:88px;top:110px;transform:scale(.9);transform-origin:top center">{admock}' + tags.format(150, 90, 'Hook') + tags.format(620, 120, 'Offer') + tags.format(560, 330, 'Proof') + tags.format(640, 520, 'Action') + '</div>'
s = [dict(kind='cover', swipe='Swipe for the parts', hero=cov, h='Anatomy of an ad that works', sub='Four parts. AI can write the versions; you keep them true.', htop=760, stop=1000),
     dict(kind='step', k=0, tot=4, label='Part 1 of 4', h='Hook: stop the scroll', figtop=380,
          fig=cards([('dead', 'n', '"Professional plumbing services"', 'Could be anyone'), ('hot', 'y', '"Water backing up in the shower?"', 'The customer\'s problem, in their words')]),
          do='<b>Use AI here:</b> ask for 20 hooks written as the customer\'s problem, then test the best three.', dotop=980),
     dict(kind='step', k=1, tot=4, label='Part 2 of 4', h='Proof: show, don\'t claim', figtop=380,
          fig=cards([('hot', 'y', 'Real job photos', 'Your work, your van, your team'), ('hot', 'y', 'Your actual rating and reviews', 'Quoted as they are'), ('dead', 'n', 'AI pictures of work you didn\'t do', 'Or numbers you can\'t back up')]),
          do='If a customer would feel misled seeing the real job, the ad has crossed the line.', dotop=1050),
     dict(kind='step', k=2, tot=4, label='Part 3 of 4', h='Offer: specific beats clever', figtop=380,
          fig=cards([('dead', 'n', '"Quality service at great prices"', ''), ('hot', 'y', '"Same-day drain clearing in Unley. Fixed price before we start."', 'What, where, and why now')]),
          do='Only offer what you can deliver every time. The offer stays the same in every AI version.', dotop=960),
     dict(kind='step', k=3, tot=4, label='Part 4 of 4', h='Action: one next step', figtop=380,
          fig=cards([('dead', 'n', 'Call, email, visit, follow us, download...', 'Too many choices, so nobody chooses'), ('hot', 'y', 'Book now', 'Goes to a page that matches the ad')]),
          do='Send the click to a page that repeats the hook and the offer, not to your homepage.', dotop=960),
     dict(kind='end', h='We make the ads and run them.', sub='AI-made versions, checked by people, tested on Google, Meta, TikTok and LinkedIn.')]
D['P15'] = ('P15: Anatomy of an ad that works', '17', '', s)

# ---- P16 / No. 18: 7 questions for any agency ----
qs = [("Who will actually do the work?", "Good answer: names and roles, and who you talk to each week."),
      ("What exactly is included each month?", "Good answer: a written list of tasks, not just \"SEO services\"."),
      ("Who owns the accounts and the website?", "Good answer: you, in your name, with them as managers."),
      ("How do I leave, and what does it cost?", "Good answer: the notice period and any fees, in writing."),
      ("What can I see for myself?", "Good answer: your own logins to ads and analytics, not just a PDF."),
      ("What do you promise, and what's in the fine print?", "Good answer: promises about the work, not guaranteed rankings."),
      ("What happens if it isn't working?", "Good answer: when you'll review it together, and what changes.")]
def qslide(lo, hi, k):
    return dict(kind='step', k=k, tot=3, label=f'Questions {lo+1} to {hi}', h='Ask before you sign', figtop=330,
                fig='<div class="qa">' + ''.join(f'<div class="card"><div class="big2"><span style="color:var(--l)">{j+1}.</span> {qs[j][0]}</div><div class="lbl">{qs[j][1].replace("Good answer:", "<b>Good answer:</b>")}</div></div>' for j in range(lo, hi)) + '</div>')
s = [dict(kind='cover', swipe='Swipe for all seven', hero='<div style="position:absolute;left:88px;right:88px;top:120px;display:grid;gap:12px">' + ''.join(f'<div class="tog" style="font-size:28px;padding:18px 26px"><span><span style="color:var(--l);font-family:GMono">{i+1:02d}</span>&nbsp;&nbsp;{q[0]}</span></div>' for i, q in enumerate(qs)) + '</div>',
          h='7 questions to ask any agency before you sign', sub='Including us.', htop=780, hsize=90, stop=1080),
     qslide(0, 3, 0), qslide(3, 5, 1), qslide(5, 7, 2),
     dict(kind='end', h='Ask us all seven.', sub='We\'ll answer each one on a free call, in writing if you like.')]
D['P16'] = ('P16: 7 questions to ask any agency before you sign', '18', '', s)

# ---- P17 / No. 19: one page per service ----
def sitemap(kids, on):
    return f'''<div class="tree"><div class="root">Your website</div><div style="width:3px;height:30px;background:rgba(201,207,216,.3)"></div>
<div class="kids" style="grid-template-columns:repeat({len(kids)},1fr)">''' + ''.join(f'<div class="kid {"on" if on else ""}">{k}</div>' for k in kids) + '</div></div>'
s = [dict(kind='cover', swipe='Swipe for the fix', hero=f'<div style="position:absolute;left:88px;right:88px;top:150px">{sitemap(["Switchboards", "Power points", "Safety checks", "Lighting"], True)}<div class="pill" style="display:block;margin:40px auto 0;width:max-content;font-size:28px">switchboard upgrade unley</div></div>',
          h='One page per service beats one "Services" page', sub='How small sites show up for more searches.', htop=720, hsize=92, stop=1050),
     dict(kind='plain', label='Before and after', h='Give each service its own page', figtop=380,
          fig='<div class="panel" style="padding:36px 40px"><div class="lbl" style="margin-bottom:16px">Before</div>' + sitemap(['Home', 'Services', 'Contact'], False) + '<div class="lbl" style="margin:34px 0 16px">After</div>' + sitemap(['Switchboards', 'Power points', 'Safety checks', 'Lighting'], True) + '</div>',
          do='A search for "switchboard upgrade" can now land on a page that\'s only about switchboard upgrades.', dotop=1070),
     dict(kind='plain', label='What each page needs', h='Make every service page useful', figtop=360,
          fig=checks(['The service in the page title and heading', 'Who it\'s for and the areas you cover', 'Photos of real jobs', 'Answers to the questions people ask', 'One clear way to book or call']), do='Write it for the customer first. A page that answers their questions is the page Google wants to show.', dotop=1020),
     dict(kind='plain', label='Careful', h='Don\'t copy-paste suburb pages', figtop=380,
          fig=cards([('dead', 'n', '50 near-identical suburb pages', 'Google\'s spam policies call these doorway pages'), ('hot', 'y', 'Real pages for real service areas', 'With local jobs, photos and details')]),
          do='One genuinely useful page beats ten thin ones.', dotop=960),
     dict(kind='end', h='Want more from your website?', sub='We plan site structure, write service pages and connect them to your Google Business Profile.')]
D['P17'] = ('P17: One page per service beats one Services page', '19', '', s)

# ---- P19 / No. 22: Shopify, WooCommerce or custom ----
tbl = '''<div class="panel" style="padding:24px 30px"><table class="tbl"><tr><th></th><th>Shopify</th><th>WooCommerce</th><th>Custom</th></tr>
<tr><td>Hosting</td><td>Included</td><td>You arrange it</td><td>You arrange it</td></tr>
<tr><td>Ongoing costs</td><td>Monthly plan, apps, transaction fees</td><td>Hosting, plugins, updates</td><td>Hosting and developer support</td></tr>
<tr><td>Control</td><td>Within Shopify's rules</td><td>High, on WordPress</td><td>Complete</td></tr>
<tr><td>Upkeep</td><td>Low</td><td>Medium: updates and security</td><td>Depends on the build</td></tr>
<tr><td>Best for</td><td>Most product shops</td><td>Content-heavy sites already on WordPress</td><td>Unusual pricing, logic or systems</td></tr></table></div>'''
s = [dict(kind='cover', swipe='Swipe to compare', hero='<div style="position:absolute;left:88px;right:88px;top:170px;display:grid;grid-template-columns:repeat(3,1fr);gap:18px">' + ''.join(f'<div class="card {c}" style="height:420px;display:flex;flex-direction:column;justify-content:flex-end"><div class="big2" style="font-size:40px">{t}</div><div class="lbl" style="margin-top:8px">{l}</div></div>' for c, t, l in [('', 'Shopify', 'Hosted'), ('', 'WooCommerce', 'On WordPress'), ('hot', 'Custom', 'Built for you')]) + '</div>',
          h='Shopify, WooCommerce or custom?', sub='How to choose the platform for your online shop.', htop=730, hsize=88, stop=1060),
     dict(kind='plain', label='Side by side', h='The honest comparison', figtop=315, fig=tbl.replace('class="tbl"','class="tbl" style="font-size:26px"')),
     dict(kind='plain', label='Choose', h='A simple way to decide', figtop=380,
          fig=cards([('hot', 'y', 'Shopify', 'You sell products and want the least upkeep'), ('', 'y', 'WooCommerce', 'You\'re on WordPress and content matters as much as products'), ('', 'y', 'Custom', 'Your pricing, ordering or systems don\'t fit a template')]), dotop=1100),
     dict(kind='plain', label='Whatever you choose', h='Every Australian shop needs these', figtop=360,
          fig=checks(['Prices shown as the total, including GST', 'Clear shipping costs and times', 'A returns and refunds page', 'Fast pages on a phone', 'Payments and stock you can trust']), do='Plan these before the design. They\'re what customers check before they pay.', dotop=1020),
     dict(kind='end', h='Building an online shop?', sub='We build on Shopify, WooCommerce or custom code, and tell you honestly which fits.')]
D['P19'] = ('P19: Shopify, WooCommerce or custom?', '22', '', s)

# ---- P21 / No. 24: 4 numbers before raising ad budget ----
nums = [("Cost per enquiry", "Ad spend", "÷", "Enquiries", "What each lead really costs you"),
        ("Enquiry to job", "Jobs won", "÷", "Enquiries", "How many leads turn into paid work"),
        ("Page conversion", "Enquiries", "÷", "Page visits", "Whether the landing page does its job"),
        ("Frequency", "Times shown", "÷", "People reached", "Whether the same people see it too often")]
s = [dict(kind='cover', swipe='Swipe for the four', hero='<div class="funnel" style="position:absolute;left:88px;right:88px;top:150px">' + ''.join(f'<div class="{"on" if i == 3 else ""}" style="width:{100 - i*15}%">{t}</div>' for i, t in enumerate(['People who see the ad', 'Clicks', 'Enquiries', 'Paid jobs'])) + '</div>',
          h='Before you raise your ad budget, check these 4 numbers', sub='More money makes a working ad better and a broken one worse.', htop=640, hsize=88, stop=1010)]
for i, (t, a, op, b, l) in enumerate(nums):
    s.append(dict(kind='step', k=i, tot=4, label=f'Number {i+1} of 4', h=t, figtop=360,
                  fig=f'<div class="formula"><span>{a}</span><span class="op">{op}</span><span>{b}</span></div><div class="mid" style="margin-top:34px;text-align:center">{l}</div>',
                  do='<b>If it\'s off:</b> ' + ["check the targeting and the ad before spending more.", "the problem may be the follow-up, the quote or the price, not the ads.", "fix the page first: match the ad, make the next step obvious, load fast.", "refresh the creative before people start ignoring it."][i], dotop=1000))
s.append(dict(kind='end', h='Want a second opinion?', sub='We look at the numbers with you and tell you what we\'d change before you spend more.'))
D['P21'] = ('P21: Before you raise your ad budget, check 4 numbers', '24', '', s)

# ---- P24 / No. 28: how we work ----
steps = [("Research", "We learn your business", ["Your customers and how they find you", "Your competitors and what they offer", "Where enquiries slip through today"]),
         ("Plan", "We agree what to build", ["A written plan with scope and dates", "The package that fits: Pro, Business or Enterprise", "What we'll measure"]),
         ("Build", "We make it", ["Websites, shops, apps and custom tools", "Brand, ads and AI-made creative", "AI agents and automation"]),
         ("Run", "We keep it working", ["Ads managed and tested", "Agents and automations checked", "Regular reports on what it's doing"])]
def s4(on):
    return '<div class="steps4" style="height:230px">' + ''.join(f'<div class="{"on" if i == on else ""}" style="height:{130 + i*30}px"><span>0{i+1}</span>{st[0]}</div>' for i, st in enumerate(steps)) + '</div>'
s = [dict(kind='cover', swipe='Swipe through the four steps', hero=f'<div style="position:absolute;left:88px;right:88px;top:330px">{s4(-1)}</div>', h='How we work: research, plan, build, run', sub='One team from the first call to the results.', htop=700, stop=1010)]
for i, (t, sub, items) in enumerate(steps):
    s.append(dict(kind='step', k=i, tot=4, label=f'Step {i+1} of 4', h=f'{t}: {sub.lower()}', figtop=360,
                  fig=s4(i) + '<div style="height:30px"></div>' + checks(items)))
s.append(dict(kind='end', h='One team, one plan.', sub='Websites, ads, brand, AI agents and custom systems, built and run together.'))
D['P24'] = ('P24: How we work: research, plan, build, run', '28', '', s)

if __name__ == '__main__':
    here = os.path.dirname(os.path.abspath(__file__))
    for pid, (title, ser, css, slides) in D.items():
        open(os.path.join(here, f'b2-{pid.lower()}.html'), 'w').write(deck(title, ser, css, slides))
        print(pid, len(slides))
