// Page copy for the 6 products and 10 services. Plain claims only: no client counts, results or guarantees.
// Each entry: who it is for, the problem, what is included (title, line), and 3 questions.
type Detail = { who: string; problem: string; included: [string, string][]; faq: [string, string][]; fit: string };

export const productDetails: Record<string, Detail> = {
  inventory: {
    who: "Shops, wholesalers, distributors and warehouses",
    problem: "Stock lives in a spreadsheet, a notebook and someone's head. Items run out without warning, counts never match, and nobody knows what is really selling.",
    included: [
      ["Stock in and out", "Every receipt, sale, transfer and return recorded once, with who did it."],
      ["Purchase orders", "Raise, approve and receive orders against suppliers."],
      ["Low-stock alerts", "Reorder levels per item, with a daily list of what to buy."],
      ["Barcode and POS", "Scan to sell, scan to count. Works with common scanners and receipt printers."],
      ["Multi-warehouse", "Branches and stores see their own stock; head office sees all of it."],
      ["Reports", "Stock value, fast and slow movers, margin by item."],
    ],
    faq: [
      ["Can it bring in my current stock list?", "Yes. We import your spreadsheet or old system's export during set-up and check the counts with you."],
      ["Does it work on a phone?", "Yes. It runs in the browser on phone, tablet and computer. A dedicated mobile app is an option."],
      ["Can it connect to my accounting software?", "Usually. Tell us what you use on the scope call and we confirm before any work starts."],
    ],
    fit: "Enterprise includes one system. A smaller first phase can be quoted on its own.",
  },
  school: {
    who: "Schools, colleges, coaching centres and training institutes",
    problem: "Admissions on paper, fees in one book, results in another. Parents ring the office for everything, and staff spend the term chasing records.",
    included: [
      ["Admissions", "Online applications, student records and class allocation."],
      ["Attendance", "Daily attendance by class, with absence messages to parents."],
      ["Fees and receipts", "Fee plans, invoices, receipts, and a list of who owes what."],
      ["Exams and results", "Marks entry, grade rules and printable report cards."],
      ["Parent and teacher portal", "Parents see attendance, fees and results. Teachers manage their classes."],
      ["Timetable and notices", "Class timetables and notices sent to the right groups."],
    ],
    faq: [
      ["Can parents pay fees online?", "Yes, if you want it. We connect a payment provider that works in your country."],
      ["Can it match our grading system?", "Yes. Grade rules, terms and report card layout are set to your school."],
      ["Who holds the student data?", "You do. It is hosted in your name, and access is limited by role."],
    ],
    fit: "Enterprise includes one system. A smaller first phase can be quoted on its own.",
  },
  "crm-erp-hrm": {
    who: "Growing companies running on spreadsheets and chat groups",
    problem: "Sales is in one tool, invoices in another, leave requests in a chat. Nobody sees the whole business, and the owner becomes the system.",
    included: [
      ["Leads and pipeline", "Every enquiry tracked from first contact to won or lost."],
      ["Quotes and invoices", "Quote, convert to invoice, record payment."],
      ["Payroll and leave", "Staff records, attendance, leave requests and payroll runs."],
      ["Projects and tasks", "Who is doing what, by when, for which customer."],
      ["Inventory and purchasing", "Add stock and purchasing when the business needs it."],
      ["Live dashboard", "Sales, cash due, workload and staff numbers on one screen."],
    ],
    faq: [
      ["Do we need all three parts?", "No. Start with the part that hurts most, usually CRM, and add the rest later. They share one login and one database."],
      ["Can staff have different access?", "Yes. Each role sees only what it needs."],
      ["Can it replace the tools we use now?", "Often. We list what you use on the scope call and say honestly which ones to keep."],
    ],
    fit: "Business includes a CRM and live dashboard. The full system is part of Enterprise.",
  },
  courier: {
    who: "Courier, parcel, last-mile and delivery companies",
    problem: "Bookings come by phone and message, riders are dispatched from memory, and customers keep calling to ask where their parcel is.",
    included: [
      ["Online booking", "Customers and merchants book pickups themselves."],
      ["Rider and route dispatch", "Assign jobs by area and load. Riders see their run on a phone."],
      ["Live tracking", "A tracking link for every parcel, updated at each scan."],
      ["Proof of delivery", "Signature or photo on delivery, stored with the job."],
      ["COD and settlements", "Cash-on-delivery collected, reconciled and settled per merchant."],
      ["Merchant portal", "Merchants see bookings, status, returns and payouts."],
    ],
    faq: [
      ["Is there a rider app?", "Riders use a phone-friendly web app from day one. A store-listed mobile app is an option."],
      ["Can it print labels?", "Yes. Labels with barcodes print at booking."],
      ["Can pricing follow our zones and weights?", "Yes. Rates are set by zone, weight and service type."],
    ],
    fit: "Enterprise includes one system. A smaller first phase can be quoted on its own.",
  },
  pharmacy: {
    who: "Pharmacies, chemists and medical stores, single or multi-branch",
    problem: "Expired stock is found too late, batches are hard to trace, and the counter slows down every time someone has to look up a price.",
    included: [
      ["POS and billing", "Fast counter sales with barcode scanning and receipts."],
      ["Batch and expiry", "Every batch tracked, with an expiry list well ahead of time."],
      ["Supplier orders", "Purchase orders, receiving and supplier balances."],
      ["Prescriptions", "Record prescriptions against a sale where your rules require it."],
      ["Branch reports", "Sales, stock and margin per branch and overall."],
      ["Low-stock alerts", "A daily reorder list based on real sales."],
    ],
    faq: [
      ["Does it handle medicine rules in my country?", "Rules differ by country. We set the system to the records your regulator asks for, and you confirm them with your pharmacist in charge."],
      ["Can it bring in my current product list?", "Yes. We import it at set-up and check prices and batches with you."],
      ["Does it work if the internet drops?", "We can add an offline counter mode that syncs when the connection returns. Ask on the scope call."],
    ],
    fit: "Enterprise includes one system. A smaller first phase can be quoted on its own.",
  },
  hospital: {
    who: "Hospitals, clinics and diagnostic centres",
    problem: "Patient files, appointments, lab reports and bills sit in separate places. Patients wait, reports go missing, and billing is done twice.",
    included: [
      ["Patient records", "One record per patient: visits, notes, tests and bills."],
      ["Appointments and queue", "Bookings by doctor and room, with a live queue."],
      ["Lab and test reports", "Test orders, results entry and printable or online reports."],
      ["Billing and insurance", "Itemised bills, payments and insurer details."],
      ["Doctor and ward views", "Each doctor's list for the day; beds and admissions for wards."],
      ["Pharmacy link", "Connects to the pharmacy system so prescriptions flow through."],
    ],
    faq: [
      ["How is patient data protected?", "Access is by role, every change is logged and data is encrypted in transit and at rest. Your own privacy and health-record laws still apply, and we build to the rules you give us."],
      ["Can patients get reports online?", "Yes, through a secure link or patient login if you choose to offer it."],
      ["Can it start with one department?", "Yes. Many start with appointments and billing, then add lab and wards."],
    ],
    fit: "Enterprise includes one system. A smaller first phase can be quoted on its own.",
  },
};

export const serviceDetails: Record<string, Detail> = {
  "ai-agents": {
    who: "Any business that answers the same questions every day",
    problem: "Enquiries arrive after hours, on five channels, and the ones nobody answers quickly go somewhere else.",
    included: [
      ["Website and chat agent", "Answers from your own information, day and night."],
      ["Messaging channels", "The same agent on WhatsApp, Messenger and Instagram where available."],
      ["Booking", "Checks your calendar and books the appointment."],
      ["Lead capture", "Name, need and contact saved straight to your CRM."],
      ["Human hand-off", "Passes to a person, with the conversation, when it should."],
      ["Monthly review", "We read the transcripts and improve the answers."],
    ],
    faq: [
      ["Will it make things up?", "It answers from the information you approve and says when it does not know. We test it with you before it goes live."],
      ["Can I read the conversations?", "Yes. Every conversation is saved for you."],
      ["How many agents do I get?", "Business includes up to three agents and automations, with a one-time set-up."],
    ],
    fit: "Included in Business (up to 3, one-time set-up). Custom agents in Enterprise.",
  },
  "ai-automation": {
    who: "Teams losing hours to copy-paste admin",
    problem: "Quotes, reminders, invoices and follow-ups all depend on someone remembering. When they are busy, it does not happen.",
    included: [
      ["Enquiry replies", "An instant, useful reply to every form, email or message."],
      ["Quotes and invoices", "Drafted from the job details, ready to approve."],
      ["Reminders", "Appointment and payment reminders sent on time."],
      ["Review requests", "A polite ask after each finished job."],
      ["Data between tools", "Your form, CRM, calendar and accounts kept in step."],
      ["A log of every run", "See what ran, when, and what it did."],
    ],
    faq: [
      ["Do I have to change the tools I use?", "Usually not. We connect what you already have."],
      ["What if an automation gets it wrong?", "Anything sent in your name can be set to wait for your approval first."],
      ["How long does set-up take?", "Simple workflows take days. We give you a date on the scope call."],
    ],
    fit: "Included in Business (up to 3, one-time set-up). More can be added.",
  },
  "custom-ai": {
    who: "Businesses with their own data and a specific job for AI",
    problem: "Off-the-shelf AI tools do not know your products, prices or documents, so staff stop trusting them.",
    included: [
      ["Scoping", "We find the one job where AI saves real time, and say so if there is none."],
      ["Knowledge assistant", "Answers staff questions from your own documents."],
      ["Document handling", "Reads forms, invoices or reports and fills in your system."],
      ["Connections", "Works inside the tools you already use."],
      ["Access and privacy", "Your data stays in your accounts, with role-based access."],
      ["Testing with real cases", "Checked against your own examples before launch."],
    ],
    faq: [
      ["Which AI models do you use?", "The one that fits the job and your privacy needs. We tell you which, and why."],
      ["Is our data used to train public models?", "We set it up so it is not, and show you the settings."],
      ["What does it cost?", "It is quoted after a scope call, as a fixed price for a first version."],
    ],
    fit: "Quoted per project. Part of Enterprise.",
  },
  "domain-hosting": {
    who: "Anyone who wants the technical side handled",
    problem: "The domain is in an old staff member's name, the site is slow, and nobody knows who to call when email stops.",
    included: [
      ["Domain", "Registered or moved into your name."],
      ["Fast hosting", "Hosting sized for your site, with a CDN."],
      ["SSL", "The padlock, set up and renewed."],
      ["Business email", "Addresses at your own domain."],
      ["Backups", "Regular backups, and a restore when you need one."],
      ["Uptime watch", "We are told when the site is down, before you are."],
    ],
    faq: [
      ["Who owns the domain?", "You do. It is registered in your name and you hold the login."],
      ["Can you move my existing site?", "Yes. We move it and switch over with little or no downtime."],
      ["Is hosting included in the packages?", "Yes, hosting for the website we build is included in Starter and above."],
    ],
    fit: "Included with the website in every package.",
  },
  "custom-development": {
    who: "Businesses whose process does not fit off-the-shelf software",
    problem: "You are bending your business around a tool that almost fits, and paying staff to cover the gap.",
    included: [
      ["Scope and design", "Screens and flows agreed before code is written."],
      ["Web apps and portals", "Customer portals, booking systems, internal tools."],
      ["Integrations", "Payments, accounting, messaging and your other systems."],
      ["Testing", "Tested by us and by your team before launch."],
      ["Handover", "Documentation, training and the code in your name where agreed."],
      ["Support", "Fixes and improvements after launch."],
    ],
    faq: [
      ["Fixed price or hourly?", "A fixed price for an agreed first version, so you know the cost before we start."],
      ["Who owns the code?", "It is written into the agreement before work starts. For custom builds, ownership sits with you unless we agree otherwise."],
      ["How long does a build take?", "It depends on scope. You get a timeline with the quote."],
    ],
    fit: "Quoted per project. Part of Enterprise.",
  },
  "cyber-security": {
    who: "Any business holding customer data or taking payments",
    problem: "Most small businesses find out about a weakness when someone else uses it.",
    included: [
      ["Website and app testing", "We look for the common ways in."],
      ["Account and access review", "Who can get into what, and who should not."],
      ["Email protection check", "Settings that stop others sending as you."],
      ["Backup and recovery check", "Could you get back up after a bad day?"],
      ["Plain report", "What we found, how serious, and what to fix first."],
      ["Fix and re-test", "We fix what you ask us to, then test again."],
    ],
    faq: [
      ["Will testing break my site?", "We agree the scope and timing with you first and test carefully."],
      ["Is this a certification?", "No. It is a practical check and fix. If you need a formal certification we tell you what it involves."],
      ["How often should it be done?", "After any big change, and at least once a year."],
    ],
    fit: "An audit is part of Enterprise. Available on its own, quoted by scope.",
  },
  "ai-digital-marketing": {
    who: "Businesses spending on ads without knowing what works",
    problem: "Money goes into Meta and Google each month and the only report is a screenshot.",
    included: [
      ["Meta and Google campaigns", "Planned, built and managed in your own ad accounts."],
      ["Creative", "Video and static ads made for each campaign."],
      ["Audience and trend analysis", "Decisions made from your data, not guesses."],
      ["Tracking", "Calls, forms and sales tracked back to the ad."],
      ["Budget moves", "Spend shifted to what is working."],
      ["Plain reports", "What was spent, what came back, and the next step."],
    ],
    faq: [
      ["Is ad spend included?", "No. You pay the ad platform directly, so you always see the real spend."],
      ["How much spend do you manage?", "Business covers managing up to $20,000 a month of ad spend. Above that is quoted."],
      ["Do you guarantee leads?", "No. We set a target with you and report against it honestly."],
    ],
    fit: "Ad support in Starter. Full management up to $20k a month in Business.",
  },
  "mobile-apps": {
    who: "Businesses whose customers or staff live on their phones",
    problem: "A website is not enough when people need to book, order, track or work from a phone every day.",
    included: [
      ["iOS and Android", "One build for both, or native where it matters."],
      ["Design", "Screens designed and agreed before development."],
      ["Logins and notifications", "Accounts, push notifications and in-app messages."],
      ["Payments", "In-app payments where you need them."],
      ["Store submission", "We handle App Store and Google Play listing."],
      ["Updates", "Fixes and new versions after launch."],
    ],
    faq: [
      ["Do I need an app or a website?", "Often a good mobile website is enough. We will say so if it is."],
      ["Whose developer account is it published under?", "Yours, so the app belongs to you."],
      ["How long does it take?", "It depends on scope. You get a timeline with the quote."],
    ],
    fit: "Quoted per project. Part of Enterprise.",
  },
  "ai-commercial-ads": {
    who: "Brands that want a film-quality ad without a film crew",
    problem: "A traditional shoot costs more than most small businesses can spend on one ad.",
    included: [
      ["Concept and script", "An idea built around one clear message."],
      ["Storyboard", "You approve the shots before anything is made."],
      ["AI-generated film", "Scenes produced with AI video tools and finished by an editor."],
      ["Voice and music", "Voiceover, sound and licensed music."],
      ["Cut-downs", "Versions sized for Meta, YouTube, TikTok and LinkedIn."],
      ["Your footage, if you have it", "Real product or location shots mixed in."],
    ],
    faq: [
      ["Why is it quoted separately?", "Cost depends on length and the number of scenes, so we quote each production."],
      ["Will people know it is AI?", "We aim for a natural look and label AI content where a platform requires it."],
      ["Who owns the finished ad?", "You do, once it is paid for."],
    ],
    fit: "Quoted per production. Available with Business and Enterprise.",
  },
  "seo-aeo-geo": {
    who: "Businesses that need to be found on Google and in AI answers",
    problem: "People now ask ChatGPT and Google's AI as well as searching. If your business is not in those answers, you are not on the list.",
    included: [
      ["Technical fixes", "Speed, structure and markup that search engines and AI can read."],
      ["Google Business Profile", "Set up, completed and kept current."],
      ["Content that answers", "Pages written around the real questions customers ask."],
      ["AI answer optimisation", "AEO and GEO: clear facts and sources so AI tools can cite you."],
      ["Analytics and Search Console", "Set up properly, so results can be measured."],
      ["Monthly report", "Where you appear, what changed, what is next."],
    ],
    faq: [
      ["What are AEO and GEO?", "Answer engine and generative engine optimisation: making your business easy for AI tools like ChatGPT and Google's AI answers to find, understand and mention."],
      ["How long until it shows?", "Technical fixes show in weeks. Rankings and AI mentions build over months, which is why Starter has a three-month minimum."],
      ["Do you guarantee a ranking?", "No. Nobody can honestly promise that. We report where you stand each month."],
    ],
    fit: "Included in every package from Starter.",
  },
};

// The same four steps for every build.
export const steps: [string, string][] = [
  ["We learn", "A scope call and a look at how the work is done today."],
  ["We plan", "A written scope, a fixed price for the first version, and a date."],
  ["We build", "You see it take shape and test it before launch."],
  ["We run it", "Training, support and improvements after it goes live."],
];
