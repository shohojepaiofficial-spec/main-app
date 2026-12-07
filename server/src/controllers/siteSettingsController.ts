import { Request, Response } from "express";
import { AuthRequest } from "../middleware/auth";
import { SiteSettings, ISiteSettings } from "../models/SiteSettings";
import { toBdMsisdn } from "../utils/phone";
import { recordAuditEvent } from "../utils/auditLog";
import { validateControllerInput } from "../middleware/controllerInput";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isHttpsUrl = (value: string) => {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
};

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

const shapeSocial = (settings: ISiteSettings | null) => ({
  facebookUrl: settings?.social?.facebookUrl ?? "",
  instagramUrl: settings?.social?.instagramUrl ?? "",
  whatsappNumber: settings?.social?.whatsappNumber ?? "",
});

const shapeContact = (settings: ISiteSettings | null) => ({
  phone: settings?.contact?.phone ?? "",
  email: settings?.contact?.email ?? "",
  address: settings?.contact?.address ?? "",
});

const shapeFull = (settings: ISiteSettings | null) => ({
  social: shapeSocial(settings),
  contact: shapeContact(settings),
  emailRouting: {
    contact: settings?.emailRouting?.contact ?? "",
    contactName: settings?.emailRouting?.contactName ?? "",
    order: settings?.emailRouting?.order ?? "",
    orderName: settings?.emailRouting?.orderName ?? "",
    account: settings?.emailRouting?.account ?? "",
    accountName: settings?.emailRouting?.accountName ?? "",
    marketing: settings?.emailRouting?.marketing ?? "",
    marketingName: settings?.emailRouting?.marketingName ?? "",
  },
  firstOrderDiscount: {
    enabled: settings?.firstOrderDiscount?.enabled ?? false,
    amount: settings?.firstOrderDiscount?.amount ?? 0,
  },
});

// Public — only what the storefront needs (Footer/Navbar icons, the
// WhatsApp chat button, the homepage's Organization JSON-LD, and now the
// public contact details shown in the navbar/footer/Contact/About pages).
// Email routing is never exposed here.
export const getPublicSiteSettings = async (_req: Request, res: Response) => {
  const settings = await SiteSettings.findOne({ key: "site" }).lean();
  const typed = settings as ISiteSettings | null;
  res.json({ social: shapeSocial(typed), contact: shapeContact(typed) });
};

// Full admin only — includes email routing.
export const getSiteSettings = async (_req: AuthRequest, res: Response) => {
  res.json(shapeFull(await SiteSettings.findOne({ key: "site" })));
};

export const updateSiteSettings = async (req: AuthRequest, res: Response) => {
  validateControllerInput("updateSiteSettings", req);
  const body = req.body as Record<string, unknown>;
  const socialIn = (body.social ?? {}) as Record<string, unknown>;
  const emailIn = (body.emailRouting ?? {}) as Record<string, unknown>;
  const contactIn = (body.contact ?? {}) as Record<string, unknown>;
  const firstOrderIn = (body.firstOrderDiscount ?? {}) as Record<string, unknown>;

  const firstOrderDiscountEnabled = firstOrderIn.enabled === true;
  const firstOrderDiscountAmountRaw = firstOrderIn.amount;
  const firstOrderDiscountAmount =
    typeof firstOrderDiscountAmountRaw === "number" && Number.isFinite(firstOrderDiscountAmountRaw)
      ? Math.max(0, firstOrderDiscountAmountRaw)
      : 0;

  const facebookUrl = text(socialIn.facebookUrl);
  const instagramUrl = text(socialIn.instagramUrl);
  const whatsappRaw = text(socialIn.whatsappNumber);

  if (facebookUrl && !isHttpsUrl(facebookUrl)) {
    return res.status(400).json({ message: "Facebook link must be an https:// address." });
  }
  if (instagramUrl && !isHttpsUrl(instagramUrl)) {
    return res.status(400).json({ message: "Instagram link must be an https:// address." });
  }

  let whatsappNumber = "";
  if (whatsappRaw) {
    const msisdn = toBdMsisdn(whatsappRaw);
    if (!msisdn) return res.status(400).json({ message: "WhatsApp number must be a valid Bangladeshi mobile number." });
    whatsappNumber = msisdn;
  }

  const emails: Partial<Record<"contact" | "order" | "account" | "marketing", string>> = {};
  for (const key of ["contact", "order", "account", "marketing"] as const) {
    const value = text(emailIn[key]);
    if (value && !EMAIL_RE.test(value)) {
      return res.status(400).json({ message: `The ${key} email address isn't valid.` });
    }
    if (value) emails[key] = value.toLowerCase();
  }
  const contactName = text(emailIn.contactName);
  const orderName = text(emailIn.orderName);
  const accountName = text(emailIn.accountName);
  const marketingName = text(emailIn.marketingName);

  const contactPhone = text(contactIn.phone);
  const contactEmail = text(contactIn.email).toLowerCase();
  const contactAddress = text(contactIn.address);
  if (contactEmail && !EMAIL_RE.test(contactEmail)) {
    return res.status(400).json({ message: "The contact email address isn't valid." });
  }

  const current = await SiteSettings.findOne({ key: "site" });

  const unset: Record<string, 1> = {};
  if (!facebookUrl) unset["social.facebookUrl"] = 1;
  if (!instagramUrl) unset["social.instagramUrl"] = 1;
  if (!whatsappNumber) unset["social.whatsappNumber"] = 1;
  if (!emails.contact) unset["emailRouting.contact"] = 1;
  if (!contactName) unset["emailRouting.contactName"] = 1;
  if (!emails.order) unset["emailRouting.order"] = 1;
  if (!orderName) unset["emailRouting.orderName"] = 1;
  if (!emails.account) unset["emailRouting.account"] = 1;
  if (!accountName) unset["emailRouting.accountName"] = 1;
  if (!emails.marketing) unset["emailRouting.marketing"] = 1;
  if (!marketingName) unset["emailRouting.marketingName"] = 1;
  if (!contactPhone) unset["contact.phone"] = 1;
  if (!contactEmail) unset["contact.email"] = 1;
  if (!contactAddress) unset["contact.address"] = 1;

  const updated = await SiteSettings.findOneAndUpdate(
    { key: "site" },
    {
      $set: {
        ...(facebookUrl ? { "social.facebookUrl": facebookUrl } : {}),
        ...(instagramUrl ? { "social.instagramUrl": instagramUrl } : {}),
        ...(whatsappNumber ? { "social.whatsappNumber": whatsappNumber } : {}),
        ...(emails.contact ? { "emailRouting.contact": emails.contact } : {}),
        ...(contactName ? { "emailRouting.contactName": contactName } : {}),
        ...(emails.order ? { "emailRouting.order": emails.order } : {}),
        ...(orderName ? { "emailRouting.orderName": orderName } : {}),
        ...(emails.account ? { "emailRouting.account": emails.account } : {}),
        ...(accountName ? { "emailRouting.accountName": accountName } : {}),
        ...(emails.marketing ? { "emailRouting.marketing": emails.marketing } : {}),
        ...(marketingName ? { "emailRouting.marketingName": marketingName } : {}),
        ...(contactPhone ? { "contact.phone": contactPhone } : {}),
        ...(contactEmail ? { "contact.email": contactEmail } : {}),
        ...(contactAddress ? { "contact.address": contactAddress } : {}),
        "firstOrderDiscount.enabled": firstOrderDiscountEnabled,
        "firstOrderDiscount.amount": firstOrderDiscountAmount,
      },
      ...(Object.keys(unset).length ? { $unset: unset } : {}),
    },
    { upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true }
  );
  if (!updated) throw new Error("Site settings update did not complete");

  await recordAuditEvent({
    actorId: req.userId!,
    action: current ? "updated" : "created",
    entityType: "settings",
    entityId: updated.id,
    entityName: "Site settings",
    before: current?.toObject(),
    after: updated.toObject(),
  });

  res.json(shapeFull(updated));
};
