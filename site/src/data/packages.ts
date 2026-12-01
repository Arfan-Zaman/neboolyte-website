// One place for prices and inclusions. `draft: true` shows a "draft" tag on the site.
export const packages = [
  {
    id: "Pro", price: "A$1,190", unit: "a month", setup: "A$500 set-up", draft: false,
    who: "For a solo or small local business.",
    lines: [
      "Website up to 5 pages, hosted and updated",
      "Google listing managed, 5 search terms",
      "8 posts a month on 2 channels",
      "Chat assistant on your website",
      "Instant enquiry reply and review requests",
      "Monthly report in plain English",
    ],
  },
  {
    id: "Business", price: "A$1,990", unit: "a month", setup: "A$900 set-up", draft: true,
    who: "For a growing business with staff.",
    lines: [
      "Website up to 15 pages with booking or shop",
      "15 search terms and 2 articles a month",
      "16 posts on 3 channels, 4 short videos",
      "AI receptionist with 200 call minutes",
      "Ads managed on 1 platform",
      "3 automations, a CRM and a live dashboard",
    ],
  },
  {
    id: "Enterprise", price: "From A$3,900", unit: "a month", setup: "Build fee quoted", draft: true,
    who: "For several locations or complex operations.",
    lines: [
      "Custom website or web app",
      "Full SEO across locations",
      "Daily posting, video and ad campaigns",
      "Custom AI agents and staff knowledge assistant",
      "Your own system, connected to your tools",
      "Weekly reporting and a dedicated manager",
    ],
  },
] as const;

// Full comparison, add-ons and terms for the Packages page. Draft wording unless the owner has confirmed it.
export const compare = [
  ["Website", "Up to 5 pages, hosted and updated", "Up to 15 pages, booking or shop", "Custom site or web app"],
  ["Google listing and search", "Listing managed, 5 search terms", "15 search terms, 2 articles a month", "Full SEO across locations"],
  ["AI search visibility", "Basics", "Checked monthly", "Tracked continuously"],
  ["Social channels", "8 posts a month, 2 channels", "16 posts, 3 channels", "Daily posting, all channels"],
  ["Content and video", "Graphics", "4 short videos a month", "Video, ad creative, campaigns"],
  ["Ads", "Add-on", "1 platform managed", "Several platforms"],
  ["Automation", "Instant enquiry reply, review requests", "3 workflows and a CRM", "Scoped to your business"],
  ["AI agents", "Website chat assistant", "Chat plus Yesko, 200 call minutes", "Custom agents, staff knowledge assistant"],
  ["Custom system", "Not included", "Not included", "Included"],
  ["Reporting", "Monthly", "Fortnightly, live dashboard", "Weekly, dedicated manager"],
  ["Staff AI training", "Add-on", "1 session", "Ongoing"],
] as const;
export const addons = [
  ["Yesko AI receptionist on Pro", "A$149 a month"],
  ["Ads on Pro", "A$350 a month"],
  ["Extra automation", "A$150 a month each"],
  ["Extra short video", "A$60 each"],
] as const;
export const terms = [
  "A 90-day first sprint, then month to month.",
  "Ad spend is paid directly to the ad platform.",
  "Call minutes above your allowance are charged at cost.",
  "A one-off set-up fee covers the first build.",
] as const;
