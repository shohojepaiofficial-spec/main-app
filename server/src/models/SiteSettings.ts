import { Schema, model, Document } from "mongoose";

// The one site-wide settings document (social links + email routing),
// found by `key: "site"` — same singleton convention as SitePopup.
export interface ISiteSettings extends Document {
  key: "site";
  social: {
    facebookUrl?: string;
    instagramUrl?: string;
    // "8801XXXXXXXXX" — same digits-only-with-country-code convention as
    // the hardcoded WHATSAPP_NUMBER it replaces (see utils/phone.ts).
    whatsappNumber?: string;
  };
  // Four independent sending identities (SEC/WORK-22 follow-up, 2026-12-06):
  // each is its own real mailbox address + display name, combined into
  // `"Name <address>"` for the Resend "from" header. The name is a separate
  // field because <input type="email"> (and most mail UIs) reject that
  // combined format if typed directly. `contact` doubles as both the
  // destination for a new contact-form notification AND the identity a
  // dashboard reply (contactController.ts#replyToMessage) sends from — one
  // real mailbox, used both ways, rather than a notify-only address that
  // can't itself send. There is deliberately no env-var fallback for any of
  // these (see utils/emailRouting.ts) — an unset purpose fails the send with
  // a clear error instead of silently reusing an old, possibly-abandoned
  // address from Railway's environment.
  emailRouting: {
    contact?: string;
    contactName?: string;
    order?: string;
    orderName?: string;
    account?: string;
    accountName?: string;
    marketing?: string;
    marketingName?: string;
  };
  // Public contact details shown in the navbar top bar, footer, the Contact
  // and About pages — previously hardcoded in frontend/src/lib/contact.ts.
  // A blank field falls back to that file's default (see
  // siteSettingsService.ts#getContactInfo), same convention as `social`.
  contact: {
    // Stored exactly as typed (e.g. "+880 1700-502013"); a `tel:` link is
    // built by stripping everything but digits and a leading "+" — not
    // restricted to a Bangladeshi mobile number, since a store line can be
    // a landline or a different country's number.
    phone?: string;
    email?: string;
    address?: string;
  };
  // A flat amount off a customer's very first order (by account or shipping
  // phone — see orderController.ts#computeOrderTotals), applied
  // automatically at order creation when enabled. Stacks on top of any
  // promo code or pre-order discount — it's a separate store-wide
  // incentive, not a competing code.
  firstOrderDiscount: {
    enabled: boolean;
    amount: number;
  };
}

const socialSchema = new Schema(
  {
    facebookUrl: { type: String, trim: true, maxlength: 300 },
    instagramUrl: { type: String, trim: true, maxlength: 300 },
    whatsappNumber: { type: String, trim: true, maxlength: 20 },
  },
  { _id: false }
);

const emailRoutingSchema = new Schema(
  {
    contact: { type: String, trim: true, lowercase: true, maxlength: 200 },
    contactName: { type: String, trim: true, maxlength: 100 },
    order: { type: String, trim: true, lowercase: true, maxlength: 200 },
    orderName: { type: String, trim: true, maxlength: 100 },
    account: { type: String, trim: true, lowercase: true, maxlength: 200 },
    accountName: { type: String, trim: true, maxlength: 100 },
    marketing: { type: String, trim: true, lowercase: true, maxlength: 200 },
    marketingName: { type: String, trim: true, maxlength: 100 },
  },
  { _id: false }
);

const contactSchema = new Schema(
  {
    phone: { type: String, trim: true, maxlength: 20 },
    email: { type: String, trim: true, lowercase: true, maxlength: 200 },
    address: { type: String, trim: true, maxlength: 300 },
  },
  { _id: false }
);

const firstOrderDiscountSchema = new Schema(
  {
    enabled: { type: Boolean, default: false },
    amount: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const siteSettingsSchema = new Schema<ISiteSettings>(
  {
    key: { type: String, enum: ["site"], default: "site", unique: true },
    social: { type: socialSchema, default: () => ({}) },
    emailRouting: { type: emailRoutingSchema, default: () => ({}) },
    contact: { type: contactSchema, default: () => ({}) },
    firstOrderDiscount: { type: firstOrderDiscountSchema, default: () => ({}) },
  },
  { timestamps: true }
);

export const SiteSettings = model<ISiteSettings>("SiteSettings", siteSettingsSchema);
