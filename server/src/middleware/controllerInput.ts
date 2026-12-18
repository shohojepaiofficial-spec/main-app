import type { Request } from "express";
import { z } from "zod";
import { assertSafeInput, productInput } from "./requestValidation";
import { cartItems, objectId, checkoutSchema, parseInput } from "../utils/checkoutValidation";
import { returnInputs } from "../utils/returnValidation";
import { notificationInputs } from "../utils/notificationValidation";
import { pathaoRefSchema } from "../utils/pathaoAddress";

const fields: Record<string, string> = {
  register: "name email password", login: "email password", updateProfile: "name phone",
  changePassword: "currentPassword newPassword", updateDeliveryLocation: "zila upazila addressLine pathao",
  updateMarketingOptIn: "email sms", oauthSync: "name email provider providerId image",
  verifyEmail: "token", unsubscribeFromMarketing: "uid token", forgotPassword: "email", resetPassword: "token password", refreshSession: "refreshToken",
  setupTwoFactor: "", replaceTwoFactor: "code", confirmTwoFactor: "code", confirmTwoFactorReplacement: "code",
  disableTwoFactor: "code", verifyTwoFactorLogin: "tempToken code remember",
  createSharedCart: "items shippingAddress promoCode", payForSharedCart: "", getDeliveryQuote: "items zila upazila pathao",
  uploadGalleryImages: "tags", listGalleryImages: "", updateGalleryImageTags: "tags", deleteGalleryImage: "", createGalleryShare: "imageIds allowDownload", getGalleryShare: "",
  updateOrderStatus: "status", bulkUpdateStatus: "ids status",
  updateCourierInfo: "provider courierName consignmentId trackingStatus note confirmMismatch", removeCourierBooking: "", bookPathaoOrder: "cityId zoneId areaId weightKg description specialInstruction",
  createAd: "title sourceType productId promoCode caption link platforms productImages", updateAd: "title sourceType productId promoCode caption link platforms productImages", publishAd: "platforms",
  createCampaign: "title sourceType productId promoCode channels emailSubject emailBody smsMessage",
  createBanner: "eyebrow accentColor title subtitle primaryCta secondaryCta promoCodeId isActive",
  updateBanner: "eyebrow accentColor title subtitle primaryCta secondaryCta promoCodeId isActive", reorderBanner: "direction",
  createPromoCode: "code discountType value scope productIds isActive expiresAt showOnSite maxUses maxUsesPerCustomer", updatePromoCode: "code discountType value scope productIds isActive expiresAt showOnSite maxUses maxUsesPerCustomer",
  validatePromoCode: "code productId", trackEvent: "type path productId sessionId referrer",
  submitReview: "rating comment", replyToReview: "text", updateReviewReply: "text",
  updateUserAccess: "role permissions", updateTranslation: "bn", moveBanner: "direction",
  updateSitePopup: "isActive title message buttonLabel buttonHref removeImage",
  createCategory: "name nameBn isActive", updateCategory: "name nameBn removeImage isActive", moveCategory: "direction",
  createStoreLocation: "name address phone mapUrl", updateStoreLocation: "name address phone mapUrl removeImages isActive", moveStoreLocation: "direction",
  createFaq: "question questionBn answer answerBn", updateFaq: "question questionBn answer answerBn isActive", moveFaq: "direction",
  updateLegalPage: "title blocks", resetLegalPage: "",
  submitContactMessage: "name email subject message", markMessageRead: "isRead", replyToMessage: "text",
  createAdminNote: "title content", updateAdminNote: "title content removeImages",
  addOrderNote: "text", getProductNotes: "", addProductNote: "text",
  updateOrderDiscount: "amount waiveDelivery reason",
};
const numeric = new Set(["rating", "value", "cityId", "zoneId", "areaId", "weightKg", "amount"]);
const booleans = new Set(["isRead", "sms", "confirmMismatch", "showOnSite", "allowDownload", "waiveDelivery", "remember"]);
const strings = z.string().max(32_768);

// Shape only — legalPageController#normalizeBlocks still enforces which
// fields are actually required per block type and the href/url safety rule.
const legalBlockInput = z
  .object({
    type: z.enum(["text", "image", "button"]),
    text: z.string().max(5_000).optional(),
    url: z.string().max(500).optional(),
    alt: z.string().max(200).optional(),
    label: z.string().max(80).optional(),
    href: z.string().max(500).optional(),
  })
  .strict();

const siteSettingsInput = z.object({
  social: z.object({
    facebookUrl: z.string().max(300).optional(),
    instagramUrl: z.string().max(300).optional(),
    whatsappNumber: z.string().max(20).optional(),
  }).strict().optional(),
  emailRouting: z.object({
    contact: z.string().max(200).optional(),
    contactName: z.string().max(100).optional(),
    order: z.string().max(200).optional(),
    orderName: z.string().max(100).optional(),
    account: z.string().max(200).optional(),
    accountName: z.string().max(100).optional(),
    marketing: z.string().max(200).optional(),
    marketingName: z.string().max(100).optional(),
  }).strict().optional(),
  contact: z.object({
    phone: z.string().max(20).optional(),
    email: z.string().max(200).optional(),
    address: z.string().max(300).optional(),
  }).strict().optional(),
  firstOrderDiscount: z.object({
    enabled: z.boolean().optional(),
    amount: z.number().finite().min(0).max(1_000_000).optional(),
  }).strict().optional(),
}).strict();

export function validateControllerInput(name: string, req: Request) {
  for (const [key, value] of Object.entries(req.params ?? {})) {
    if (["id", "reviewId", "productId", "imageId", "noteId"].includes(key)) parseInput(objectId, value);
    else if (typeof value !== "string" || value.length > 200) throw Object.assign(new Error("Invalid route parameter"), { status: 400 });
  }
  assertSafeInput(req.body);
  if (["createProduct", "updateProduct"].includes(name)) { productInput(req.body); return; }
  if (name === "createOrder" || name === "adminCreateOrder") { parseInput(checkoutSchema, req.body); return; }
  if (name === "updateSiteSettings") { parseInput(siteSettingsInput, req.body); return; }
  if (name in notificationInputs) { parseInput(notificationInputs[name], req.body ?? {}); return; }
  if (name in returnInputs) {
    if (!["GET", "HEAD"].includes(req.method ?? "GET")) parseInput(returnInputs[name], req.body ?? {});
    return;
  }
  if (!(name in fields)) {
    if (req.body !== undefined && !["GET", "HEAD"].includes(req.method ?? "GET")) parseInput(z.object({}).strict(), req.body);
    return;
  }
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const field of fields[name].split(" ").filter(Boolean)) {
    let schema: z.ZodTypeAny = strings;
    if (numeric.has(field)) schema = z.number().finite().min(0).max(10_000_000);
    if (field === "rating") schema = z.number().int().min(1).max(5);
    if (field === "direction") schema = z.enum(["up", "down"]);
    if (field === "role") schema = z.enum(["user", "admin", "coadmin"]);
    if (field === "status") schema = z.enum(["pending", "paid", "shipped", "delivered", "cancelled"]);
    if (booleans.has(field) || name === "updateMarketingOptIn") schema = z.boolean();
    if (field === "isActive") schema = z.union([z.boolean(), z.enum(["true", "false"])]);
    if (field === "items") schema = cartItems;
    if (field === "shippingAddress") schema = checkoutSchema.shape.shippingAddress;
    if (field === "pathao") schema = pathaoRefSchema;
    if (field === "provider" && name === "updateCourierInfo") schema = z.enum(["pathao", "other"]);
    if (field === "ids" || field === "imageIds") schema = z.array(objectId).min(1).max(100);
    if (field === "removeImages") schema = z.union([z.string().max(500), z.array(z.string().max(500)).max(30)]);
    if (field === "mapUrl" || field === "phone") schema = z.string().max(500);
    if (field === "reason" && name === "updateOrderDiscount") schema = z.string().max(300);
    if (field === "blocks") schema = z.array(legalBlockInput).min(1).max(50);
    // Comma-separated on the multipart upload (uploadGalleryImages), an
    // array on the JSON tag-edit endpoint (updateGalleryImageTags) — same
    // body key, two call sites, so both shapes are accepted here.
    if (field === "tags") schema = z.union([z.string().max(500), z.array(z.string().max(40)).max(30)]);
    if (field === "permissions" || field === "channels") schema = z.array(z.string().max(100)).max(30);
    if (field === "platforms") schema = z.union([z.array(z.string().max(100)).max(10), z.string().max(500)]);
    if (field === "expiresAt") schema = z.string().datetime().nullable();
    if (field === "maxUses" || field === "maxUsesPerCustomer") schema = z.number().int().min(1).max(1_000_000).nullable();
    if (["productId", "promoCodeId"].includes(field)) schema = z.union([objectId, z.literal("")]);
    if (field === "productIds") schema = z.array(objectId).max(100);
    shape[field] = schema.optional();
  }
  parseInput(z.object(shape).strict(), req.body ?? {});
}
