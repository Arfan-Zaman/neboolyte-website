// Where enquiries go. Set these in `site/.env` (see `.env.example`); nothing here is a secret a visitor cannot already see.
//  PUBLIC_BOOKING_ENDPOINT  the form service address the booking form posts to. Empty = preview mode, nothing is sent.
//  PUBLIC_BOOKING_KEY       the access key, for services that want one in the message (Web3Forms does).
//  PUBLIC_CONTACT_EMAIL     a real, monitored mailbox shown on the site. Empty = no address is shown.
//  PUBLIC_WHATSAPP          the WhatsApp number in international format, digits only (for example 61400000000). Empty = no WhatsApp button.
//  PUBLIC_CHAT_ENDPOINT     the address of the AI advisor (for example /api/chat.php). Empty = no chat.
//  PUBLIC_INTAKE_ENDPOINT   the address of the quote form's AI read (for example /api/intake.php). Empty = the form reads
//                           answers on the page only. When the chat is set and this is not, intake.php beside chat.php is used.
const env = import.meta.env;
export const contact = {
  endpoint: (env.PUBLIC_BOOKING_ENDPOINT ?? "").trim(),
  key: (env.PUBLIC_BOOKING_KEY ?? "").trim(),
  email: (env.PUBLIC_CONTACT_EMAIL ?? "").trim(),
  whatsapp: (env.PUBLIC_WHATSAPP ?? "").replace(/\D/g, ""),
  chat: (env.PUBLIC_CHAT_ENDPOINT ?? "").trim(),
  intake: ((env.PUBLIC_INTAKE_ENDPOINT ?? "").trim() || (env.PUBLIC_CHAT_ENDPOINT ?? "").trim().replace(/chat\.php$/, "intake.php").replace(/^(?!.*intake\.php$).*$/, "")),
  linkedin: "https://www.linkedin.com/company/neboolyte",
  // Growth Check paid switches. Empty = off (the check stays free and no coach offer is shown).
  gcPaylink: (env.PUBLIC_GC_PAYLINK ?? "").trim(),   // a payment link (e.g. Stripe Payment Link) for the US$5 unlock
  gcCoach: (env.PUBLIC_GC_COACH ?? "").trim(),       // a page or payment link for the monthly growth coach plan
};
export const live = contact.endpoint !== "";
