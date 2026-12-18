// Delegable coadmin permissions. Admins implicitly hold every permission;
// plain users hold none. Keep in sync with server/src/utils/permissions.ts.
export const ALL_PERMISSIONS = [
  "products:manage",
  "orders:manage",
  "orders:discount",
  "banners:manage",
  "promotions:manage",
  "analytics:manage",
  "ads:manage",
  "marketing:manage",
  "messages:manage",
  "reviews:manage",
  "translations:manage",
  "locations:manage",
  "faq:manage",
  "pages:manage",
  "notes:manage",
] as const;
export type Permission = (typeof ALL_PERMISSIONS)[number];

export const PERMISSION_LABELS: Record<Permission, string> = {
  "products:manage": "Manage products",
  "orders:manage": "Manage orders",
  "orders:discount": "Apply order discounts",
  "banners:manage": "Manage banners",
  "promotions:manage": "Manage promo codes",
  "analytics:manage": "View analytics",
  "ads:manage": "Manage social media ads",
  "marketing:manage": "Send email/SMS campaigns",
  "messages:manage": "Read contact messages",
  "reviews:manage": "Moderate product reviews",
  "translations:manage": "Edit Bangla translations",
  "locations:manage": "Manage store locations",
  "faq:manage": "Manage FAQs",
  "pages:manage": "Manage legal pages",
  "notes:manage": "Manage dashboard notes",
};

export type UserRole = "user" | "coadmin" | "admin";
export type AuthProvider = "local" | "google";

export interface DeliveryLocation {
  // Zila (district) and Upazila (sub-district) are picked from a fixed list
  // (lib/bangladeshGeo.ts) via cascading selects — only the final
  // destination detail (house/road/area) is free text. See lib/delivery.ts
  // for how "inside/outside the store's city" gets derived from `zila`.
  zila: string;
  upazila: string;
  addressLine: string;
  // Pathao's location for it, when picked from Pathao's lists at checkout.
  pathao?: PathaoAddress;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  permissions?: Permission[];
  // Only OAuth ("google") accounts have no password to change — see
  // views/SettingsView.tsx.
  provider?: AuthProvider;
  image?: string | null;
  // Prefills the checkout form's contact field once set — see SettingsView.
  phone?: string;
  deliveryLocation?: DeliveryLocation;
  // OAuth accounts are always true (Google already verified the address); a
  // local signup starts false until they click the emailed link — see
  // views/EmailVerificationBanner.tsx.
  isEmailVerified?: boolean;
  // Opt-in only (never on by default) — whether promotional campaigns may
  // reach this account by email/SMS. `sms` is meaningless without `phone`
  // set. See views/EmailVerificationBanner.tsx's sibling, the Settings
  // "Promotions" section, and the checkout page's SMS checkbox.
  marketingOptIn?: MarketingOptIn;
  // Only admin/co-admin accounts can turn this on — see SettingsView's
  // "Two-step verification" section.
  twoFactorEnabled?: boolean;
}

export interface MarketingOptIn {
  email: boolean;
  sms: boolean;
}

export interface ManagedUser extends User {
  provider: AuthProvider;
  createdAt: string;
}

export interface Product {
  _id: string;
  name: string;
  description: string;
  price: number;
  stock: number;
  category: string;
  images: string[];
  // Flat, admin-set per product — not computed from any courier's rates.
  deliveryFeeInsideCity: number;
  deliveryFeeOutsideCity: number;
  // Admin-picked for the homepage's "Featured" section — not computed.
  isFeatured: boolean;
  // Staged/hidden toggle — off keeps the product saved to the dashboard but
  // hidden from the public shop/product-detail routes. Defaults true on an
  // older API response. See server/src/models/Product.ts.
  isActive?: boolean;
  // Used only to size a live Pathao delivery quote at checkout — never
  // shown to the customer.
  weightKg: number;
  // Empty (or absent, on an older API response) for a simple product. When
  // there are variants, `price` above is the lowest variant price ("from
  // ৳X") and `stock` the total across variants — the real per-combination
  // numbers live on each variant. See server/src/models/Product.ts.
  options?: ProductOption[];
  variants?: ProductVariant[];
  // Absent on an older API response. See ProductPreorder.
  preorder?: ProductPreorder;
  // Lower shows first on the shop page and the homepage's Featured section;
  // ties fall back to newest-first. Defaults to 0 (absent on an older API
  // response) — a plain priority number, not up/down-arrow reordering, since
  // the catalog is paginated/filtered/searched.
  displayOrder?: number;
  createdAt: string;
}

// Selling before the stock arrives. While `enabled`, every variant sells as
// a pre-order regardless of stock, and the customer's discount depends on
// how they pay. See server/src/models/Product.ts's IProductPreorder.
export interface ProductPreorder {
  enabled: boolean;
  shipDate?: string;
  // Most units it will take; absent = no cap.
  limit?: number;
  // Units already promised to pre-orders — moved only by orders.
  reserved: number;
  codDiscountPercent: number;
  onlineDiscountPercent: number;
}

// One axis a customer picks from — "Size": S/M/L. Order is display order.
export interface ProductOption {
  name: string;
  values: string[];
}

export interface VariantSelection {
  name: string;
  value: string;
}

// One buyable combination ("Black / L") with its own price and stock.
export interface ProductVariant {
  _id: string;
  selections: VariantSelection[];
  price: number;
  stock: number;
  sku?: string;
  // One of the product's own `images`.
  image?: string;
  // Admin-only shipping weight override — see Product.weightKg.
  weightKg?: number;
}

// Public counts for the homepage's stats section (GET /api/stats) — never money.
export interface StoreStats {
  productCount: number;
  categoryCount: number;
  reviewCount: number;
  averageRating: number | null;
  deliveredOrderCount: number;
  districtCount: number;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  totalPages: number;
}

// A category as the storefront sees it: only ones with at least one product.
export interface ProductCategory {
  category: string;
  count: number;
  nameBn?: string;
  image?: string;
}

// A category as staff manage it at /admin/categories, including ones with
// no products yet (those stay hidden from the storefront).
export interface ManagedCategory {
  id: string;
  name: string;
  nameBn: string;
  image?: string;
  order: number;
  isActive: boolean;
  productCount: number;
}

// A physical store location, shown on the storefront's "Our Stores" page and
// managed at /admin/store-locations.
export interface StoreLocation {
  id: string;
  name: string;
  address: string;
  phone?: string;
  mapUrl?: string;
  images: string[];
  order: number;
  isActive: boolean;
}

// A single FAQ entry shown on the homepage and managed at /admin/faqs.
// /admin/notes — the admin's own scratchpad, unrelated to orders.
export interface AdminNote {
  _id: string;
  title: string;
  content: string;
  images: string[];
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface Faq {
  id: string;
  question: string;
  questionBn?: string;
  answer: string;
  answerBn?: string;
  order: number;
  isActive: boolean;
}

// A storefront policy page (Shipping & Delivery, Returns & Exchanges,
// Privacy Policy, Terms of Service), managed at /admin/legal-pages. A fixed
// set of four slugs — no add/delete/reorder like Faq.
export const LEGAL_PAGE_SLUGS = ["about", "shipping", "returns", "privacy", "terms"] as const;
export type LegalPageSlug = (typeof LEGAL_PAGE_SLUGS)[number];

// A page's content is an ordered list of blocks — not just one free-text
// field — so a page can mix paragraphs with an image or a CTA button.
export type LegalBlockType = "text" | "image" | "button";
export interface LegalBlock {
  type: LegalBlockType;
  text?: string; // text block
  url?: string; // image block (an uploaded image's URL)
  alt?: string; // image block
  label?: string; // button block
  href?: string; // button block
}

// The lightweight shape used by /admin/legal-pages' index list — no block
// content, so loading it never has to pull in every page's images at once.
export interface LegalPageSummary {
  slug: LegalPageSlug;
  title: string;
  isCustomized?: boolean;
  updatedAt?: string;
}

export interface LegalPage {
  slug: LegalPageSlug;
  title: string;
  blocks: LegalBlock[];
  // Present only from the staff-only edit endpoint — true once an admin has
  // saved their own content for this page, false while it's still showing
  // the site's built-in default copy.
  isCustomized?: boolean;
  updatedAt?: string;
}

export interface Review {
  _id: string;
  product: string;
  user: string;
  userName: string;
  rating: number;
  comment: string;
  isVerifiedPurchase: boolean;
  // The store's one public response — shown as "Response from <store>",
  // never as the individual admin (the public API doesn't even send who).
  reply?: ReviewReply;
  createdAt: string;
}

export interface ReviewReply {
  text: string;
  repliedAt: string;
  // Admin API only.
  repliedByName?: string;
}

// A review as the admin Reviews page sees it — across every product, so it
// carries which product it's about (null if that product was deleted).
export interface AdminReview extends Omit<Review, "product"> {
  product: { _id: string; name: string; images: string[] } | null;
}

export type ReviewReplyStatus = "unreplied" | "replied" | "all";

export interface AdminReviewList extends Paginated<AdminReview> {
  unrepliedCount: number;
}

export interface ReviewList extends Paginated<Review> {
  average: number | null;
}

export type OrderStatus = "pending" | "paid" | "shipped" | "delivered" | "cancelled";

// "bkash" only actually charges anyone once the server's BKASH_* env vars
// are set — see server's orderController/integrations/bkash.ts.
export type PaymentMethod = "cod" | "bkash";

export interface OrderItem {
  // Populated (name/images/delivery fees) by GET /orders/my — null if the
  // product was since deleted, since a populate on a dangling ref resolves
  // to null.
  product: {
    _id: string;
    name: string;
    images: string[];
    deliveryFeeInsideCity: number;
    deliveryFeeOutsideCity: number;
  } | null;
  quantity: number;
  price: number;
  // Present for a product with variants — a snapshot taken at purchase, so
  // it still reads "Black / L" even if that variant was later changed.
  variant?: string;
  variantLabel?: string;
  selections?: VariantSelection[];
  sku?: string;
  // Bought while the product was on pre-order.
  isPreorder?: boolean;
}

// A lean product shape — what "reviewable products" and similar
// dashboard-only lists need, not the full Product.
export interface ProductSummary {
  _id: string;
  name: string;
  images: string[];
}

export interface ShippingDetails {
  fullName: string;
  phone: string;
  // Mainly for manual (staff-entered) orders — the buyer has no account and
  // so no email on file otherwise.
  email?: string;
  zila: string;
  upazila: string;
  addressLine: string;
  pathao?: PathaoAddress;
}

// What the browser sends: Pathao ids only (the server looks up the names).
export interface PathaoRef {
  cityId: number;
  zoneId: number;
  areaId?: number;
}

// An address in Pathao's own terms (server models/PathaoAddress.ts).
export interface PathaoAddress extends PathaoRef {
  cityName: string;
  zoneName: string;
  areaName?: string;
}

export type ShippingDetailsInput = Omit<ShippingDetails, "pathao"> & { pathao?: PathaoRef };

// "manual" = an admin entered this on a phone/walk-in customer's behalf
// (see AdminOrdersView's "New order") — see server's Order model.
export type OrderSource = "online" | "manual";

export interface Order {
  _id: string;
  items: OrderItem[];
  itemsTotal: number;
  deliveryFee: number;
  promoCode?: string;
  discount: number;
  // Absent on orders placed before pre-orders existed.
  preorderDiscount?: number;
  // Flat amount off a customer's first order, applied automatically — see
  // SiteSettings.firstOrderDiscount. Absent on orders placed before it existed.
  firstOrderDiscount?: number;
  // An ad-hoc discount/waiver a permitted staff member applied to this one
  // order (orders:discount) — see OrderDiscountField.
  adminDiscount?: number;
  adminDiscountReason?: string;
  deliveryFeeWaived?: boolean;
  isPreorder?: boolean;
  expectedShipDate?: string;
  totalAmount: number;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  // Only present on admin-fetched orders (getAllOrders/getOrderById) —
  // absent (or a raw id string) on the customer's own getMyOrders response,
  // which doesn't need it and doesn't populate it.
  source?: OrderSource;
  user?: { name: string; email: string } | null;
  shippingAddress: ShippingDetails;
  createdAt: string;
  // Only present in createOrder's response for a freshly-created "bkash"
  // order — where to send the browser to actually pay. Never stored, never
  // present on an order read back later (getMyOrders/getOrderById/etc).
  bkashRedirectUrl?: string;
  paymentReviewRequired?: boolean;
  // Set when the order first reached "delivered"; starts the return window.
  deliveredAt?: string;
  // When the order entered each status, oldest first (see
  // lib/orderTimeline.ts). Absent or empty on orders placed before it existed.
  // `byName` (staff-fetched orders only) is who made the change.
  statusHistory?: { status: OrderStatus; at: string; byName?: string }[];
  // Admin-only fields — absent from the customer's own getMyOrders response.
  // Oldest first; a new comment is always appended last.
  internalNoteComments?: { text: string; at: string; byName?: string }[];
  // "other": another courier, typed in by hand (name in courierName).
  courierProvider?: "pathao" | "other";
  courierName?: string;
  courierConsignmentId?: string;
  // Booked on Pathao's own site; waiting for Pathao's first update to
  // fill in the consignment number.
  courierAwaitingSince?: string;
  // Pathao confirmed the consignment number exists.
  courierVerifiedAt?: string;
  courierTrackingStatus?: string;
  courierNote?: string;
  courierBookedAt?: string;
  courierDeliveryFee?: number;
  courierCheckedAt?: string;
  // Set when this order was cancelled while it still had an active courier
  // booking — cancelling an order never touches the courier booking itself,
  // so this flags it for staff to cancel by hand. Cleared once they remove
  // the booking.
  courierCancellationNeeded?: boolean;
  // Every courier status, oldest first (staff only).
  courierEvents?: { status: string; at: string; source: "pathao" | "manual"; kind: "booked" | "refresh" | "manual" | "webhook"; byName?: string }[];
}

// GET /orders/:id/customer-history (staff) — the customer's record with
// us, matched by account and shipping phone. See server utils/customerHistory.ts.
export interface CustomerHistory {
  totalOrders: number;
  delivered: number;
  cancelled: number;
  open: number;
  returns: number;
  totalSpent: number;
  firstOrderAt: string | null;
  lastOrderAt: string | null;
  risk: "new" | "ok" | "watch";
  orders: { _id: string; status: OrderStatus; totalAmount: number; createdAt: string; itemCount: number; isCurrent: boolean }[];
}

// FraudBD's cross-courier history for one phone number (server's
// integrations/fraudbd.ts) — pooled across merchants, so it can flag a
// customer this store has never ordered from before, unlike CustomerHistory
// above (this store's own orders only).
export interface FraudBdCourierSummary {
  data_type?: "rating" | "delivery";
  customer_rating?: string;
  risk_level?: string;
  message?: string;
  total?: number;
  success?: number;
  cancel?: number;
}
export interface FraudBdResult {
  summaries: Record<string, FraudBdCourierSummary>;
  total: number;
  success: number;
  cancel: number;
  successRate: number;
  cancelRate: number;
}
export type FraudCheck =
  | { configured: false }
  | { configured: true; live: boolean; result: FraudBdResult }
  | { configured: true; live: boolean; message: string };

// A Pathao city/zone/area — id + display name, nothing else (see
// server's integrations/pathao.ts).
export interface PathaoLocation {
  id: number;
  name: string;
}

// GET /orders/delivery-quote's response — the flat per-product fee unless a
// live Pathao price came back for this address, in which case `source` says
// so. See services/orderService.ts#getDeliveryQuote.
export interface DeliveryQuote {
  deliveryFee: number;
  source: "pathao" | "flat";
}

// Quick-glance admin dashboard numbers — see server's
// orderController#getOrderStats/productController#getProductStats. Kept
// separate from AnalyticsOverview (which needs analytics:manage) so an
// orders-only or products-only coadmin still gets a useful home screen.
export interface SmsBalance {
  configured: boolean;
  balance: number | null;
}

// Remaining Railway (hosting) credit — full admin only, see
// server's railwayController#getUsage. Amounts are USD.
export interface RailwayUsage {
  planName: string | null;
  currentUsage: number;
  creditBalance: number;
  remainingUsageCreditBalance: number;
  usageLimit: { softLimit: number | null; hardLimit: number | null; isOverLimit: boolean } | null;
  billingPeriod: { start: string; end: string } | null;
}

export interface RailwayUsageResponse {
  configured: boolean;
  usage: RailwayUsage | null;
}

// MongoDB storage in use — full admin only, see server's
// dbStatsController#getDbUsage. Bytes.
export interface DbUsage {
  dataSize: number;
  storageSize: number;
  indexSize: number;
  totalSize: number;
}

export interface OrderStats {
  pendingCount: number;
  totalOrders: number;
  totalRevenue: number;
}

export interface ProductStats {
  totalProducts: number;
  lowStockCount: number;
  // One row per low item: the product, or each of its low variants.
  lowStockProducts: { _id: string; name: string; variantId?: string; variantLabel?: string; stock: number }[];
}

// One line of a product's stock ledger (WORK-09) — see server's
// models/StockMovement.ts. `actor` is set for staff edits only.
export type StockMovementReason = "sale" | "cancellation" | "return" | "adjustment";

export interface StockMovement {
  _id: string;
  product: string;
  variant?: string;
  variantLabel?: string;
  change: number;
  reason: StockMovementReason;
  order?: string;
  returnRequest?: string;
  actor?: { _id: string; name: string } | null;
  createdAt: string;
}

// Staff-only comments on a product (never shown to the customer) — a quick
// place to keep answers to common questions so any admin/co-admin can
// copy-paste one back to a customer. See server/src/models/Product.ts.
export interface ProductNoteComment {
  _id: string;
  text: string;
  at: string;
  byName?: string;
}

export interface ContactMessage {
  _id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  isRead: boolean;
  // Sent from /admin/messages via the server — oldest first, a new reply is
  // always appended last. The dashboard's own record, not a mirror of the
  // real mailbox's Sent folder.
  replies: { text: string; at: string; byName: string }[];
  createdAt: string;
}

export interface DecodedToken {
  id: string;
  role: UserRole;
  exp: number;
  iat: number;
}

export interface CartItem {
  productId: string;
  // For a product with variants — two sizes of the same hoodie are two
  // separate cart lines (see controllers/useCartStore.ts's cartLineKey).
  variantId?: string;
  variantLabel?: string;
  name: string;
  price: number;
  image?: string;
  quantity: number;
  // Captured at add-to-cart time, same as price/name/image — checkout sums
  // one flat fee per distinct product (the tier depends on the shipping
  // zila chosen at checkout, not stored here).
  deliveryFeeInsideCity: number;
  deliveryFeeOutsideCity: number;
  // Set when the product was on pre-order at add-to-cart time — same
  // client-cached trust model as price: only for showing the discount
  // preview, the server recomputes it from the product.
  preorder?: CartPreorder;
}

export interface CartPreorder {
  shipDate?: string;
  codDiscountPercent: number;
  onlineDiscountPercent: number;
}

// One cart line as sent to the API — never a price; the server looks that
// up itself. variantId is required for a product with variants.
export interface OrderLineInput {
  productId: string;
  variantId?: string;
  quantity: number;
}

export interface SharedCartItem {
  productId: string;
  variantId?: string;
  variantLabel?: string;
  name: string;
  image?: string;
  price: number;
  quantity: number;
  deliveryFeeInsideCity: number;
  deliveryFeeOutsideCity: number;
  preorder?: CartPreorder;
}

export interface SharedCart {
  // The signed link (`/pay/<link>`), never a bare id — see the server's
  // utils/paymentLinks.ts.
  link: string;
  items: SharedCartItem[];
  createdByName: string;
  isFulfilled: boolean;
  isPaymentPending: boolean;
  // Only the name and area of where it goes (the link is public). Null for a
  // link made before links carried an address: it can't be paid.
  deliverTo: { fullName: string; area: string } | null;
  // What bKash will charge; null if the cart can't be bought any more.
  totals: { itemsTotal: number; deliveryFee: number; discount: number; totalAmount: number } | null;
  bkashAvailable: boolean;
}

export type Locale = "en" | "bn";

// One row per translatable storefront string — see server's Translation
// model and views/AdminTranslationsView.tsx.
export interface Translation {
  _id: string;
  key: string;
  en: string;
  bn: string;
  updatedAt: string;
}

export type AuthModalMode = "login" | "signup" | "forgot" | "twoFactor";

export interface CtaLink {
  label: string;
  href: string;
}

export interface HeroSlide {
  id: string;
  image: string;
  eyebrow: string;
  accentColor: string;
  title: string;
  subtitle: string;
  primaryCta: CtaLink;
  secondaryCta?: CtaLink;
  // Only present when a linked promo code exists AND is still live — a
  // banner can point at a discount without one (e.g. a plain "New Arrivals"
  // slide), see server's getBanners.
  promo?: AppliedPromo;
}

// The admin's view of a banner: everything HeroSlide has, plus the fields
// only the dashboard needs (slide order, published/hidden, the raw linked
// promo code id for preselecting the form's dropdown). The public landing
// page only ever sees active banners shaped as plain HeroSlides — see
// services/bannerService.ts#getPublicBanners.
export interface ManagedBanner extends HeroSlide {
  order: number;
  isActive: boolean;
  promoCodeId?: string;
}

export type DiscountType = "percentage" | "flat";
export type PromoScope = "all" | "product";

export interface PromoCode {
  id: string;
  code: string;
  discountType: DiscountType;
  value: number;
  scope: PromoScope;
  // The first product only, for callers that just need one representative
  // product to link to (ad/campaign deep links). `products` below has the
  // full set — use that for anything that needs every product a "product"
  // scope promo covers (the edit form, the admin list's display).
  productId?: string;
  products?: { id: string; name: string }[];
  isActive: boolean;
  expiresAt?: string | null;
  // Listed in the public announcement strip / product badges only when true.
  showOnSite: boolean;
  maxUses: number | null;
  maxUsesPerCustomer: number | null;
  usedCount: number;
  createdAt: string;
}

// What validating a code against the API hands back — just enough for the
// client to compute the discount itself against its own cart state.
export interface AppliedPromo {
  code: string;
  discountType: DiscountType;
  value: number;
  scope: PromoScope;
  productIds?: string[];
}

export type AnalyticsEventType = "page_view" | "product_click";

// Scopes orders/traffic/product-click data on the analytics dashboard —
// product/user totals stay "as of now" regardless of range. See server's
// utils/analyticsRange.ts.
export type AnalyticsRangePreset = "today" | "7d" | "30d" | "all";

export interface AnalyticsOverview {
  // The range actually applied server-side (falls back to "30d" if omitted
  // or invalid) — `from`/`to` are what "today"/"7d"/etc. resolved to, so the
  // dashboard can show the real window instead of just the preset's name.
  range: { preset: AnalyticsRangePreset; from: string | null; to: string };
  products: {
    total: number;
    totalStock: number;
    lowStockCount: number;
    byCategory: { category: string; count: number }[];
  };
  users: {
    total: number;
    byRole: { role: string; count: number }[];
    byProvider: { provider: string; count: number }[];
  };
  orders: {
    total: number;
    byStatus: { status: string; count: number }[];
    revenue: number;
  };
  traffic: {
    totalPageViews: number;
    uniqueVisitors: number;
    topRoutes: { path: string; count: number }[];
    // Each visitor session counted once, by whichever referrer their first
    // page view carried — "Facebook", "WhatsApp", etc., or "Direct / App" /
    // "Other websites" for anything else. See server's utils/referrer.ts.
    bySource: { source: string; count: number }[];
    // Always the last 30 days regardless of `range` — see server's
    // analyticsController.ts#getAnalyticsOverview.
    dailyVisitors: { date: string; uniqueVisitors: number; pageViews: number }[];
  };
  productClicks: {
    total: number;
    top: { productId: string; name: string; count: number }[];
  };
}

// What an ad's content was generated from — purely a badge in the admin
// list, doesn't change how publishing works. See views/AdminAdFormModal.tsx.
export type AdSourceType = "product" | "promotion" | "custom";

export type AdPlatform = "facebook" | "instagram";

// "not_connected" = that platform's API keys aren't set on the server yet —
// distinct from "failed" (keys are there, the API call itself was rejected)
// so the list can tell "you haven't set this up" apart from "something's
// wrong". See server's utils/... integrations/meta.ts.
export type AdPlatformStatus = "pending" | "posted" | "failed" | "not_connected";

export interface AdPlatformResult {
  platform: AdPlatform;
  status: AdPlatformStatus;
  postedAt?: string;
  externalPostId?: string;
  errorMessage?: string;
}

export interface Ad {
  _id: string;
  title: string;
  sourceType: AdSourceType;
  product?: { _id: string; name: string } | null;
  promoCode?: { _id: string; code: string } | null;
  caption: string;
  images: string[];
  link?: string;
  platforms: AdPlatform[];
  results: AdPlatformResult[];
  createdAt: string;
}

// What a campaign's content was generated from — same idea as AdSourceType.
export type CampaignSourceType = "product" | "promotion" | "custom";
export type CampaignChannel = "email" | "sms";

export interface CampaignRecipientResult {
  user: string;
  name: string;
  channel: CampaignChannel;
  status: "sent" | "failed";
  error?: string;
}

export interface Campaign {
  _id: string;
  title: string;
  sourceType: CampaignSourceType;
  product?: { _id: string; name: string } | null;
  promoCode?: { _id: string; code: string } | null;
  channels: CampaignChannel[];
  emailSubject?: string;
  emailBody?: string;
  smsMessage?: string;
  // Snapshotted at send time, not live — see server's campaignController.
  stats: { recipientCount: number; sentCount: number; failedCount: number };
  recipients: CampaignRecipientResult[];
  createdAt: string;
}

export interface CampaignAudiencePreview {
  emailCount: number;
  smsCount: number;
  smsConfigured: boolean;
}

// Admin change history (GET /api/audit-logs, full admin only).
export const AUDIT_ENTITY_TYPES = [
  "product", "banner", "order", "user", "promo", "ad", "campaign",
  "message", "review", "translation", "analytics", "account", "return", "category", "popup", "settings", "storeLocation", "faq", "legalPage",
] as const;
export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number];

export const AUDIT_ACTIONS = [
  "created", "updated", "deleted", "reordered", "published", "sent", "booked", "reset",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export interface AuditChange {
  field: string;
  before?: unknown;
  after?: unknown;
}

export interface AuditEntry {
  _id: string;
  actorId: string;
  actorName: string;
  actorRole: "admin" | "coadmin";
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: string;
  entityName: string;
  changes: AuditChange[];
  createdAt: string;
}

// Site Settings (GET /api/settings, admin GET /api/settings/admin, PUT
// /api/settings, full admin only) — social links shown on the storefront
// and which mailbox each kind of email sends/arrives at. See
// docs/ARCHITECTURE.md's "Site settings" section.
export interface SiteSocialLinks {
  facebookUrl: string;
  instagramUrl: string;
  // "8801XXXXXXXXX" digits-only, same convention as WHATSAPP_NUMBER.
  whatsappNumber: string;
}

// Four independent sending identities (2026-12-06) — see
// server/src/models/SiteSettings.ts. `contact` doubles as both the
// contact-form notify destination and the dashboard reply identity.
export interface SiteEmailRouting {
  contact: string;
  contactName: string;
  order: string;
  orderName: string;
  account: string;
  accountName: string;
  marketing: string;
  marketingName: string;
}

// Public contact details shown in the navbar top bar, footer, and the
// Contact/About pages — a blank field means the admin hasn't set it in Site
// Settings yet, and every consumer hides that element rather than showing a
// placeholder (see siteSettingsService.ts#getContactInfo).
export interface SiteContactInfo {
  phone: string;
  email: string;
  address: string;
}

// A flat amount off a customer's very first order (by account or shipping
// phone), applied automatically at checkout when enabled — stacks on top of
// any promo code or pre-order discount. See server's computeOrderTotals.
export interface SiteFirstOrderDiscount {
  enabled: boolean;
  amount: number;
}

export interface SiteSettings {
  social: SiteSocialLinks;
  emailRouting: SiteEmailRouting;
  contact: SiteContactInfo;
  firstOrderDiscount: SiteFirstOrderDiscount;
}

export interface AuditActor {
  id: string;
  name: string;
  role: "admin" | "coadmin";
}

// --- Returns, exchanges & refunds (WORK-08) — see server's ReturnRequest ---

export const RETURN_REASONS = [
  "damaged", "wrong_item", "size_fit", "not_as_described", "changed_mind", "other",
] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];
export type ReturnType = "return" | "exchange";
export type ReturnStatus = "requested" | "approved" | "rejected" | "received" | "completed";
// "bkash" = sent through bKash's Refund API; the rest are recorded by hand.
export type RefundMethod = "bkash" | "bkash_personal" | "nagad_personal" | "cash" | "bank" | "other";
export type ManualRefundMethod = Exclude<RefundMethod, "bkash">;

export interface ReturnItem {
  orderItemIndex: number;
  product: string;
  variant?: string;
  name: string;
  variantLabel?: string;
  quantity: number;
  price: number;
}

export interface Refund {
  amount: number;
  method: RefundMethod;
  reference?: string;
  note?: string;
  refundedAt: string;
  // Admin API only (populated).
  refundedBy?: { name: string } | null;
}

export interface ReturnRequest {
  _id: string;
  order: string;
  type: ReturnType;
  status: ReturnStatus;
  items: ReturnItem[];
  reason: ReturnReason;
  details?: string;
  exchangeFor?: string;
  createdBy: "customer" | "staff";
  customerMessage?: string;
  restocked: boolean;
  refund?: Refund;
  replacementOrder?: string;
  pickup?: ReturnPickup;
  createdAt: string;
  updatedAt: string;
}

// The rider pickup bringing the item back (staff book it in Pathao's panel;
// the store pays). Customers don't get fee, note or bookedBy.
export interface ReturnPickup {
  provider: "pathao";
  consignmentId: string;
  fee?: number;
  note?: string;
  bookedAt: string;
  bookedBy?: { name: string } | null;
  courierTrackingStatus?: string;
  courierEvents: NonNullable<Order["courierEvents"]>;
}

export interface ReturnPickupInput {
  consignmentId: string;
  fee?: number;
  note?: string;
}

// For each delivered order still inside its window: units left to return
// per order line (same index as Order.items).
export interface ReturnEligibility {
  orderId: string;
  windowEndsAt: string;
  remaining: number[];
}

export interface MyReturns {
  requests: ReturnRequest[];
  eligibility: ReturnEligibility[];
  windowDays: number;
}

export interface ReturnRequestInput {
  orderId: string;
  type: ReturnType;
  reason: ReturnReason;
  details?: string;
  exchangeFor?: string;
  items: { orderItemIndex: number; quantity: number }[];
}

export interface AdminReturnRequest extends Omit<ReturnRequest, "order"> {
  order: {
    _id: string;
    totalAmount: number;
    paymentMethod: PaymentMethod;
    status: OrderStatus;
    shippingAddress?: { fullName: string; phone: string };
    createdAt: string;
  } | null;
  user?: { name: string; email: string } | null;
  staffNote?: string;
  bkashRefundStartedAt?: string;
  itemsValue: number;
  refundableRemaining: number;
  canRefundWithBkash: boolean;
}

export interface AdminReturnList extends Paginated<AdminReturnRequest> {
  counts: Record<ReturnStatus, number>;
  bkashRefundsAvailable: boolean;
}

export interface ReturnStatusUpdate {
  status: Exclude<ReturnStatus, "requested">;
  customerMessage?: string;
  staffNote?: string;
  restock?: boolean;
  replacementOrderId?: string;
}

// --- Payment reconciliation (WORK-11) — see server's paymentController ---

export type PaymentResolution = "paid" | "cancelled" | "dismiss";
export type PaymentIssueKind = "paid_but_cancelled" | "unknown_outcome" | "stale_reservation" | "needs_check";

export interface ReconciliationOrder {
  _id: string;
  status: OrderStatus;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  bkashPaymentID?: string;
  bkashTrxID?: string;
  reservationExpiresAt?: string;
  lastPaymentCheckAt?: string;
  paymentReviewRequired?: boolean;
  paymentReviewNote?: string;
  paymentReviewResolvedAt?: string;
  paymentReviewResolvedBy?: { name: string } | null;
  createdAt: string;
  shippingAddress?: { fullName: string; phone: string };
  user?: { name: string; email: string } | null;
  issue?: { kind: PaymentIssueKind; message: string; allowed: PaymentResolution[] };
}

export interface MoneyTotal {
  total: number;
  count: number;
}

export interface Reconciliation {
  range: { preset: AnalyticsRangePreset; from: string | null; to: string };
  summary: {
    onlineCollected: MoneyTotal;
    codCollected: MoneyTotal;
    refunded: MoneyTotal & { byMethod: (MoneyTotal & { method: RefundMethod })[] };
    net: number;
    needsReviewCount: number;
    staleCount: number;
  };
  needsReview: ReconciliationOrder[];
  stale: ReconciliationOrder[];
  resolved: ReconciliationOrder[];
  bkashConnected: boolean;
}

export interface RecheckResult {
  outcome: "success" | "failed" | "pending" | "error" | "unchanged";
  bkash: { transactionStatus?: string; trxID?: string; amount?: string; statusMessage?: string };
}

// One signed-in browser/device on the account (Settings → Active sessions).
export interface ActiveSession {
  id: string;
  browser: string | null;
  os: string | null;
  mobile: boolean;
  ip: string | null;
  signedInAt: string;
  lastActiveAt: string;
  current: boolean;
}

// In-site (bell) notifications — server/src/models/Notification.ts.
export type NotificationType =
  | "order_status"
  | "return_update"
  | "review_reply"
  | "staff_new_order"
  | "staff_payment_review"
  | "staff_return_request"
  | "staff_courier_cancelled"
  | "staff_low_stock"
  | "staff_contact_message";

export interface AppNotification {
  _id: string;
  type: NotificationType;
  title: string;
  body: string;
  // Site-relative path to open on click.
  link?: string;
  readAt?: string;
  createdAt: string;
}

export interface NotificationList {
  items: AppNotification[];
  unreadCount: number;
}

export interface BrowserPushSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

// The storefront popup (GET /api/popup). Visitors get null when it's off.
export interface PopupButton {
  label: string;
  href: string;
}
export interface SitePopupContent {
  title: string;
  message: string;
  image?: string;
  button?: PopupButton;
  // Goes up when the content changes; a closed popup stays closed per version.
  version: number;
}
// Staff view (GET /api/popup/settings) also shows whether it's switched on.
export interface SitePopupSettings extends SitePopupContent {
  isActive: boolean;
}

// --- Product photo gallery & share links (WORK-23) — see server's
// ProductGalleryImage/GalleryShare models ---

// An extra product photo beyond the 5 featured Product.images — staff-only,
// unlimited, tagged by product.
export interface ProductGalleryImage {
  _id: string;
  product: string;
  url: string;
  tags: string[];
  uploadedBy: string;
  createdAt: string;
}

// What a multi-select "create link" action gets back — the signed link
// (`/gallery/<link>`), never the bare share id.
export interface GalleryShareResult {
  link: string;
}

// What the public, no-login share page sees — just the selected photos,
// no price/order data.
export interface GalleryShareView {
  productName: string;
  // null once the product itself has been deleted.
  productId: string | null;
  allowDownload: boolean;
  images: { id: string; url: string; tags: string[] }[];
}
