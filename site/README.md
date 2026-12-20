# Neboolyte website

Static marketing site for Neboolyte, built with [Astro](https://astro.build). No server, no database: `npm run build` produces plain files in `dist/` that any static host can serve.

Live preview of the current build (read-only snapshot): https://arfan-zaman.github.io/neboolyte-preview/

## Run it locally

Needs Node 22.23 or newer (tested on Node 24).

```bash
cd site
npm install
npm run dev        # http://localhost:4321
```

`npm run build` writes the finished site to `site/dist/`. `npm run preview` serves that build locally.

## Deploy

Any static host works. Settings for the common ones:

| Setting | Value |
|---|---|
| Root / base directory | `site` |
| Build command | `npm run build` |
| Output / publish directory | `dist` (inside `site`) |
| Node version | 22 or newer |

Netlify, Vercel and Cloudflare Pages all detect Astro automatically once the root directory is set to `site`.

### Hostinger (the live host)

`.github/workflows/deploy-hostinger.yml` builds the site and uploads `site/dist/` over FTP on every push to `main` that touches `site/`. It can also be run by hand from the repo's Actions tab. Until the FTP secrets exist it only builds and uploads nothing.

In GitHub, Settings > Secrets and variables > Actions:

| Kind | Name | Value |
|---|---|---|
| Secret | `FTP_SERVER` | FTP host from Hostinger hPanel > Files > FTP Accounts |
| Secret | `FTP_USERNAME` | FTP username from the same page |
| Secret | `FTP_PASSWORD` | FTP password |
| Secret | `PUBLIC_BOOKING_KEY` | Web3Forms access key (turns the booking form on) |
| Variable | `SITE_URL` | Only to override the live address (`https://neboolyte.com`, set in `astro.config.mjs`) |
| Variable | `FTP_DIR` | Folder to upload into, e.g. `public_html/`. Leave unset if the FTP account already opens in `public_html` |
| Variable | `PUBLIC_CONTACT_EMAIL` | A real mailbox, shown in the footer |

`public/.htaccess` is copied into the build: it forces HTTPS, removes `www.`, serves `404.html`, and sets caching. Turn on the free SSL certificate for the domain in hPanel first, or the HTTPS redirect will fail.

Manual alternative: run `npm run build`, zip the contents of `dist/` (including the hidden `.htaccess`), upload to `public_html` with hPanel's File Manager and extract.

### Already handled in the build

- **Design lab.** `src/pages/lab/` works in `npm run dev` but is removed from every build (see `astro.config.mjs`).
- **Site URL.** `https://neboolyte.com` (in `astro.config.mjs`). Every page gets a canonical link and `og:url`; `sitemap-index.xml` and `robots.txt` are built for Google.

### Still to do

- **Connect the booking form** (below). Until then the form shows "preview build · nothing was sent".
- **Unused fonts.** `package.json` lists many `@fontsource` packages from font trials. Only Sora, Inter and Geist Mono are used (see `src/styles/global.css`); the rest can be uninstalled.

## Booking form

The form on `/book` posts JSON to an endpoint set by environment variables. Copy `.env.example` to `.env` locally, or set the same variables in the host's dashboard:

| Variable | What it is |
|---|---|
| `PUBLIC_BOOKING_ENDPOINT` | Form service URL, e.g. `https://api.web3forms.com/submit` |
| `PUBLIC_BOOKING_KEY` | The access key the form service issues |
| `PUBLIC_CONTACT_EMAIL` | A real mailbox; shown in the footer and used as the fallback if sending fails |

Leave them empty and the form runs in preview mode, sending nothing. The page has a hidden honeypot field (`website`) against bots. Never commit a real `.env`.

## Where things live

| Path | What it is |
|---|---|
| `src/pages/` | One file per page. `services/[slug].astro` builds all eight service pages |
| `src/data/` | All copy and prices: `services.ts`, `service-details.ts`, `packages.ts`, `goals.ts`, `contact.ts` |
| `src/components/` | Header (with the Products menu), Footer, Closer, demos |
| `src/layouts/Base.astro` | Page shell, reveal-on-scroll, header progress line |
| `src/styles/global.css` | Design tokens (colours, fonts), frosted-glass panels, buttons, shared blocks |
| `src/motion/mark3d.ts` | The 3D chrome logo on the home page (three.js) |
| `src/motion/objects3d.ts` | The eight 3D service objects (three.js) |
| `src/motion/fx.ts` | Black cursor with lemon electric arcs, electrified button edges |
| `public/` | Images, films and logos served as-is |
| `scripts/preview-rebase.py` | Only for the GitHub Pages preview (sub-folder paths); not needed for a normal deploy |

Prices marked `draft: true` in `src/data/packages.ts` show a "draft" tag on the site. Privacy and Terms are drafts that have not been reviewed by a lawyer.

## Design rules

Colours: blue-black ground `#0A0F16`, chrome greys, one accent neon lemon `#DFFF3C`. Fonts: Sora (headings), Inter (text), Geist Mono (labels). Panels are frosted glass with a 20 px radius. Motion respects `prefers-reduced-motion` and the footer's "Reduce motion" switch. The Yesko page keeps Yesko's own colours (`#CCFF00` with pink `#FF2E93`).

## AI advisor, WhatsApp and blog (added 20 Dec 2026)

**AI advisor (chat bubble).** The browser talks to `public/api/chat.php`, which calls the Claude API. The key never reaches the browser.
1. On Hostinger, create `neboolyte-config.php` one level ABOVE `public_html` (so it can never be downloaded):
   `<?php return ['anthropic_key' => 'PASTE-KEY-HERE', 'model' => 'claude-opus-5-5'];`
   Arfan creates this file himself in hPanel File Manager. Never commit a key or paste one into chat.
2. Set `PUBLIC_CHAT_ENDPOINT=/api/chat.php` in `site/.env` (and as a GitHub Actions variable) and rebuild. Empty = no chat bubble.
3. The advisor's facts come from `dist/api/knowledge.txt`, built from `src/data/offer.ts` and `offer-details.ts`. Change the data, rebuild, and the advisor knows.
4. Limits live at the top of `chat.php`: 20 messages per visitor per 10 minutes, 1,500 a day for the whole site, 1,200 characters a message. `model` in the config file can be changed to a cheaper one (for example `claude-haiku-5-5`).
`chat.php` has not been run on a PHP server yet: test it on Hostinger before announcing it.

**WhatsApp button.** Set `PUBLIC_WHATSAPP` to the number in international format, digits only. Empty = no button.

**Blog.** Posts are made from `content/articles/*.md` by `python3 tools/build-blog.py` (run from the repo root; needs `cwebp`). A post dated in the future stays hidden until the site is rebuilt on or after that date.

**Security headers.** `public/.htaccess` sets the Content-Security-Policy and friends. Test them locally with `python3 tools/serve-dist-with-headers.py` after `npm run build` (http://localhost:4399) and watch the browser console for blocked files. If a new outside service is added (fonts, analytics, a form host), it must be added to the policy.
