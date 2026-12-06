import { SiteSettings } from "../models/SiteSettings";

// Four independent sending identities (see SiteSettings.ts) — picked per
// email so "order@..." never shows up on a contact reply and vice versa.
// "contact" doubles as both the contact-form notify destination and the
// dashboard reply-to-customer identity (one real mailbox, used both ways).
export type EmailPurpose = "contact" | "order" | "account" | "marketing";

const NAME_FIELD: Record<EmailPurpose, "contactName" | "orderName" | "accountName" | "marketingName"> = {
  contact: "contactName",
  order: "orderName",
  account: "accountName",
  marketing: "marketingName",
};

// The admin-configured "from" address for a given purpose (Site Settings
// dashboard), or undefined when nothing's set there. There is deliberately
// no env-var fallback (that used to silently reuse an old EMAIL_FROM value
// from Railway that nobody could see in the UI, well after it stopped being
// a real mailbox — see docs/PROGRESS.md's 2026-12-06 email-routing entry) —
// sendEmail.ts throws a clear, purpose-specific error instead when this
// comes back undefined, so a missing address is visible, not silent.
//
// The dashboard stores the display name (e.g. "Shohoje Pai") and the address
// as separate fields — combined here into Resend's `"Name <address>"`
// format — because <input type="email"> rejects that combined format if an
// admin tries to type it directly into one field.
export async function getEmailFrom(purpose: EmailPurpose): Promise<string | undefined> {
  const settings = await SiteSettings.findOne({ key: "site" }).select("emailRouting").lean();
  const address = settings?.emailRouting?.[purpose];
  if (!address) return undefined;
  const name = settings?.emailRouting?.[NAME_FIELD[purpose]];
  return name ? `${name} <${address}>` : address;
}

// The raw "from" address for a purpose, with no display name and no
// fallback — for a `replyTo` header, or as the contact-form notification's
// "to" address (see contactController.ts). Undefined when nothing's set.
export async function getEmailAddress(purpose: EmailPurpose): Promise<string | undefined> {
  const settings = await SiteSettings.findOne({ key: "site" }).select("emailRouting").lean();
  return settings?.emailRouting?.[purpose] || undefined;
}
