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
