// The fuller story for each service page: what is included, how the work runs, what we need from the client,
// what we will not promise, the questions people ask, and which other services it works best with.
// Plain words, short lines, no invented results. Package limits live in services.ts and packages.ts.
export type Detail = {
  included: [string, string][];   // six things the client actually gets
  steps: [string, string][];      // four stages of the work
  need: string[];                 // what we need from the client
  honest: string[];               // what we will not promise
  faq: [string, string][];
  pairs: [string, string][];      // [service slug, why it helps]
};

export const details: Record<string, Detail> = {
  websites: {
    included: [
      ["Pages written for you", "We write the words from what you tell us about your business, then you correct them."],
      ["Design in your brand", "Your colours, logo and photos, laid out so the next step is always obvious."],
      ["Built for phones first", "Most visitors arrive on a phone, so that is the version we design and test first."],
      ["Fast loading", "Light pages and properly sized images, checked with a speed test before launch."],
      ["Enquiry and booking buttons", "Call, message and booking actions that are tracked, so you know what the site brings in."],
      ["Hosting and updates", "We host it, keep it secure and make your text and photo changes each month."],
    ],
    steps: [
      ["Learn", "A call about what you sell, who buys and the questions customers ask most."],
      ["Plan", "A page list and the words for each page, approved by you before any design."],
      ["Build", "Design and build with your real content. You review on a private link."],
      ["Launch and look after", "We move your domain across, test every form, then keep the site updated."],
    ],
    need: ["Your logo and any photos you have", "Access to your domain name", "An hour for the first call and half an hour to review"],
    honest: ["A website alone does not create visitors. It turns the visitors you get into enquiries.", "We do not use stock photos of people pretending to be your team."],
    faq: [
      ["Do I own the website?", "Yes. The design, the words and the domain are yours. If you leave, we hand everything over."],
      ["Can you keep my current domain and email?", "Yes. Your address stays the same and your email keeps working through the move."],
      ["I already have a website. Do I need a new one?", "Not always. We look at it first, and if it can be fixed we fix it."],
    ],
    pairs: [["search", "A good site still needs to be found."], ["automation", "Every enquiry from the site gets an instant reply."]],
  },
  search: {
    included: [
      ["Google Business Profile", "Your listing completed, corrected and kept current: hours, services, photos and posts."],
      ["The search terms that matter", "A short list of what your customers actually type, agreed with you."],
      ["Pages that answer them", "Service and suburb pages written to match those searches."],
      ["Reviews and replies", "A steady flow of genuine review requests, and a reply to every review."],
      ["AI assistant visibility", "Clear facts about your business in the places AI assistants read, checked each month."],
      ["Technical clean-up", "Broken links, slow pages and missing details fixed so search engines can read the site."],
    ],
    steps: [
      ["Audit", "Where you appear today for the searches that matter, and who appears above you."],
      ["Fix the basics", "Listing, site structure and business details made consistent everywhere."],
      ["Publish", "New pages and articles each month, written for real questions."],
      ["Measure", "Positions, calls and direction requests reported, with the next change named."],
    ],
    need: ["Owner access to your Google Business Profile", "The suburbs and services you most want work from", "Permission to ask customers for reviews"],
    honest: ["Nobody can guarantee a number one position, and we do not.", "Search takes months, not days. We tell you what moved and what did not."],
    faq: [
      ["How long before I see a change?", "Listing fixes can show within weeks. Rankings for competitive searches usually take a few months."],
      ["What is AI search visibility?", "People now ask AI assistants for recommendations. We make sure the facts those assistants find about you are correct and consistent."],
      ["Do you write fake reviews?", "No. We only ask real customers, and we never write or buy reviews."],
    ],
    pairs: [["websites", "Search sends people to your site; the site has to convert them."], ["reporting", "See which searches turn into calls."]],
  },
  social: {
    included: [
      ["A monthly plan", "Every post for the month laid out in one calendar before anything goes live."],
      ["Posts made for you", "Graphics, captions and short videos in your brand, made from your real work."],
      ["Your approval first", "Nothing is published until you have said yes."],
      ["Scheduling and posting", "We post at the right times on the channels in your package."],
      ["Short video", "Reels and shorts cut from footage you send or we plan with you."],
      ["Replies watched", "Comments and messages flagged to you, or answered from wording you approve."],
    ],
    steps: [
      ["Learn your voice", "How you talk to customers, what you are proud of and what you never want to post."],
      ["Plan the month", "Themes, offers and dates agreed in one short call."],
      ["Make and approve", "We produce the month's content and you approve it in one sitting."],
      ["Post and review", "We publish, then show what people responded to and adjust."],
    ],
    need: ["Photos or clips of real jobs, even from a phone", "Access to your social accounts", "Twenty minutes a month to approve the plan"],
    honest: ["We do not buy followers or likes.", "Social builds trust and recall. It is rarely the fastest route to enquiries on its own."],
    faq: [
      ["Do I have to be on camera?", "No. Many businesses post only their work. If you are happy to appear, it usually performs better."],
      ["Which channels should I be on?", "The ones your customers already use. We recommend two to start, not five."],
      ["Can you use AI-made pictures?", "Only where it is obvious and suitable. Photos of real work are never altered to show something that did not happen."],
    ],
    pairs: [["ads", "The posts that do well become the ads."], ["search", "Regular posts also keep your Google listing fresh."]],
  },
  ads: {
    included: [
      ["Account set up properly", "Campaigns, tracking and audiences built in your own ad account, which you own."],
      ["Ads written and designed", "Several versions of each ad, so we can find what works instead of guessing."],
      ["Tracking that counts enquiries", "Calls, forms and bookings measured, not just clicks."],
      ["Weekly adjustments", "Budget moved toward the ads and searches that bring enquiries."],
      ["A landing page that matches", "Each ad leads to a page about that one offer."],
      ["Clear spend reporting", "What was spent, what came in and what each enquiry cost."],
    ],
    steps: [
      ["Agree the goal", "One offer, one audience and a monthly budget you are comfortable with."],
      ["Build and track", "Campaigns and tracking set up and tested before a dollar is spent."],
      ["Test", "Different ads run side by side for the first weeks."],
      ["Shift and scale", "Spend moves to the winners. Losers are switched off."],
    ],
    need: ["A monthly ad budget, paid directly to the platform", "Access to your ad account, or permission to create one in your name", "A clear offer to advertise"],
    honest: ["We do not guarantee leads or sales. We guarantee you will see exactly what your money did.", "Ad spend is yours and goes to the platform. Our fee is separate."],
    faq: [
      ["How much should I spend?", "Enough to learn something. We suggest a starting figure for your industry and area on the first call."],
      ["Who owns the ad account?", "You do. If we stop working together, the account and its history stay with you."],
      ["Google or Facebook?", "Google catches people already looking. Facebook and Instagram reach people who are not looking yet. We start with one."],
    ],
    pairs: [["websites", "Ads need a page built to convert."], ["reporting", "Cost per enquiry in plain numbers."]],
  },
  automation: {
    included: [
      ["Instant enquiry reply", "Every form, missed call and message gets an answer within seconds, in your words."],
      ["Follow-up sequence", "Polite reminders to people who asked for a quote and went quiet."],
      ["Booking confirmations", "Confirmation and reminder messages so fewer people forget their appointment."],
      ["Review requests", "A request sent after each finished job, at the moment the customer is happiest."],
      ["One place for enquiries", "A simple CRM so nothing lives only in someone's phone."],
      ["Connected tools", "Your calendar, forms, email and messaging linked so details are typed once."],
    ],
    steps: [
      ["Map", "We write down what happens today from first enquiry to finished job."],
      ["Choose", "Together we pick the steps worth automating first."],
      ["Build and test", "Each automation is tested with real examples before it touches a customer."],
      ["Watch and tune", "We check what was sent and adjust the wording and timing."],
    ],
    need: ["A walk-through of how enquiries are handled now", "Access to your calendar, forms and messaging tools", "Approval of every message before it is used"],
    honest: ["Automation removes repeat work. It does not replace the conversation that wins the job.", "Customers can always reach a person, and can opt out of messages."],
    faq: [
      ["Will customers know it is automatic?", "Messages are written in your voice and are honest about being an automatic reply where that matters."],
      ["What if I already use a booking or job system?", "We connect to what you have before suggesting anything new."],
      ["Is this legal for marketing messages?", "We only message people who contacted you or agreed to hear from you, and every message has a way to stop."],
    ],
    pairs: [["ai-agents", "Automation follows up; the agent answers live."], ["custom-systems", "When off-the-shelf tools cannot do it."]],
  },
  "ai-agents": {
    included: [
      ["Phone answering with Yesko", "Our own voice agent answers calls in a natural voice, at any hour."],
      ["Website chat assistant", "Answers questions from your own information and takes the enquiry."],
      ["Booking into your calendar", "The agent checks availability and books while the customer is still there."],
      ["A summary of every conversation", "Who called, what they wanted and what was agreed, sent to you straight away."],
      ["Hand-over to a person", "Anything unusual, urgent or upset is passed to you with the details."],
      ["Trained on your business", "Services, prices you choose to share, hours, areas and how you like to speak."],
    ],
    steps: [
      ["Collect", "Your services, common questions and the answers you want given."],
      ["Script and test", "We test the agent against real past enquiries before it meets a customer."],
      ["Go live quietly", "It starts on after-hours or overflow calls first, while you listen in."],
      ["Review weekly", "We read the conversations with you and improve the answers."],
    ],
    need: ["Your common questions and how you answer them", "Calendar access for bookings", "A number or line for the agent to answer"],
    honest: ["The agent says it is an AI assistant when asked. It never pretends to be a person.", "It will not give advice it has not been given, and it hands over when unsure.", "The demo on this site is a scripted sample, not a live call."],
    faq: [
      ["What happens when it does not know the answer?", "It says so, takes the details and passes the enquiry to you. It does not make things up."],
      ["Can it use my existing phone number?", "Usually yes, by forwarding calls when you are busy or closed."],
      ["Are calls recorded?", "Only if you choose that, and then callers are told at the start of the call."],
    ],
    pairs: [["automation", "The follow-up after the call sends itself."], ["reporting", "See how many calls were caught and booked."]],
  },
  "custom-systems": {
    included: [
      ["A system built around you", "Screens and steps that match how your team already works, not the other way round."],
      ["Connected to your tools", "Accounting, calendar, forms and messaging linked so data is entered once."],
      ["Dashboards for the owner", "The few numbers you check every day, on one page."],
      ["Staff knowledge assistant", "An assistant that answers staff questions from your own documents and procedures."],
      ["Access you control", "Each person sees only what their role needs."],
      ["Training and handover", "Short guides and a walk-through so the team actually uses it."],
    ],
    steps: [
      ["Discover", "We sit with the people doing the work and map each step."],
      ["Design", "A clickable plan you can try before anything is built."],
      ["Build in stages", "Small working pieces delivered and used, one after another."],
      ["Support", "Fixes, changes and new features as the business grows."],
    ],
    need: ["Time with the staff who do the work every day", "Access to the tools you use now", "One person who can make decisions on your side"],
    honest: ["Custom work is quoted per project. There is no fixed price until we understand the job.", "If an existing product already does it well, we will tell you to buy that."],
    faq: [
      ["Who owns the system?", "You own your data and what we build for you, as set out in the project agreement."],
      ["How long does it take?", "A first useful piece is usually ready within weeks. Larger systems are built in stages."],
      ["Is our data safe?", "Access is limited by role, data is stored with established cloud providers, and we agree where it is kept before we start."],
    ],
    pairs: [["automation", "Start with simple automations, then build the system."], ["ai-agents", "Agents that work inside your own system."]],
  },
  reporting: {
    included: [
      ["One plain-English report", "What came in, what it cost and what we will change next."],
      ["The numbers that matter", "Enquiries, bookings and cost per enquiry, not pages of charts."],
      ["Where enquiries came from", "Search, ads, social, the website or the phone, shown side by side."],
      ["A live dashboard", "On the Business package and above, the same numbers whenever you want them."],
      ["A next step every time", "Each report ends with one decision or one change."],
      ["A short review call", "We go through it together and answer questions."],
    ],
    steps: [
      ["Agree the numbers", "The two or three figures that tell you the work is paying off."],
      ["Connect the sources", "Website, ads, phone and booking data brought into one place."],
      ["Report", "Monthly, fortnightly or weekly, depending on your package."],
      ["Decide", "We recommend one change and act on it once you agree."],
    ],
    need: ["Access to your website, ad and booking accounts", "A rough idea of what an average job is worth", "Ten minutes to read each report"],
    honest: ["We report the bad months as plainly as the good ones.", "Some enquiries cannot be traced to a source. We show those as unknown, not as a win."],
    faq: [
      ["Will I understand it?", "Yes. If a number needs explaining, the explanation is written next to it."],
      ["Can I see the raw data?", "Yes. The accounts are yours, and we show you where each number comes from."],
      ["What if the numbers are bad?", "Then the report says so and names what we will change."],
    ],
    pairs: [["ads", "Reporting shows which ads earn their budget."], ["search", "See which searches bring calls."]],
  },
};
