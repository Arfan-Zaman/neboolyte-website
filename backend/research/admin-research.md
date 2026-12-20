# Neboolyte admin panel and backend: research report (21 Dec 2026)

Scope: web research only. Vendor pages are marketing claims unless they are help docs. Items marked **[unverified]** could not be confirmed from a primary source in this pass.

## 1. What small-agency back offices include

| Feature group | Standard (most tools have it) | Nice-to-have | Sources |
|---|---|---|---|
| Lead / enquiry inbox | Every form submission lands in one list you can filter and sort, then qualify or turn into a deal. Email alert per form, CSV export | Auto-routing by source or value | [Pipedrive Leads](https://www.pipedrive.com/en/products/sales/leads), [Pipedrive routing](https://www.pipedrive.com/en/products/sales/lead-routing-software), [Webflow form submissions](https://help.webflow.com/hc/en-us/articles/33961344521235-Form-submissions) |
| Pipeline stages | Custom stages, drag-and-drop kanban, won/lost, overdue flags | "Rotting" deals with no recent activity, stage-based automations | [Pipedrive pipeline view](https://support.pipedrive.com/en/article/pipeline-view), [Pipedrive pipeline mgmt](https://www.pipedrive.com/en/features/pipeline-management), [HubSpot pipeline](https://www.hubspot.com/products/crm/pipeline-management) |
| Quote / proposal tracking | Proposal with scope and price; status (sent, accepted); accept leads to contract or invoice | Client e-signature, auto-invoice on accept, follow-up after 7 days with no reply | [SuiteDash proposals](https://suitedash.com/proposal-estimate-software/), [Moxie pipeline](https://www.withmoxie.com/product-pages/sales-pipeline), [Copilot contracts](https://www.copilot.com/features/contracts-app) |
| Client records | Contact/company record with linked enquiries, notes, files, timeline | Client portal (magic-link login, pay invoices, sign contracts) | [HubSpot CRM](https://www.hubspot.com/products/crm), [SuiteDash portal](https://suitedash.com/features/client-portal-software/), [Moxie product](https://www.withmoxie.com/product) |
| Chat transcript review | Bot and human chats in one inbox; assign, tag, internal notes, search by tag/date; bot handover goes to "Unassigned" | Bot-resolution-rate report, AI summary of escalated chats | [Intercom Inbox](https://www.intercom.com/help/en/articles/6258745-the-inbox-explained), [Intercom assignment](https://www.intercom.com/help/en/articles/6561699-assign-conversations-to-teammates-and-teams), [Tidio Lyro](https://help.tidio.com/hc/en-us/articles/9003475527196-Lyro-the-conversational-AI-agent), [Tidio analytics](https://help.tidio.com/hc/en-us/articles/5445427745052-The-Analytics-section), [Crisp Inbox](https://help.crisp.chat/en/category/inbox-15ctwet/) |
| Content editing (blog, packages) | **[unverified]** as a CRM feature. Webflow/Framer do it through a CMS, not a CRM. For a static Astro site, the usual way is edit, then rebuild and redeploy | Draft/preview, scheduled publish | No primary source checked |
| Analytics KPIs | Enquiries by source, pipeline value, won/lost, response time | Goal widgets, KPI alerts, anomaly detection | [AgencyAnalytics dashboards](https://agencyanalytics.com/features/custom-marketing-dashboards), [HubSpot CRM](https://www.hubspot.com/products/crm) |
| Notifications | Email per new submission; @mentions in notes | In-app inbox for KPI alerts, mobile app | [Webflow forms](https://help.webflow.com/hc/en-us/articles/33961344521235-Form-submissions), [Intercom Inbox](https://www.intercom.com/help/en/articles/6258745-the-inbox-explained), [AgencyAnalytics](https://agencyanalytics.com/features/custom-marketing-dashboards) |
| Team users / roles | Admin vs user; permission sets; export rights set per role | Custom visibility groups (higher tiers) | [Pipedrive permissions](https://www.pipedrive.com/en/features/permissions-visibility), [Zoho profile permissions](https://help.zoho.com/portal/en/kb/crm/security-control/profile-management/articles/manage-profile-permissions) |
| Audit log | Log of security-related changes and logins/devices (Pipedrive keeps 2 months; Zoho keeps 3 years, exportable to CSV) | Security self-assessment | [Pipedrive security](https://support.pipedrive.com/en/article/security-features-in-pipedrive), [Zoho audit log](https://help.zoho.com/portal/en/kb/crm/security-control/audit-log/articles/monitor-audit-log), [Zoho audit FAQ](https://help.zoho.com/portal/en/kb/crm/faqs/audit-log/articles/audit-logs-3-2-2023) |
| Exports | CSV export of submissions and contacts | API export, scheduled export | [Webflow](https://help.webflow.com/hc/en-us/articles/33961344521235-Form-submissions), [Crisp contact export](https://help.crisp.chat/en/article/how-to-export-contact-profiles-g1h8jm/) (chat history is not in the CSV) |
| Privacy requests | Permanent delete of one person (cannot be restored, purge takes up to 30 days); privacy request page; proof of deletion | Auto-delete inactive contacts (retention policy) | [HubSpot permanent delete](https://knowledge.hubspot.com/privacy-and-consent/how-do-i-perform-a-gdpr-delete-in-hubspot), [HubSpot privacy requests](https://knowledge.hubspot.com/privacy-and-consent/manage-data-privacy-requests), [HubSpot retention](https://knowledge.hubspot.com/privacy-and-consent/manage-data-retention-policy-settings) |

## 2. Security requirements (OWASP)

ASVS 5.0.0 is the current stable version, published 30 May 2025 ([asvs.owasp.org](https://asvs.owasp.org/)). An admin panel that holds client personal data should aim for **Level 2**.

**Authentication** ([ASVS 5.0 V6](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x15-V6-Authentication.md), [Authentication CS](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html))
- Passwords at least 8 characters, 15 "strongly recommended" (6.2.1). Allow at least 64 characters. Check new passwords against at least the top 3,000 common passwords (6.2.4). Changing a password needs the current one (6.2.3).
- No default "admin" account (6.3.2). MFA required from Level 2 (6.3.3).
- Write down how rate limiting stops brute force without letting attackers lock real users out (6.1.1). The cheat sheet's lockout options: a threshold, an observation window, a lockout time, or an exponential delay. It gives no single number.
- Use one generic error message: "Invalid user ID or password". Log and review every failure and lockout.
- TOTP codes and recovery codes work only once. Generate them with a CSPRNG. Hash recovery codes (6.5.1 to 6.5.3).

**MFA** ([MFA CS](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html)): passkeys (WebAuthn/FIDO2) are preferred because they resist phishing. Require user verification and check the UV flag on the server. TOTP is acceptable. SMS is the weakest option.

**Password storage** ([Password Storage CS](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html))
- Argon2id minimums. Each row gives equal protection:

  | Memory (m) | Passes (t) | Lanes (p) |
  |---|---|---|
  | 47104 KiB (46 MiB) | 1 | 1 |
  | 19456 KiB (19 MiB) | 2 | 1 |
  | 12288 KiB | 3 | 1 |
  | 9216 KiB | 4 | 1 |
  | 7168 KiB | 5 | 1 |

- Fallbacks: scrypt N=2^17, r=8, p=1. bcrypt cost 10 or more, with a 72-byte input cap. PBKDF2-HMAC-SHA256 with at least 600,000 iterations. A pepper adds optional defence in depth.
- PHP has `password_hash(..., PASSWORD_ARGON2ID)` only if PHP was built with Argon2. **[unverified on Hostinger]**: run `password_algos()` on the server to check. If it is missing, use bcrypt cost 12 or more.

**Sessions** ([Session CS](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html), [ASVS 5.0 V7](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x16-V7-Session-Management.md))
- Cookie: `Set-Cookie: __Host-SessionID=…; Secure; HttpOnly; SameSite=Strict; Path=/`, with no Domain attribute.
- Tokens need at least 128 bits from a CSPRNG (ASVS 7.2.3). Issue a new token at every login and re-authentication (7.2.4).
- Logout and expiry must kill the session on the server (7.4.1). Disabling a user ends all their sessions (7.4.2).
- Timeouts are enforced on the server and documented (7.1.1, 7.3.1, 7.3.2). OWASP's examples: 2 to 5 min idle for high-value apps, 15 to 30 min for low-risk ones, 4 to 8 h absolute. NIST AAL2 upper bounds: 1 h idle, 24 h absolute.
- Ask for the password or MFA again before changing a password or email, and after login from a new device.

**CSRF** ([CSRF CS](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)): use a synchronizer token in a hidden field or custom header, never in the URL or logs. Add a `Sec-Fetch-Site` (Fetch Metadata) check. SameSite cookies are a backup, not the main defence.

**Headers** ([HTTP Headers CS](https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html)): `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`. Only add `preload` once you are sure. Also a CSP with `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` and `Referrer-Policy`.

**Logging** ([Logging CS](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)): always log login successes and failures and access-control failures. Never log passwords, session IDs (hash them if you need to track sessions), access tokens, connection strings or sensitive personal data.

## 3. Australian Privacy Act / APPs

- **Coverage:** businesses with annual turnover of A$3m or less are generally exempt, with exceptions such as health providers and businesses that trade in personal information. A business can opt in under s 6EA ([OAIC small business](https://www.oaic.gov.au/privacy/privacy-guidance-for-organisations-and-government-agencies/organisations/small-business), [opting in](https://www.oaic.gov.au/privacy/privacy-guidance-for-organisations-and-government-agencies/organisations/opting-in-to-the-privacy-act)). Neboolyte may be exempt, but its clients may not be. Following the APPs anyway is a selling point.
- **Security and retention (APP 11):** take reasonable technical and organisational steps to protect data. When it is no longer needed, destroy or de-identify it (APP 11.2). OAIC's minimum for data held "beyond use" includes access controls with logs and audit trails ([APP 11 guidelines](https://www.oaic.gov.au/privacy/australian-privacy-principles/australian-privacy-principles-guidelines/chapter-11-app-11-security-of-personal-information)). **So the system needs a retention rule plus a cron purge.**
- **Access requests (APP 12):** an organisation must respond within a "reasonable period", which OAIC says should generally not exceed 30 days. Requests are free; any charge for giving access must not be excessive. Confirm the requester's identity ([OAIC access](https://www.oaic.gov.au/privacy/your-privacy-rights/your-personal-information/access-your-personal-information), [APP 12 guidelines](https://www.oaic.gov.au/privacy/australian-privacy-principles/australian-privacy-principles-guidelines/chapter-12-app-12-access-to-personal-information)).
- **Data breaches (NDB scheme):** assess a suspected breach within 30 days. If it is likely to cause serious harm, notify the OAIC and affected people as soon as practicable ([Part 4 NDB](https://www.oaic.gov.au/privacy/notifiable-data-breaches/preventing-preparing-for-and-responding-to-data-breaches/data-breach-preparation-and-response/part-4-notifiable-data-breach-ndb-scheme), [quick guide](https://www.oaic.gov.au/privacy/notifiable-data-breaches/quick-reference-guide-for-responding-to-data-breaches)).
- **AI chatbot:** privacy duties cover what visitors type into an AI system and personal information in what it returns. The bot should be clearly labelled as AI, and the privacy notice should say AI is used ([OAIC AI products guidance](https://www.oaic.gov.au/privacy/privacy-guidance-for-organisations-and-government-agencies/guidance-on-privacy-and-the-use-of-commercially-available-ai-products)).
- **Automated decisions (APP 1.7 to 1.9, in force 10 Dec 2026):** this applies only if software makes or informs decisions that significantly affect people. A lead-scoring bot probably does not. Check against the [ADM fact sheet](https://www.oaic.gov.au/__data/assets/pdf_file/0021/269013/APP-1.7-1.9-Transparency-Obligation-Fact-Sheet.PDF).
- **Sending data overseas:** chat text goes to the Claude API in the US, which engages APP 8 (cross-border disclosure) ([OAIC Read the APPs](https://www.oaic.gov.au/privacy/australian-privacy-principles/read-the-australian-privacy-principles)). **[unverified detail]**: the APP 8 guideline chapter was not fetched.

## 4. Hostinger shared hosting

Source: [plan limits](https://www.hostinger.com/support/6976044-parameters-and-limits-of-hosting-plans-in-hostinger/). The page was updated in Dec 2026, and the plan is now called "Web Premium". Figures for Web Premium:

| Limit | Web Premium |
|---|---|
| Websites | 3 |
| CPU / RAM | 1 core / 2 GB |
| Inodes | 400,000 |
| Databases | 10, at 3 GB each |
| MySQL connections per user | 50 |
| MySQL max query time | 60 s |
| PHP workers | 40 |
| PHP max execution time | 360 s |
| PHP memory | 1,536 MB |

- **Node.js:** Hostinger's support doc now lists Node.js apps on all web plans, Web Premium included. Each app counts toward the website limit ([Node deploy](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/)). Requests are cut off at 120 s. Inbound WebSockets and always-running background workers are not supported ([Node limits](https://www.hostinger.com/support/hostinger-node-js-limits-for-web-and-cloud-plans/)). This newer doc conflicts with older Hostinger tutorials that said Node.js was Business-plan only. Check what your own hPanel shows. **PHP + MySQL is still the safer fit.**
- **Cron:** set up under hPanel > Advanced > Cron Jobs. It accepts an every-minute schedule, but Hostinger suggests running jobs no more than every 10 to 15 minutes ([Cron docs](https://docs.hostinger.com/websites/cron-jobs), [cron count](https://www.hostinger.com/support/1583765-how-many-cron-jobs-can-you-set-up-in-hostinger/)).
- **Email:** PHP `mail()` without a mailbox is capped at 10 emails a minute and 100 a day. Send through authenticated SMTP (PHPMailer) from a Hostinger mailbox instead ([PHP mail limits](https://www.hostinger.com/support/11393648-php-mail-limitation-explained-how-to-improve-email-delivery-with-smtp/)). Mailbox limits are 1,000 to 3,000 a day depending on the email tier ([Mail limits](https://www.hostinger.com/support/4625828-parameters-and-limits-of-hostinger-email/)).
- **Secrets:** keep them in a PHP config file outside `public_html` (this matches the current setup).

## Recommended Phase 1 (must-have)

1. **Login:** one owner account with no default "admin" username. Argon2id at m=19456, t=2, p=1 (bcrypt cost 12 if Argon2 is missing). Required TOTP plus one-time recovery codes. Generic error messages. Per-IP and per-account throttling with exponential delay.
2. **Sessions:** `__Host-` cookie with Secure, HttpOnly and SameSite=Strict. New ID at login. 15 to 30 min idle and 8 h absolute timeout, enforced on the server. Server-side logout.
3. **CSRF** tokens plus a Sec-Fetch-Site check on every admin POST. Security headers on `/admin`, and `noindex`.
4. **Enquiry inbox** (moves from JSON lines to MySQL with prepared statements): one list for bookings, quotes and chats, with filters, status stages (New, Contacted, Proposal sent, Won, Lost), notes and CSV export.
5. **Chat transcript viewer**, linked to the matching enquiry.
6. **Email alerts** sent by SMTP.
7. **Audit log:** logins, failures, exports, deletes, settings changes. It can only be added to, never edited, and holds no secrets.
8. **Privacy tools:** find everything about one person, export it, delete it (with a logged record of the deletion). A retention cron purges old enquiries and chats after an agreed period (for example 24 months; the period is Neboolyte's choice, not set by law).
9. **Simple KPI page:** enquiries by source and week, conversion by stage.
10. **Breach-response checklist** written down, following OAIC's 30-day assessment window.

## Phase 2 (later)

Passkeys (WebAuthn); more team users with roles; proposal builder with accept and e-sign; client records and a portal; blog and package editing through the admin (writes content, then triggers a rebuild); KPI alerts; read-only weekly email digest; nightly encrypted database backup to off-site storage; a move to a Hostinger Cloud plan or a VPS if Node.js or WebSockets are needed.
