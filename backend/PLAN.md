# Neboolyte backend and admin panel: plan (draft for Arfan's yes)

Status: **Phase 1 built and live at https://neboolyte.com/admin/ (21 Dec 2026).** It lives at /admin on the main domain (no subdomain could be made through the API, and SSH is off); the code is in `site/public/admin/` and ships with every site deploy. Database `u627192617_nbadmin`; secrets in `domains/neboolyte.com/neboolyte-db.php` (outside public_html, not in git); nightly cron 20:30 UTC (7 am Adelaide) runs `admin/lib/cron/nightly.php`. Written 21 Dec 2026. The research sources are in the companion report (see the end).

## What it is for

The public site (neboolyte.com) stays a fast static site. The backend sits behind it and does five jobs:

1. **Keep every enquiry.** Book-a-call and quote forms, saved in a database, never lost.
2. **Work the enquiries.** An inbox with stages (New → Contacted → Call booked → Quote sent → Won / Lost), notes, follow-up dates and who owns each one.
3. **Learn from the AI advisor.** Read past chats (only where the visitor was told), see common questions, and spot hot leads.
4. **Show the numbers.** Enquiries this week, by source and page, by package, the win rate, and chats that led to an enquiry.
5. **Stay safe and legal.** Strong login, an audit log, backups, data retention, and requests under the Australian Privacy Act.

## Where it runs (Hostinger Premium, already paid for)

| Part | Where | Why |
|---|---|---|
| Public site | `neboolyte.com` (static, as now) | Fast; nothing to hack on the pages themselves |
| Public endpoints | `neboolyte.com/api/lead.php`, `chat.php` (as now) | They also write to the database |
| **Admin panel** | **`admin.neboolyte.com`**, its own folder | Each site deploy replaces `public_html`, so the admin must live outside it. Its own subdomain also keeps its login cookie apart from the public site. |
| Database | MySQL on the same account | Included in the plan |
| Secrets | `domains/neboolyte.com/neboolyte-config.php` (outside web roots) | Never in git, never in the browser |
| Scheduled jobs | hPanel cron | Daily backup, retention clean-up, follow-up reminders |

**Language: PHP 8 + MySQL** (plan limits: 10 databases at 3 GB each, 40 PHP workers, a 360 s script limit; cron every 10–15 minutes), with no framework bloat: small, audited building blocks only. It runs natively on the plan, has no build step and no long-running process to babysit, and matches the endpoints already live. (Hostinger now allows Node.js on this plan too, but each app uses up one of the plan's 3 website slots, has a 120 s request limit, and no background workers. PHP is simpler and safer here.)

## Security design (the "highly secure" part)

- **Standard:** OWASP ASVS 5.0, Level 2 (the right level for an admin panel that holds personal data).
- **Login:** email + password (15+ characters recommended, common passwords refused, no "admin" account), plus a **mandatory two-step code** (authenticator app) and single-use recovery codes. Passkeys come in Phase 2. Passwords are hashed with **Argon2id** (19 MiB, 2 passes), or bcrypt cost 12 if the server's PHP lacks Argon2id. Failures get one generic error and a growing delay per IP and per account, and every one is logged.
- **Sessions:** `__Host-` cookie, `Secure`, `HttpOnly`, `SameSite=Strict`, a 128-bit random ID renewed at login, **20-minute idle and 8-hour maximum**, all enforced on the server. Logout really ends the session. Changing a password or email asks for the code again.
- **Every form in the admin is CSRF-protected** (a token plus a `Sec-Fetch-Site` check). All database access uses prepared statements, and all output is escaped.
- **Strict security headers:** a tight CSP, no framing, HSTS, `noindex`. The admin is invisible to search engines.
- **Roles:** Owner (everything), Staff (enquiries and chats), Viewer (read only). The Owner alone manages users and exports.
- **Audit log** of every login, view of personal data, change, export and deletion. It is append-only.
- **Backups:** a nightly database dump outside the web root, with 14 days kept.
- **Privacy (Australian Privacy Act):** Neboolyte may fall under the small-business exemption (turnover of A$3m or less), but we follow the APPs anyway, because clients expect it. That means:
  - APP 11: secure the data, then delete it when it is no longer needed.
  - APP 12: answer access requests within 30 days.
  - A breach-response checklist: assess a suspected breach within 30 days.
  - The privacy page names the AI advisor and says chat text is processed by Anthropic in the US (APP 8, cross-border).
- **Least data:** chats are stored only with a visible notice in the chat. Retention defaults are 24 months for enquiries and 12 months for chats, then automatic deletion. A one-click export or delete of a person's data answers privacy requests.
- **Public endpoints:** keep the same-site check, honeypot and rate limits already live, add a server-side size and type check on every field, and log abuse.
- **Optional extra:** restrict the admin to your own IP or country, and alert by email on new-device logins.

## Phase 1 (build first)

1. Database and migrations; the public endpoints write to it (the file backup stays as a safety net).
2. Admin login with two-step codes; user management (Owner only).
3. **Dashboard:** this week vs last week, a pipeline count by stage, a source/page breakdown, and the latest 10 enquiries.
4. **Enquiry inbox:** a filterable list, a detail view, stages, notes, owner, follow-up date, CSV export.
5. **Chat review:** transcripts, any linked enquiry, and top questions.
6. **Settings:** where notifications go and retention periods. The SMTP password stays in the config file, not the database.
7. Audit log viewer, nightly backups, retention cron.

## Phase 2 (after Phase 1 is in use)

- Quote builder: turn a quote enquiry into a priced proposal PDF and track opened, accepted or declined.
- Client records: active clients, their package and their monthly report links.
- Editing site content (blog posts, package wording) from the admin, published through the existing GitHub build.
- A daily email digest, plus WhatsApp or Slack alerts for hot leads.
- A client portal (clients log in to see their own reports).

## Look and layout (from the design research, 21 Dec 2026)

- **Frame:** a left sidebar (232 px, collapses to an icon rail), the content on the right, and a ⌘K command palette to jump to any enquiry or screen. A `?` key shows all keyboard shortcuts.
- **Dashboard (one screen, 6–8 numbers):**
  - four KPI cards: new enquiries, first-reply time, enquiry-to-won %, open pipeline value. Each shows its change against the previous period and a small trend line.
  - a stage funnel next to a "Needs reply" list.
  - weekly trend and enquiry source as sorted bars, with no pie charts.
- **Inbox:** three panes (filters | list | enquiry). Each enquiry shows a timeline and a side panel with contact, stage, owner and source. A sticky bar holds Call, WhatsApp, Email, Stage and Note.
- **Pipeline:** a board (one column per stage, days-in-stage turns amber when it goes stale), with a toggle to a table for bulk edits and export.
- **Phone:** bottom tabs (Inbox, Pipeline, Chats, More), one-tap Call and WhatsApp, and stage changes from a bottom sheet.
- **Brand rules for the dark interface:**
  - Base #0A0F16, cards #0D1330, thin borders.
  - Lemon is used only for "act now": the focus ring, the new-enquiry dot and the one main button on a screen.
  - **Brand indigo #4650F5 is too dark for small text on these backgrounds** (3.4:1; it needs 4.5:1). It stays for buttons and selections, and a lighter #7C84FF is used for indigo text and links.
  - Status colours always come with a label, never colour alone.
  - Tall display type only for titles and big numbers; Inter for everything else.
- **Screens:** Login with 2FA, Dashboard, Inbox, Enquiry detail, Pipeline, Chats, Settings, Users, Audit log.

Full design report with sources: `side-session-notes/.../admin-design-research.md`.

## Decisions needed from Arfan

1. **OK to use `admin.neboolyte.com`** for the admin (a DNS record in hPanel, which I can set up)?
2. **Who logs in?** Just you, or staff too (names and roles)?
3. **Store AI-advisor chats?** Yes (with a notice in the chat) or no.
4. **SMTP:** add the hello@neboolyte.com mailbox password to the config file yourself, so emails stop landing in Spam.

Research reports (with sources): `admin-research.md` (features, security, privacy, hosting) and `admin-design-research.md` (look and layout), in [backend/research/](research/). Both are merged into this plan.

**Email note:** PHP `mail()` without a mailbox is capped at 100 a day and lands in Spam, so all admin and enquiry email goes through SMTP from hello@neboolyte.com once the password is in the config file.
