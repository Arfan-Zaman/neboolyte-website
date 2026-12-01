// The four problems a visitor can pick on the first screen.
// Headline: at most 6 words. Sub: at most 16 words. `hot` is the one word shown in neon lemon.
export const goals = [
  { id: "calls", chip: "Calls", pre: "Never miss a ", hot: "call", post: " again.", sub: "We get you found on Google, answer every call and follow up every enquiry.", fit: "Pro" },
  { id: "bookings", chip: "Bookings", pre: "A calendar that ", hot: "fills", post: " itself.", sub: "Your website, phone and messages all book straight into your calendar, day and night.", fit: "Business" },
  { id: "reviews", chip: "Reviews", pre: "More ", hot: "reviews", post: ", asked for automatically.", sub: "Every happy customer gets a friendly request, and every review gets a reply.", fit: "Business" },
  { id: "time", chip: "Time back", pre: "Get your ", hot: "evenings", post: " back.", sub: "We hand your repeat work to automations and AI agents built around your business.", fit: "Enterprise" },
] as const;

export type GoalId = (typeof goals)[number]["id"];
