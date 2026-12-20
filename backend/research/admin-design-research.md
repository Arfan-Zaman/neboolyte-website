# Neboolyte admin panel (admin.neboolyte.com): look, feel and layout research

Researched 21 Dec 2026. Each claim has a source. Items marked **[unverified]** come from general product knowledge and were not checked against a page this session.

## 1. Layout patterns that work

**Navigation: left sidebar, not top bar.** Linear's 2024 redesign aimed to cut visual noise, sharpen navigation and keep a clear hierarchy. It kept a slim left sidebar with the content on the right ([Linear, "How we redesigned the Linear UI (part II)"](https://linear.app/now/how-we-redesigned-the-linear-ui)). Apple's split-view guidance backs a persistent sidebar for apps with a hierarchy, with the selection clearly highlighted and panes that can hide or resize ([Apple HIG, Split views](https://developer.apple.com/design/human-interface-guidelines/split-views)). For Neboolyte, roughly 6–8 destinations fit a 232 px sidebar that collapses to a 64 px icon rail. Stripe, Vercel, Attio and Shopify admin all use a left sidebar too **[unverified: observed product pattern]**.

**Command palette (⌘K).** Superhuman's guidance:
- open it with one shortcut that works everywhere;
- put every command in it, in one central place;
- make the search forgiving of typos and synonyms;
- rank commands by what is on screen;
- show each command's own shortcut next to it, so people learn the shortcuts.

([Superhuman, "How to build a remarkable command palette"](https://blog.superhuman.com/how-to-build-a-remarkable-command-palette/)). For Neboolyte the palette should cover jump to an enquiry by name, phone or email, change stage, assign, call back, and go to any screen.

**List/detail split view for the enquiry inbox.** Apple HIG recommends split views for browsing a list and acting on the selected item, with the selection clearly highlighted ([Apple HIG, Split views](https://developer.apple.com/design/human-interface-guidelines/split-views)). Intercom's inbox and Linear's inbox both use a three-pane layout: folders, then the list, then the conversation with a details rail **[unverified: Intercom's help article URL returned 404 this session]**.

**Kanban and a table for the pipeline, on the same data.** Pipedrive's core view is a board: stages are columns, deals are cards, and you drag a deal through the stages until it is won or lost, so the board shows where every deal stands right now ([Pipedrive, Pipeline view](https://support.pipedrive.com/en/article/pipeline-view)). Attio offers table and kanban views of the same records, with shared filters and sorting ([Attio, Views](https://attio.com/help/reference/managing-your-data/views)). Recommendation: the board is the default for working deals day to day, a table handles bulk edits and exports, and a toggle switches between them.

**Keyboard shortcuts.** Show each one in its menu or tooltip and in the palette (Superhuman, above). Suggested set: `J/K` to move through the list, `E` to archive or mark done, `S` to change stage, `C` to call, `/` to search, `?` for the shortcut sheet. These follow the Linear and Gmail style **[unverified as an exact match to either product]**.

**Empty states.** NN/g says an empty state should do three things: say what is happening (empty, loading or filtered), teach what the area is for, and give a direct path to the main task ([NN/g, Designing Empty States in Complex Applications](https://www.nngroup.com/articles/empty-state-interface-design/)). Shopify's empty-state component is a heading, an optional graphic and subheading, and at most two actions ([Shopify, Empty state](https://shopify.dev/docs/api/app-home/latest/web-components/feedback-and-status-indicators/empty-state)).

**Density.** Material Design: use high density for large information displays such as tables and lists, keep focused tasks such as dialogs and menus at lower density, and apply density consistently across components ([Material, Applying density](https://m2.material.io/design/layout/applying-density.html)). Suggested sizes: 36–40 px table rows, 44 px list rows in the inbox, and a "comfortable/compact" toggle in Settings.

## 2. Dashboard design

**Principles.**
- Stephen Few defines a dashboard as one screen showing the most important information for monitoring at a glance. His listed pitfalls include going past one screen, too little context, too much detail, poor choice of display, needless variety, decoration and misused colour ([Few, "Common Pitfalls in Dashboard Design"](https://www.perceptualedge.com/articles/Whitepapers/Common_Pitfalls.pdf)).
- NN/g separates *operational* dashboards (now, act fast) from *analytical* ones (trends over time). It says to encode values with length and 2-D position, because people read those preattentively. Pie charts and other area-based charts are weaker, and colour or shape should mark categories, not quantities ([NN/g, Dashboards: Making Charts and Graphs Easier to Understand](https://www.nngroup.com/articles/dashboards-preattentive/)).
- Plausible's model shows the essentials on one page, with email summaries and traffic alerts on top ([Plausible, Simple web analytics](https://plausible.io/simple-web-analytics)).

**Recommended for a small agency's lead pipeline.** The dashboard is operational, with one analytical row underneath.

- **Row 1, four KPI cards** (Few: keep to one screen and keep it short):
  1. New enquiries (this period)
  2. Median first-response time
  3. Enquiry-to-won conversion %
  4. Open pipeline value

  Each card shows the number, the change against the previous period (for example "+12% vs last 30 days"), and a sparkline. Tremor's spark charts are built for this ([Tremor, Spark Chart](https://www.tremor.so/docs/visualizations/spark-chart)). Few counts missing comparison context as a pitfall.
- **Row 2:** a horizontal **funnel bar chart by stage** (New, Contacted, Qualified, Proposal, Won) with the drop-off % between stages, plus a **"needs action" list**: enquiries with no reply after X hours, sorted by age.
- **Row 3:** **enquiries over time** as a line or column chart by week, and **source** (Google, Meta ads, referral, direct) as a sorted horizontal bar chart. Do not use a pie chart (NN/g, above).
- **Period picker:** 7, 30 or 90 days, or a custom range, always compared with the previous period. Sticking to these presets is a recommendation, not a sourced rule.
- **About 6–8 metrics in total.** That figure is an inference from Few's one-screen rule, not a number he gives.

## 3. Dark-mode rules and accessibility

**Surfaces and elevation.**
- Material's dark theme uses dark grey rather than pure black and keeps colour accents limited. Raised surfaces are lighter than the base (raised = lighter, not shadowed). Accents are desaturated so they do not vibrate on dark backgrounds ([Material, Dark theme](https://m2.material.io/design/color/dark-theme.html)).
- Apple calls for dim backgrounds, bright foregrounds and at least 4.5:1 contrast for text ([Apple HIG, Dark Mode](https://developer.apple.com/design/human-interface-guidelines/dark-mode)).
- Vercel's Geist uses two background steps, a 3-step border scale (default, hover, active) and translucent shadows rather than opaque ones ([Vercel Geist, Colors](https://vercel.com/geist/colors)).
- Suggested Neboolyte stack: base #0A0F16, raised card #0D1330 (navy), popover/modal one step lighter again (about #141B3D, to be tuned), and 1 px borders of off-white at 8–12% opacity.

**Contrast check on the brand palette** (WCAG 2.x formula, calculated for this report):

| Foreground | on #0A0F16 | on #0D1330 | Verdict |
|---|---|---|---|
| Off-white #EEF2F6 | 17.1:1 | 16.2:1 | Body text: passes |
| Chrome #C9CFD8 | 12.3:1 | 11.6:1 | Secondary text: passes |
| Lemon #DFFF3C | 16.9:1 | 16.1:1 | Passes, but use it sparingly |
| **Indigo #4650F5** | **3.4:1** | **3.2:1** | **Fails 4.5:1 for normal text**. OK only for large text or UI parts (3:1) |
| Lighter indigo #7C84FF (proposed) | 6.0:1 | 5.7:1 | Use for links and indigo text |
| Muted grey #8A93A6 (proposed) | 6.2:1 | 5.9:1 | Captions and meta text |
| Off-white on an indigo button | 5.0:1 | – | Primary button: passes |

**Rules that follow:**
- Normal text needs 4.5:1. Controls, chart lines and state indicators need 3:1 against what sits next to them ([WCAG 2.2, 1.4.11 Non-text Contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)).
- Focus must be visible (2.4.7, AA). The stricter Focus Appearance rule, a 2 px or thicker indicator with 3:1 change of contrast, is AAA in 2.2 but is a good target to adopt ([WCAG 2.2, Focus Appearance](https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance.html)). Suggested: a 2 px lemon focus ring with a 2 px offset. Lemon on blue-black is 16.9:1.
- Pointer targets should be at least 24×24 CSS px ([WCAG 2.2, 2.5.8 Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)).
- **Use lemon for one thing only: "act now".** That means the focus ring, the unread or new-enquiry dot, and the single primary call to action on a screen. This follows Material's advice to keep accents limited. Indigo carries selection and the primary buttons.
- **Status colours** should be desaturated and always paired with an icon or text label, never colour alone (1.4.11 above; Stripe's accessible colour work aimed for colours that stay distinct and keep the same visual weight, [Stripe, Designing accessible color systems](https://stripe.com/blog/accessible-color-systems)):
  - New: lemon
  - Contacted: indigo-300
  - Qualified: cyan
  - Proposal: violet
  - Won: green
  - Lost: muted red
  - Stale: amber

**Type.** Use the condensed display face only for page titles and KPI numbers. Use Inter for the interface, with tabular numbers in tables. This is a recommendation in line with Linear's push for a calmer hierarchy (Linear, above).

## 4. Mobile: what the owner needs on a phone

- **Triage:** a single-column inbox, newest and unanswered first, each row showing name, source, age and stage chip. Swipe actions (mark contacted, archive) also need visible buttons, because swipes are hidden **[unverified: general mobile UX practice]**.
- **Call back in one tap:** `tel:` and WhatsApp buttons at the top of the enquiry, at least 44 px tall. WCAG asks for at least 24 px (2.5.8 above); 44 pt is Apple's usual guidance **[unverified this session]**.
- **Change stage** from a bottom sheet, not by dragging on a board. Phones get the pipeline as a list grouped by stage.
- **Bottom tab bar:** Inbox, Pipeline, Chats, More. The dashboard shrinks to the four KPI cards in a 2×2 grid. Apple's split views collapse into a single stack on compact widths (Apple HIG, Split views).
- Push or email alerts for new enquiries and for enquiries with no reply after X hours, as in Plausible's notifications (Plausible, above).

## 5. Recommended screens (wireframe notes)

1. **Login with 2FA.** Centred 400 px card on #0A0F16 with a faint indigo radial glow. Logo, email, password, then a second step with a six-box one-time-code field (auto-advance, paste support). A "Trust this device for 30 days" checkbox. Lemon is used only for the focus ring. Errors show as a red icon plus text.
2. **Dashboard.** Header with the period picker (7d / 30d / 90d / custom, "vs previous"). Row of four KPI cards (condensed numerals, delta chip, sparkline). Stage funnel bars beside a "Needs reply" list. Enquiries-over-time chart and source bars.
3. **Inbox.** Three panes: a filters column (All, Unassigned, Mine, Stale, by source), the list (44 px rows, lemon unread dot, age and source chips), and a reading pane. `J/K` to move. A NN/g-style empty state ("No new enquiries. Share your booking link" plus a button).
4. **Enquiry detail.** Left: a timeline of form fields, messages, calls, notes and stage changes. Right rail (320 px): contact card, stage selector, owner, source/UTM, value, tags. Sticky action bar: Call, WhatsApp, Email, Change stage, Add note.
5. **Pipeline board.** Columns per stage, each header showing count and total value. Cards show name, service, value and days in stage (amber after N days). Drag to move. Board/table toggle. Won/Lost go into a drop zone at the bottom.
6. **Chats.** Same split view as the inbox for website-chat and AI-advisor conversations, with a "Convert to enquiry" button and a hand-off status chip.
7. **Settings.** Left sub-navigation: Profile, Security (2FA, sessions), Notifications, Pipeline stages (reorderable list), Integrations, Appearance (density). Low-density forms (Material, above).
8. **Users.** Table of name, role (Owner/Admin/Staff), 2FA status chip, last active. Invite button. Role changes need a confirmation dialog.
9. **Audit log.** Read-only dense table: time, actor, action, target, IP/device. Filters by user, action type and date. CSV export. Monospace for IDs. No delete control.

Shared chrome on every screen: 232 px collapsible sidebar on #0A0F16, content area on #0D1330 cards, ⌘K palette, a global "New enquiry" count badge, and `?` for the shortcut sheet.
