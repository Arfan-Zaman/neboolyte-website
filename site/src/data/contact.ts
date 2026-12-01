// Where enquiries go. Set these in `site/.env` (see `.env.example`); nothing here is a secret a visitor cannot already see.
//  PUBLIC_BOOKING_ENDPOINT  the form service address the booking form posts to. Empty = preview mode, nothing is sent.
//  PUBLIC_BOOKING_KEY       the access key, for services that want one in the message (Web3Forms does).
//  PUBLIC_CONTACT_EMAIL     a real, monitored mailbox shown on the site. Empty = no address is shown.
const env = import.meta.env;
export const contact = {
  endpoint: (env.PUBLIC_BOOKING_ENDPOINT ?? "").trim(),
  key: (env.PUBLIC_BOOKING_KEY ?? "").trim(),
  email: (env.PUBLIC_CONTACT_EMAIL ?? "").trim(),
};
export const live = contact.endpoint !== "";
