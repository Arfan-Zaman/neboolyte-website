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

Before the site goes live on the real domain:

1. **Set the site URL.** Add `site: "https://<the-real-domain>"` to `astro.config.mjs` so canonical links are correct.
2. **Remove the design lab.** `src/pages/lab/` holds design option pages used during the design process. Delete the folder (and `src/styles/lab.css`) so they are not published.
3. **Connect the booking form** (below). Until then the form shows "preview build · nothing was sent".
4. **Unused fonts.** `package.json` lists many `@fontsource` packages from font trials. Only Sora, Inter and Geist Mono are used (see `src/styles/global.css`); the rest can be uninstalled.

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
