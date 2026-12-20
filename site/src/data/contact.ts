// Where enquiries go. Set these in `site/.env` (see `.env.example`); nothing here is a secret a visitor cannot already see.
//  PUBLIC_BOOKING_ENDPOINT  the form service address the booking form posts to. Empty = preview mode, nothing is sent.
//  PUBLIC_BOOKING_KEY       the access key, for services that want one in the message (Web3Forms does).
//  PUBLIC_CONTACT_EMAIL     a real, monitored mailbox shown on the site. Empty = no address is shown.
//  PUBLIC_WHATSAPP          the WhatsApp number in international format, digits only (for example 61400000000). Empty = no WhatsApp button.
//  PUBLIC_CHAT_ENDPOINT     the address of the AI advisor (for example /api/chat.php). Empty = no chat.
const env = import.meta.env;
export const contact = {
  endpoint: (env.PUBLIC_BOOKING_ENDPOINT ?? "").trim(),
  key: (env.PUBLIC_BOOKING_KEY ?? "").trim(),
  email: (env.PUBLIC_CONTACT_EMAIL ?? "").trim(),
  whatsapp: (env.PUBLIC_WHATSAPP ?? "").replace(/\D/g, ""),
  chat: (env.PUBLIC_CHAT_ENDPOINT ?? "").trim(),
  linkedin: "https://www.linkedin.com/company/neboolyte",
};
export const live = contact.endpoint !== "";
