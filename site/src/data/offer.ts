// The offer as Arfan set it on 20 Dec 2026. USD only. Products are built to order (no finished-software claims).

export const products = [
  { slug: "inventory", icon: "box", name: "Inventory Management System",
    lede: "Stock, purchases and sales in one place, across every branch.",
    modules: ["Stock in and out", "Purchase orders", "Low-stock alerts", "Barcode and POS", "Multi-warehouse"] },
  { slug: "school", icon: "school", name: "School Management System",
    lede: "Admissions, classes, fees and results, with a portal for parents.",
    modules: ["Admissions", "Attendance", "Fees and receipts", "Exams and results", "Parent and teacher portal"] },
  { slug: "crm-erp-hrm", icon: "system", name: "CRM, ERP & HRM System",
    lede: "Customers, operations and staff run from one connected system.",
    modules: ["Leads and pipeline", "Quotes and invoices", "Payroll and leave", "Projects and tasks", "Live dashboard"] },
  { slug: "courier", icon: "truck", name: "Courier Management System",
    lede: "Bookings, dispatch and tracking from pickup to proof of delivery.",
    modules: ["Online booking", "Rider and route dispatch", "Live tracking", "COD and settlements", "Merchant portal"] },
  { slug: "pharmacy", icon: "pill", name: "Pharmacy Management System",
    lede: "Medicines, batches, expiry and sales, counter to stockroom.",
    modules: ["POS and billing", "Batch and expiry", "Supplier orders", "Prescriptions", "Branch reports"] },
  { slug: "hospital", icon: "hospital", name: "Hospital & Diagnostic Management System",
    lede: "Patients, appointments, labs and billing, joined up.",
    modules: ["Patient records", "Appointments and queue", "Lab and test reports", "Billing and insurance", "Doctor and ward views"] },
] as const;

export const services = [
  { slug: "ai-agents", icon: "agent", name: "AI Agents", line: "Agents that answer, qualify and book, day and night." },
  { slug: "ai-automation", icon: "automation", name: "AI Automation", line: "Quotes, reminders, invoices and follow-ups done for you." },
  { slug: "custom-ai", icon: "spark", name: "Custom AI Solutions", line: "AI built around your own data and work." },
  { slug: "domain-hosting", icon: "globe", name: "Domain & Hosting", line: "Domains, fast hosting, SSL and business email." },
  { slug: "custom-development", icon: "code", name: "Custom Development", line: "Web apps, portals and systems made to fit." },
  { slug: "cyber-security", icon: "shield", name: "Cyber Security & Audit", line: "Find the gaps before someone else does." },
  { slug: "ai-digital-marketing", icon: "ads", name: "AI-led Digital Marketing", line: "Campaigns planned and tuned from your data." },
  { slug: "mobile-apps", icon: "phone", name: "Mobile App Development", line: "iOS and Android apps for your customers or staff." },
  { slug: "ai-commercial-ads", icon: "film", name: "AI Commercial Ads", line: "Film-quality ads, made with AI, quoted per production." },
  { slug: "seo-aeo-geo", icon: "search", name: "SEO, AEO & GEO", line: "Found on Google and in AI answers like ChatGPT." },
] as const;

export const plans = [
  { id: "Starter", price: "$1,200", unit: "/ month", note: "3-month minimum for visible results", featured: false,
    who: "Everything a business needs to be found and trusted online.",
    lines: [
      "Website and branding",
      "AI search optimisation (AEO and GEO)",
      "Google search optimisation",
      "Google Business Profile, Analytics and Search Console set up",
      "Social channels handled",
      "2 video ads and 16 static ads for Meta and social",
      "Content made from your own footage",
      "Business development strategy based on demand",
      "Meta and Google ad support, with data and trend analysis",
    ] },
  { id: "Business", price: "$2,200", unit: "/ month", note: "Everything in Starter, plus", featured: true,
    who: "For a growing team that wants AI doing the busy work.",
    lines: [
      "Up to 3 AI agents and automations (one-time set-up)",
      "CRM and a live dashboard",
      "Ad spend managed up to $20k a month, with reports and analysis",
      "32 posts across all channels, including 4 videos",
      "AI commercial ads, quoted per production",
    ] },
  { id: "Enterprise", price: "Custom", unit: "quote", note: "Everything in Business, plus", featured: false,
    who: "For several locations or a business that runs on its own system.",
    lines: [
      "One of our management systems, built to your workflow",
      "Custom AI, mobile app or web app",
      "Cyber security audit",
      "Dedicated manager and quarterly strategy",
    ] },
] as const;

// Side-by-side table for the Packages page.
export const compare = [
  ["Website and branding", "Included", "Included", "Custom site or web app"],
  ["Hosting, SSL and domain care", "Included", "Included", "Included"],
  ["Google search optimisation (SEO)", "Included", "Included", "Included, across locations"],
  ["AI search optimisation (AEO and GEO)", "Included", "Included", "Included"],
  ["Google Business Profile, Analytics, Search Console", "Set up", "Set up", "Set up"],
  ["Social channels handled", "Included", "32 posts a month, 4 of them video", "Scoped to you"],
  ["Ad creative each month", "2 video ads, 16 static ads", "2 video ads, 16 static ads", "Scoped to you"],
  ["Content from your footage", "Included", "Included", "Included"],
  ["Meta and Google ads", "Campaign support and analysis", "Managed, up to $20k spend a month", "Managed, any spend"],
  ["AI agents and automations", "Not included", "Up to 3 (one-time set-up)", "Custom"],
  ["CRM and live dashboard", "Not included", "Included", "Included"],
  ["Management system", "Not included", "Not included", "One system, built to order"],
  ["Custom AI, mobile app or web app", "Not included", "Not included", "Included in scope"],
  ["Cyber security audit", "Not included", "Not included", "Included"],
  ["AI commercial ads", "Not included", "Quoted per production", "Quoted per production"],
  ["Business development strategy", "Included", "Included", "Quarterly, with a dedicated manager"],
] as const;
export const quoted = [
  ["AI agent and automation set-up (Business)", "One-time, quoted"],
  ["AI commercial ad", "Per production"],
  ["Ad spend above $20k a month", "Quoted"],
  ["Management system, mobile app, custom AI", "Fixed price per scope"],
] as const;
export const terms = [
  "A three-month minimum, because real results need that long to show.",
  "Ad spend is paid by you directly to the ad platform.",
  "Prices are in US dollars, billed monthly.",
  "Your domain, website, content and accounts stay in your name.",
] as const;
