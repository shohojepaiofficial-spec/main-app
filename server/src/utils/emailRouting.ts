import { SiteSettings } from "../models/SiteSettings";

export type EmailPurpose = "transactional" | "marketing";

// The admin-configured "from" address for a given purpose (Site Settings
// dashboard), or undefined when nothing's set there — sendEmail.ts falls
// back to EMAIL_FROM in that case. A single small document, so a plain
// lookup per send is fine (same cost as any other singleton-settings read
// in this app, e.g. SitePopup).
//
// The dashboard stores the display name (e.g. "Shohoje Pai") and the address
// as separate fields — combined here into Resend's `"Name <address>"`
// format — because <input type="email"> rejects that combined format if an
// admin tries to type it directly into one field.
export async function getEmailFrom(purpose: EmailPurpose): Promise<string | undefined> {
  const settings = await SiteSettings.findOne({ key: "site" }).select("emailRouting").lean();
  const address = settings?.emailRouting?.[purpose];
  if (!address) return undefined;
  const name = purpose === "transactional" ? settings?.emailRouting?.transactionalName : settings?.emailRouting?.marketingName;
  return name ? `${name} <${address}>` : address;
}

// The raw "from" address for a purpose, with no display name — for a
// `replyTo` header rather than the `from` header itself (see
// contactController.ts#replyToMessage: a dashboard reply's `reply_to` should
// be the real mailbox so the customer's reply back lands there, not a
// "Name <address>" string a mail client would reject in that header).
export async function getEmailAddress(purpose: EmailPurpose): Promise<string | undefined> {
  const settings = await SiteSettings.findOne({ key: "site" }).select("emailRouting").lean();
  return settings?.emailRouting?.[purpose] || process.env.EMAIL_FROM?.replace(/^.*<(.+)>$/, "$1");
}

// Where a contact-form submission notification is sent. Dashboard-only, on
// purpose — no env-var fallback (unlike getEmailFrom's EMAIL_FROM fallback),
// since this is an inbox the store owner picks and expects to actually
// check, not a sending identity that needs some default to keep the app
// working out of the box.
export async function getContactNotifyEmail(): Promise<string | undefined> {
  const settings = await SiteSettings.findOne({ key: "site" }).select("emailRouting").lean();
  return settings?.emailRouting?.contact || undefined;
}
