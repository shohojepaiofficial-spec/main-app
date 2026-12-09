import { validateControllerInput } from "../middleware/controllerInput";
import { notifyOrderStatus } from "../utils/orderStatusEmail";
import { Request, Response } from "express";
import { format } from "date-fns";
import mongoose, { ClientSession, Types } from "mongoose";
import { Order, OrderSource, PaymentMethod } from "../models/Order";
import { Review } from "../models/Review";
import { Product } from "../models/Product";
import { PromoCode, getPromoProductIds } from "../models/PromoCode";
import { SiteSettings } from "../models/SiteSettings";
import { claimPromoUse, hasPriorOrders, PromoCustomer } from "../utils/promoUsage";
import { paymentLink } from "../utils/paymentLinks";
import { User } from "../models/User";
import { STORE_CITY } from "../utils/store";
import { isNonEmptyString } from "../utils/validate";
import { resolvePurchasable } from "../utils/productVariants";
import { AuthRequest } from "../middleware/auth";
import { liveOnlinePaymentMethods } from "../utils/paymentMethods";
import { preorderDiscountPercent, preorderSpotsLeft } from "../utils/preorder";
import { transitionOrder } from "../utils/orderTransitions";
import { orderStockMovements, recordStockMovements } from "../utils/stockLedger";
import { checkoutSchema, parseInput, cartFingerprint, cartItems } from "../utils/checkoutValidation";
import { createHash } from "node:crypto";
import { normalizeBdPhone } from "../utils/phone";
import { summarizeCustomerHistory } from "../utils/customerHistory";
import { recordCourierStatus } from "../utils/courierEvents";
import { ReturnRequest } from "../models/ReturnRequest";
import { reconcilePayment } from "../utils/paymentReconciliation";
import { customerOrderView } from "../utils/customerOrder";
import { verifyPathaoRef, PathaoRef } from "../utils/pathaoAddress";
import type { IPathaoAddress } from "../models/PathaoAddress";
import { isFraudBdConfigured, isFraudBdLive, checkCourierInfo } from "../integrations/fraudbd";
import { alertLowStockAfterSale } from "../utils/lowStockAlert";
import { normalizeConsignmentId, isValidConsignmentId, consignmentInUse, samePhone } from "../utils/courierConsignment";
import { flagPaymentReview } from "../utils/paymentReview";
import { notifyStaff } from "../utils/notify";
import { staffNewOrderNotification } from "../utils/notificationMessages";
import {
  createBkashPayment,
  executeBkashPayment,
  queryBkashPayment,
} from "../integrations/bkash";
import {
  isPathaoConfigured,
  getPathaoCities,
  getPathaoZones,
  getPathaoAreas,
  createPathaoOrder,
  getPathaoOrderStatus,
  lookupPathaoConsignment,
  matchPathaoLocation,
  getPathaoPriceQuote,
} from "../integrations/pathao";

// Pathao requires item_weight between 0.5 and 10kg — used both to clamp the
// weight sent to their price-plan API and as the per-unit fallback for a
// product saved before Product.weightKg existed.
const DEFAULT_ITEM_WEIGHT_KG = 0.5;
const MAX_ITEM_WEIGHT_KG = 10;

interface CheckoutItemInput {
  productId: string;
  // Required for a product with variants — see utils/productVariants.ts's
  // resolvePurchasable.
  variantId?: string;
  quantity: number;
}

export interface OrderLine {
  product: string;
  quantity: number;
  price: number;
  name: string;
  variant?: string;
  variantLabel?: string;
  selections?: { name: string; value: string }[];
  sku?: string;
  // The product is on pre-order — see Product.preorder.
  isPreorder?: boolean;
  // That pre-order's cap at the time totals were computed, for
  // decrementStockAtomically's conditional update. Not stored on the order.
  preorderLimit?: number;
}

// Line name used in stock errors — "Hoodie (Black / L)" rather than just
// "Hoodie", so the customer knows which of two lines sold out.
function lineName(line: { name: string; variantLabel?: string }) {
  return line.variantLabel ? `${line.name} (${line.variantLabel})` : line.name;
}

interface ShippingInput {
  fullName?: string;
  phone?: string;
  email?: string;
  zila?: string;
  upazila?: string;
  addressLine?: string;
  pathao?: PathaoRef;
}

const ORDER_STATUSES = ["pending", "paid", "shipped", "delivered", "cancelled"] as const;

// Tries a live Pathao price quote for this address; falls back to the flat
// fee (already computed by the caller) on anything short of a confident
// address match plus a successful, well-formed API response — checkout must
// never fail or stall just because Pathao's API is slow, down, or doesn't
// cover this particular address. Shared by computeOrderTotals (the
// authoritative charge) and getDeliveryQuote (the checkout preview), so
// what's shown to the customer always matches what they're actually billed.
async function resolveDeliveryFee(
  flatFee: number,
  totalWeightKg: number,
  zila: string,
  upazila: string,
  // Pathao ids the customer picked at checkout (already checked). Used as-is
  // instead of guessing them from zila/upazila.
  pathao?: { cityId: number; zoneId: number }
): Promise<{ deliveryFee: number; deliveryFeeSource: "pathao" | "flat" }> {
  if (isPathaoConfigured()) {
    try {
      const match = pathao ?? (await matchPathaoLocation(zila, upazila));
      if (match) {
        const itemWeightKg = Math.min(
          MAX_ITEM_WEIGHT_KG,
          Math.max(DEFAULT_ITEM_WEIGHT_KG, totalWeightKg)
        );
        const { price } = await getPathaoPriceQuote({
          cityId: match.cityId,
          zoneId: match.zoneId,
          itemWeightKg,
        });
        return { deliveryFee: price, deliveryFeeSource: "pathao" };
      }
    } catch (err) {
      console.error("Pathao delivery quote failed, using flat fee:", err);
    }
  }
  return { deliveryFee: flatFee, deliveryFeeSource: "flat" };
}

// Shared by createOrder and adminCreateOrder — the only place order totals
// get computed. Never trusts a price or delivery fee the caller sends, only
// productId + quantity; re-fetches products and re-validates promoCode
// itself. Throws { status, message } on any validation failure so the
// caller can just catch and respond.
//
// A product on pre-order (Product.preorder.enabled) skips the stock check —
// there's no stock yet — and is checked against its pre-order cap instead.
// Its lines get the pre-order discount for `paymentMethod`; if a promo code
// also applies, only the bigger of the two is kept.
export async function computeOrderTotals(
  items: CheckoutItemInput[],
  zila: string,
  upazila: string,
  promoCode?: string,
  session?: ClientSession,
  paymentMethod: PaymentMethod = "cod",
  pathao?: { cityId: number; zoneId: number },
  // Who the order is for, so an enabled first-order discount can check
  // eligibility — omitted entirely skips that check (e.g. a checkout-preview
  // caller that isn't actually placing the order).
  customer?: PromoCustomer
) {
  const isInsideCity = zila.trim() === STORE_CITY;

  const products = await Product.find({ _id: { $in: items.map((i) => i.productId) } }).session(
    session ?? null
  );
  const productById = new Map(products.map((p) => [p.id as string, p]));

  const orderItems: OrderLine[] = [];
  let itemsTotal = 0;
  let flatDeliveryFee = 0;
  let totalWeightKg = 0;
  // The flat fee is once per distinct product, not per line — two sizes of
  // the same hoodie ship in one parcel, same as two units of one size.
  const productsWithFee = new Set<string>();
  let preorderDiscount = 0;
  let expectedShipDate: Date | undefined;
  // Pre-order units asked for per product, across all its lines — two
  // sizes of the same product share one cap.
  const preorderUnits = new Map<string, number>();

  for (const { productId, variantId, quantity } of items) {
    if (!isNonEmptyString(productId) || !Number.isInteger(quantity) || quantity < 1) {
      throw { status: 400, message: "Invalid item in cart" };
    }
    const product = productById.get(productId);
    if (!product) {
      throw { status: 400, message: "One of the items no longer exists" };
    }
    const line = resolvePurchasable(product, variantId);
    const orderLine: OrderLine = { product: productId, quantity, price: line.price, name: product.name };
    if (line.variant) {
      orderLine.variant = line.variant._id.toString();
      orderLine.variantLabel = line.variant.label;
      orderLine.selections = line.variant.selections;
      if (line.variant.sku) orderLine.sku = line.variant.sku;
    }
    const preorder = product.preorder?.enabled ? product.preorder : undefined;
    if (preorder) {
      const units = (preorderUnits.get(productId) ?? 0) + quantity;
      preorderUnits.set(productId, units);
      const spotsLeft = preorderSpotsLeft(preorder);
      if (units > spotsLeft) {
        throw {
          status: 409,
          message:
            spotsLeft === 0
              ? `Pre-orders for "${product.name}" are full`
              : `Only ${spotsLeft} pre-order spot${spotsLeft === 1 ? "" : "s"} left for "${product.name}"`,
        };
      }
      orderLine.isPreorder = true;
      if (preorder.limit !== undefined && preorder.limit !== null) orderLine.preorderLimit = preorder.limit;
      preorderDiscount += line.price * quantity * (preorderDiscountPercent(preorder, paymentMethod) / 100);
      if (preorder.shipDate && (!expectedShipDate || preorder.shipDate > expectedShipDate)) {
        expectedShipDate = preorder.shipDate;
      }
    } else if (line.stock < quantity) {
      throw { status: 409, message: `Not enough stock for "${lineName(orderLine)}"` };
    }
    orderItems.push(orderLine);
    itemsTotal += line.price * quantity;
    if (!productsWithFee.has(productId)) {
      productsWithFee.add(productId);
      flatDeliveryFee += isInsideCity ? product.deliveryFeeInsideCity : product.deliveryFeeOutsideCity;
    }
    totalWeightKg += (line.weightKg || DEFAULT_ITEM_WEIGHT_KG) * quantity;
  }

  const { deliveryFee, deliveryFeeSource } = await resolveDeliveryFee(
    flatDeliveryFee,
    totalWeightKg,
    zila,
    upazila,
    pathao
  );

  let discount = 0;
  let appliedCode: string | undefined;
  if (isNonEmptyString(promoCode)) {
    const promo = await PromoCode.findOne({ code: promoCode.trim().toUpperCase() }).session(
      session ?? null
    );
    const isLive = !!promo && promo.isActive && (!promo.expiresAt || promo.expiresAt.getTime() > Date.now());
    if (isLive && promo) {
      if (promo.scope === "all") {
        discount =
          promo.discountType === "percentage"
            ? itemsTotal * (promo.value / 100)
            : Math.min(promo.value, itemsTotal);
        appliedCode = promo.code;
      } else {
        // Every line of any of the promo's products counts — with variants,
        // one product can be several lines (two sizes of the same hoodie).
        const promoProductIds = getPromoProductIds(promo);
        const lines = orderItems.filter((i) => promoProductIds.includes(i.product));
        if (lines.length > 0) {
          const lineTotal = lines.reduce((sum, l) => sum + l.price * l.quantity, 0);
          discount =
            promo.discountType === "percentage"
              ? lineTotal * (promo.value / 100)
              : Math.min(promo.value, lineTotal);
          appliedCode = promo.code;
        }
      }
    }
  }

  // Whole taka, so the receipt never shows a fraction for either discount
  // and the total survives bKash's 2-decimal amount unchanged (an unrounded
  // 18% off 107 left 87.74000000000001, which the payment check rejected).
  // The storefront's previews (lib/preorder.ts, useCartStore) round the same way.
  preorderDiscount = Math.round(preorderDiscount);
  discount = Math.round(discount);
  // The two discounts don't stack (WORK-14): the bigger one wins, ties go
  // to the pre-order discount and the promo code isn't recorded as used.
  if (discount > 0 && preorderDiscount > 0) {
    if (discount > preorderDiscount) {
      preorderDiscount = 0;
    } else {
      discount = 0;
      appliedCode = undefined;
    }
  }
  // A flat amount off a customer's very first (non-cancelled) order, when
  // enabled — stacks on top of whichever of discount/preorderDiscount above
  // applies, since it's a separate store-wide incentive rather than a
  // competing code (confirmed decision, see docs/PROGRESS.md).
  let firstOrderDiscount = 0;
  if (customer && (customer.user || customer.phone)) {
    const settings = await SiteSettings.findOne({ key: "site" }).session(session ?? null);
    if (settings?.firstOrderDiscount?.enabled && settings.firstOrderDiscount.amount > 0) {
      const eligible = !(await hasPriorOrders(customer, session));
      if (eligible) {
        firstOrderDiscount = Math.round(Math.min(settings.firstOrderDiscount.amount, itemsTotal));
      }
    }
  }

  const isPreorder = orderItems.some((i) => i.isPreorder);
  // To the paisa, so float noise from prices like 99.99 never reaches the charge.
  const totalAmount = Math.max(
    0,
    Math.round((itemsTotal + deliveryFee - discount - preorderDiscount - firstOrderDiscount) * 100) / 100
  );

  return {
    orderItems,
    itemsTotal,
    deliveryFee,
    deliveryFeeSource,
    discount,
    appliedCode,
    preorderDiscount,
    firstOrderDiscount,
    isPreorder,
    expectedShipDate,
    totalAmount,
  };
}

// Checkout-time preview of the delivery fee, before the order is actually
// placed — same resolveDeliveryFee logic computeOrderTotals uses for the
// real charge, just without the stock/promo validation an actual order
// creation needs (an invalid or now-missing line is simply skipped here
// rather than rejected, since this is only ever a preview). Requires login
// only because checkout itself does (see ARCHITECTURE.md's "Checkout
// requires login") — no orders:manage permission needed to preview your own
// cart's delivery cost.
export const getDeliveryQuote = async (req: AuthRequest, res: Response) => {
  validateControllerInput("getDeliveryQuote", req);
  parseInput(cartItems, req.body?.items);
  const { items, zila, upazila, pathao } = req.body as {
    items?: CheckoutItemInput[];
    zila?: string;
    upazila?: string;
    pathao?: PathaoRef;
  };

  if (!items || items.length === 0) {
    return res.status(400).json({ message: "Your cart is empty" });
  }
  if (!zila?.trim() || !upazila?.trim()) {
    return res.status(400).json({ message: "Pick a Zila and Upazila first" });
  }

  const isInsideCity = zila.trim() === STORE_CITY;
  const products = await Product.find({ _id: { $in: items.map((i) => i.productId) } });
  const productById = new Map(products.map((p) => [p.id as string, p]));

  let flatFee = 0;
  let totalWeightKg = 0;
  const productsWithFee = new Set<string>();
  for (const { productId, variantId, quantity } of items) {
    if (!isNonEmptyString(productId) || !Number.isInteger(quantity) || quantity < 1) continue;
    const product = productById.get(productId);
    if (!product) continue;
    let weightKg: number | undefined;
    try {
      weightKg = resolvePurchasable(product, variantId).weightKg;
    } catch {
      continue;
    }
    if (!productsWithFee.has(productId)) {
      productsWithFee.add(productId);
      flatFee += isInsideCity ? product.deliveryFeeInsideCity : product.deliveryFeeOutsideCity;
    }
    totalWeightKg += (weightKg || DEFAULT_ITEM_WEIGHT_KG) * quantity;
  }

  const { deliveryFee, deliveryFeeSource } = await resolveDeliveryFee(
    flatFee,
    totalWeightKg,
    zila,
    upazila,
    (await verifyPathaoRef(pathao)) ?? undefined
  );
  res.json({ deliveryFee, source: deliveryFeeSource });
};

// Atomically decrements each line's stock, conditioned on there still being
// enough at the moment of the write (not just at the earlier read in
// computeOrderTotals) — this is what actually closes the race: two
// concurrent checkouts for the last unit of a product can both pass the
// read-time check above, but only one of these conditional updates can
// succeed. The caller runs this inside a transaction, so throwing here rolls
// back any earlier lines in the same order that already succeeded — an
// order can never end up half-decremented.
//
// For a variant line, the condition is on that variant's own stock, and the
// product's top-level `stock` (the total across variants — see Product.ts)
// moves by the same amount in the same write so the two never drift.
//
// A pre-order line takes no stock (there is none yet) — it moves the
// product's preorder.reserved count instead, conditioned on pre-order still
// being on and, for a capped one, on there still being room. Same race
// protection as stock: two checkouts for the last spot can't both get it.
export async function decrementStockAtomically(
  orderItems: {
    product: string;
    quantity: number;
    name: string;
    variant?: string;
    variantLabel?: string;
    isPreorder?: boolean;
    preorderLimit?: number;
  }[],
  session: ClientSession
) {
  for (const item of orderItems) {
    if (item.isPreorder) {
      const result = await Product.updateOne(
        {
          _id: item.product,
          "preorder.enabled": true,
          ...(item.preorderLimit !== undefined
            ? { "preorder.reserved": { $lte: item.preorderLimit - item.quantity } }
            : {}),
        },
        { $inc: { "preorder.reserved": item.quantity } },
        { session }
      );
      if (result.modifiedCount === 0) {
        throw {
          status: 409,
          message: `Pre-orders for "${item.name}" just filled up or closed — please update your cart and try again.`,
        };
      }
      continue;
    }
    const result = item.variant
      ? await Product.updateOne(
          { _id: item.product, variants: { $elemMatch: { _id: item.variant, stock: { $gte: item.quantity } } } },
          { $inc: { "variants.$.stock": -item.quantity, stock: -item.quantity } },
          { session }
        )
      : await Product.updateOne(
          { _id: item.product, stock: { $gte: item.quantity } },
          { $inc: { stock: -item.quantity } },
          { session }
        );
    if (result.modifiedCount === 0) {
      throw { status: 409, message: `"${lineName(item)}" just sold out — please update your cart and try again.` };
    }
  }
}

// The Order fields computeOrderTotals decides — shared by createOrder and
// adminCreateOrder so the two can't store different things.
export function orderFieldsFromTotals(totals: Awaited<ReturnType<typeof computeOrderTotals>>) {
  return {
    items: totals.orderItems,
    itemsTotal: totals.itemsTotal,
    deliveryFee: totals.deliveryFee,
    deliveryFeeSource: totals.deliveryFeeSource,
    promoCode: totals.appliedCode,
    discount: totals.discount,
    preorderDiscount: totals.preorderDiscount,
    firstOrderDiscount: totals.firstOrderDiscount,
    isPreorder: totals.isPreorder,
    expectedShipDate: totals.expectedShipDate,
    totalAmount: totals.totalAmount,
  };
}

export function readShippingAddress(input?: ShippingInput) {
  const { fullName, phone, email, zila, upazila, addressLine } = input ?? {};
  if (!fullName?.trim() || !phone?.trim() || !zila?.trim() || !upazila?.trim() || !addressLine?.trim()) {
    throw { status: 400, message: "Full shipping details are required" };
  }
  return {
    fullName: fullName.trim(),
    phone: normalizeBdPhone(phone),
    ...(email?.trim() ? { email: email.trim() } : {}),
    zila: zila.trim(),
    upazila: upazila.trim(),
    addressLine: addressLine.trim(),
  };
}

// readShippingAddress plus the Pathao location, when the customer picked
// one: checked against Pathao's lists, with Pathao's names becoming the
// zila/upazila so every other part of the app reads it the same way. If it
// can't be checked, the address simply keeps what was typed. Call it before
// a transaction — it may wait on Pathao.
export async function resolveShippingAddress(input?: ShippingInput): Promise<ReturnType<typeof readShippingAddress> & { pathao?: IPathaoAddress }> {
  const address = readShippingAddress(input);
  const pathao = await verifyPathaoRef(input?.pathao);
  return pathao ? { ...address, zila: pathao.cityName, upazila: pathao.zoneName, pathao } : address;
}

export const pathaoIds = (address: { pathao?: { cityId: number; zoneId: number } }) =>
  address.pathao ? { cityId: address.pathao.cityId, zoneId: address.pathao.zoneId } : undefined;

// createOrder's reply: the customer's view of the order plus, for a bKash
// order, where to send the browser to pay.
function checkoutResponse(order: InstanceType<typeof Order>) {
  return { ...customerOrderView(order), ...(order.bkashRedirectUrl ? { bkashRedirectUrl: order.bkashRedirectUrl } : {}) };
}

// Decrements stock only after every line has been validated, so a bad item
// further down the cart can't leave earlier ones partially deducted.
// Payment links ("ask someone else to pay") are paid through
// sharedCartController#payForSharedCart, never through here (SEC-21).
// Unconfirmed ("pending") orders one customer account may have at once.
export const MAX_OPEN_ORDERS = 3;

export const createOrder = async (req: AuthRequest, res: Response) => {
  validateControllerInput("createOrder", req);
  const input = parseInput(checkoutSchema, req.body);
  const buyer = await User.findById(req.userId).select("provider isEmailVerified");
  if (!buyer || !buyer.isEmailVerified) return res.status(403).json({ code: "EMAIL_VERIFICATION_REQUIRED", message: "Verify your email before checkout. You can resend the verification email from Settings." });
  const { items, shippingAddress, promoCode, paymentMethod } = input;
  const idempotencyKey = req.get("Idempotency-Key");
  if (!idempotencyKey || !/^[A-Za-z0-9_-]{16,128}$/.test(idempotencyKey)) return res.status(400).json({ message: "A valid Idempotency-Key header is required" });
  const requestFingerprint = createHash("sha256").update(JSON.stringify({ ...input, items: cartFingerprint(items) })).digest("hex");
  const previous = await Order.findOne({ user: req.userId, idempotencyKey });
  if (previous) {
    if (previous.requestFingerprint !== requestFingerprint) return res.status(409).json({ message: "Idempotency key was used for a different order" });
    if (previous.paymentMethod === "bkash" && !previous.bkashRedirectUrl && previous.status === "pending") return res.status(409).json({ message: "Payment is being prepared; retry with the same key" });
    return res.status(200).json(checkoutResponse(previous));
  }

  if (!items || items.length === 0) {
    return res.status(400).json({ message: "Your cart is empty" });
  }

  const method = paymentMethod ?? "cod";
  if (!liveOnlinePaymentMethods().includes(method)) {
    return res
      .status(400)
      .json({ message: "That payment method isn't available yet — please choose Cash on Delivery." });
  }

  // A real shopper rarely has more than a couple of unconfirmed orders.
  // Without a cap, one account could hold every unit of stock (and text a
  // stranger's phone with each order) by placing and cancelling in a loop.
  const openOrders = await Order.countDocuments({ user: req.userId, status: "pending" });
  if (openOrders >= MAX_OPEN_ORDERS) {
    return res.status(429).json({ code: "TOO_MANY_OPEN_ORDERS", message: `You already have ${openOrders} orders waiting for confirmation. Please wait for those to be confirmed, or cancel one, before placing another.` });
  }

  let address: Awaited<ReturnType<typeof resolveShippingAddress>>;
  try {
    address = await resolveShippingAddress(shippingAddress);
  } catch (err) {
    const { status, message } = err as { status?: number; message?: string };
    return res.status(status ?? 400).json({ message: message ?? "Full shipping details are required" });
  }

  const session = await mongoose.startSession();
  let order: InstanceType<typeof Order> | undefined;
  try {
    await session.withTransaction(async () => {
      const totals = await computeOrderTotals(items, address.zila, address.upazila, promoCode, session, method, pathaoIds(address), { user: req.userId, phone: address.phone });
      await claimPromoUse(totals.appliedCode, { user: req.userId, phone: address.phone }, session);

      await decrementStockAtomically(totals.orderItems, session);

      const [created] = await Order.create(
        [
          {
            user: req.userId,
            idempotencyKey, requestFingerprint,
            reservationExpiresAt: method === "bkash" ? new Date(Date.now() + 30 * 60 * 1000) : undefined,
            ...orderFieldsFromTotals(totals),
            paymentMethod: method,
            source: "online",
            shippingAddress: address,
          },
        ],
        { session }
      );
      order = created;
      await recordStockMovements(orderStockMovements(totals.orderItems, "sale", { order: created._id }), session);
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      const existing = await Order.findOne({ user: req.userId, idempotencyKey });
      if (existing?.requestFingerprint === requestFingerprint && (existing.paymentMethod === "cod" || existing.bkashRedirectUrl)) return res.status(200).json(checkoutResponse(existing));
      return res.status(409).json({ message: "Order request already exists; retry with the same key" });
    }
    const { status, message } = err as { status?: number; message?: string };
    return res.status(status ?? 500).json({ message: message ?? "Failed to place order" });
  } finally {
    await session.endSession();
  }

  if (!order) return res.status(500).json({ message: "Failed to place order" });
  alertLowStockAfterSale(order.items);

  // bKash needs its own payment session started after the order (and its
  // stock decrement) is safely committed — never call out to an external
  // API from inside the Mongo transaction above. If starting it fails, the
  // order already exists with stock already held against it, so roll both
  // back the same way a cancellation would rather than leave an
  // unpayable "pending" order sitting on the customer's account.
  if (method === "bkash") {
    try {
      const { paymentID, bkashURL } = await createBkashPayment({
        amount: order.totalAmount,
        merchantInvoiceNumber: order.id,
        payerReference: address!.phone,
        callbackURL: `${process.env.SERVER_PUBLIC_URL || "http://localhost:5000"}/api/orders/bkash/callback`,
      });
      order.bkashPaymentID = paymentID;
      order.bkashRedirectUrl = bkashURL;
      const saved = await Order.updateOne({ _id: order._id, status: "pending", reservationExpiresAt: { $gt: new Date() } }, { $set: { bkashPaymentID: paymentID, bkashRedirectUrl: bkashURL } });
      if (!saved.matchedCount) {
        await flagPaymentReview(order._id, "The payment reservation expired while bKash was starting.", { bkashPaymentID: paymentID });
        return res.status(409).json({ message: "This reservation expired; payment needs review" });
      }
      return res.status(201).json(checkoutResponse(order));
    } catch (err) {
      console.error("bKash create payment failed:", err);
      await transitionOrder(order.id, "cancelled", { pendingOnly: true, silent: true });
      return res
        .status(502)
        .json({ message: "Couldn't start the bKash payment — please try again or choose Cash on Delivery." });
    }
  }

  res.status(201).json(checkoutResponse(order));
  // Cash on delivery is final at this point. A bKash order is only
  // confirmed once it is paid, which transitionOrder emails about.
  notifyOrderStatus(order.id, "placed");
  notifyStaff("orders:manage", staffNewOrderNotification({ id: order.id, totalAmount: order.totalAmount, paymentMethod: order.paymentMethod, customerName: order.shippingAddress?.fullName }));
};

// The admin/coadmin equivalent of createOrder, for a phone or walk-in order
// entered on the customer's behalf — same price/stock authority, just no
// buyer account required. See docs/ARCHITECTURE.md's "Checkout & Orders".
export const adminCreateOrder = async (req: AuthRequest, res: Response) => {
  validateControllerInput("adminCreateOrder", req);
  parseInput(checkoutSchema, req.body);
  const key = req.get("Idempotency-Key");
  if (!key || !/^[A-Za-z0-9_-]{16,128}$/.test(key)) return res.status(400).json({ message: "A valid Idempotency-Key header is required" });
  const idempotencyKey = `${req.userId}:${key}`;
  const requestFingerprint = createHash("sha256").update(JSON.stringify(req.body)).digest("hex");
  const previous = await Order.findOne({ source: "manual", idempotencyKey });
  if (previous) return previous.requestFingerprint === requestFingerprint ? res.status(200).json(previous) : res.status(409).json({ message: "Idempotency key was used for a different order" });
  const { items, shippingAddress, promoCode, paymentMethod } = req.body as {
    items?: CheckoutItemInput[];
    shippingAddress?: ShippingInput;
    promoCode?: string;
    paymentMethod?: PaymentMethod;
  };

  if (!items || items.length === 0) {
    return res.status(400).json({ message: "Add at least one item" });
  }

  const method = paymentMethod ?? "cod";
  const validMethods: PaymentMethod[] = ["cod", "bkash"];
  if (!validMethods.includes(method)) {
    return res.status(400).json({ message: "Invalid payment method" });
  }

  let address: Awaited<ReturnType<typeof resolveShippingAddress>>;
  try {
    address = await resolveShippingAddress(shippingAddress);
  } catch (err) {
    const { status, message } = err as { status?: number; message?: string };
    return res.status(status ?? 400).json({ message: message ?? "Full shipping details are required" });
  }

  const session = await mongoose.startSession();
  let order: InstanceType<typeof Order> | undefined;
  try {
    await session.withTransaction(async () => {
      const totals = await computeOrderTotals(items, address.zila, address.upazila, promoCode, session, method, pathaoIds(address), { phone: address.phone });
      // A phone/walk-in order has no customer account; the customer's phone
      // still counts toward the per-customer limit.
      await claimPromoUse(totals.appliedCode, { phone: address.phone }, session);

      await decrementStockAtomically(totals.orderItems, session);

      const [created] = await Order.create(
        [
          {
            ...orderFieldsFromTotals(totals),
            paymentMethod: method,
            source: "manual" as OrderSource,
            idempotencyKey, requestFingerprint,
            shippingAddress: address,
          },
        ],
        { session }
      );
      order = created;
      await recordStockMovements(orderStockMovements(totals.orderItems, "sale", { order: created._id }), session);
    });

    if (order) alertLowStockAfterSale(order.items);
    res.status(201).json(order);
  } catch (err) {
    const { status, message } = err as { status?: number; message?: string };
    if ((err as { code?: number }).code === 11000) {
      const existing = await Order.findOne({ source: "manual", idempotencyKey });
      if (existing?.requestFingerprint === requestFingerprint) return res.status(200).json(existing);
      return res.status(409).json({ message: "Order request already exists" });
    }
    res.status(status ?? 500).json({ message: message ?? "Failed to create order" });
  } finally {
    await session.endSession();
  }
};

// Where bKash redirects the customer's own browser after they finish (or
// cancel, or fail) on bKash's hosted payment page — see createOrder's
// callbackURL. Public (no `protect`): the browser making this request has no
// reason to be carrying our JWT, and bKash itself never calls it
// server-to-server. Looks the order up by the paymentID bKash gave back at
// creation, rather than trusting anything in the redirect beyond that.
export const bkashCallback = async (req: Request, res: Response) => {
  validateControllerInput("bkashCallback", req);
  const { paymentID, status } = req.query as { paymentID?: string; status?: string };
  const redirectBase = `${process.env.CLIENT_URL || "http://localhost:3000"}/checkout/bkash-result`;

  const order = paymentID ? await Order.findOne({ bkashPaymentID: paymentID }) : null;
  if (!order) return res.redirect(`${redirectBase}?status=error`);

  // A payment-link order was paid by someone without an account: send them
  // back to the link's page, which needs no sign-in.
  const finish = (queryStatus: string) =>
    order.sharedCartId
      ? res.redirect(`${process.env.CLIENT_URL || "http://localhost:3000"}/pay/${paymentLink(String(order.sharedCartId))}?status=${queryStatus}`)
      : res.redirect(`${redirectBase}?status=${queryStatus}&order=${order.id}`);

  // Already resolved by an earlier hit of this same callback (e.g. the
  // customer reloading the redirect page) — nothing left to do.
  if (order.status !== "pending") {
    return finish(order.status === "cancelled" ? "failed" : "success");
  }

  try {
    let result = status === "success" ? await executeBkashPayment(paymentID as string) : await queryBkashPayment(paymentID as string);
    if (result.transactionStatus !== "Completed") {
      // Execute only ever works once per paymentID — a repeat hit lands
      // here with "already been called before" instead of a real result,
      // so ask bKash directly what actually happened.
      result = await queryBkashPayment(paymentID as string);
    }

    return finish(await reconcilePayment(order, result));
  } catch (err) {
    console.error("bKash execute/query failed:", err);
    return finish("error");
  }
};

export const getMyOrders = async (req: AuthRequest, res: Response) => {
  validateControllerInput("getMyOrders", req);
  const orders = await Order.find({ user: req.userId })
    .sort({ createdAt: -1 })
    .populate("items.product", "name images deliveryFeeInsideCity deliveryFeeOutsideCity");
  res.json(orders.map(customerOrderView));
};

// Delivered orders' products the current user hasn't reviewed yet — feeds
// the dashboard's "leave a review" prompt.
export const getReviewableProducts = async (req: AuthRequest, res: Response) => {
  validateControllerInput("getReviewableProducts", req);
  const orders = await Order.find({ user: req.userId, status: "delivered" }).populate(
    "items.product",
    "name images"
  );

  const seen = new Set<string>();
  const candidates: { _id: string; name: string; images: string[] }[] = [];
  for (const order of orders) {
    for (const item of order.items) {
      const product = item.product as unknown as {
        _id: { toString(): string };
        name: string;
        images: string[];
      } | null;
      if (!product) continue;
      const id = product._id.toString();
      if (seen.has(id)) continue;
      seen.add(id);
      candidates.push({ _id: id, name: product.name, images: product.images });
    }
  }

  if (candidates.length === 0) return res.json([]);

  const reviewed = await Review.find({
    user: req.userId,
    product: { $in: candidates.map((c) => c._id) },
  }).select("product");
  const reviewedIds = new Set(reviewed.map((r) => r.product.toString()));

  res.json(candidates.filter((c) => !reviewedIds.has(c._id)));
};

// Only the order's own buyer, or an admin/coadmin with orders:manage, may
// look up a single order this way — otherwise any signed-in user could read
// anyone else's order (and shipping address) just by guessing/finding an id.
export const getOrderById = async (req: AuthRequest, res: Response) => {
  validateControllerInput("getOrderById", req);
  const order = await Order.findById(req.params.id)
    .populate("items.product", "name images deliveryFeeInsideCity deliveryFeeOutsideCity")
    .populate("user", "name email");
  if (!order) return res.status(404).json({ message: "Order not found" });

  const orderUser = order.user as unknown as { _id: { toString(): string } } | undefined;
  const isOwner = !!orderUser && orderUser._id.toString() === req.userId;
  if (!isOwner) {
    const requester = await User.findById(req.userId).select("role permissions");
    const canManage =
      !!requester && (requester.role === "admin" || (requester.role === "coadmin" && requester.permissions.includes("orders:manage")));
    // Same 404 as a missing order, so order ids can't be probed.
    if (!canManage) return res.status(404).json({ message: "Order not found" });
  }

  // The buyer gets the customer's view even if they are staff; staff looking
  // up someone else's order get the whole document.
  res.json(isOwner ? customerOrderView(order) : order);
};

export const getAllOrders = async (_req: AuthRequest, res: Response) => {
  const orders = await Order.find()
    .sort({ createdAt: -1 })
    .populate("items.product", "name images deliveryFeeInsideCity deliveryFeeOutsideCity")
    .populate("user", "name email");
  const withFormattedDate = orders.map((order) => ({
    ...order.toObject(),
    createdAtFormatted: format(order.createdAt, "PPP p"),
  }));
  res.json(withFormattedDate);
};

// Puts a cancelled order's items back into stock — used whenever an order
// transitions INTO "cancelled" (whether the customer cancelled it themselves
// or an admin did), never on any other status change. Only called once per
// order (callers check the previous status wasn't already "cancelled"), so a
// repeat PATCH to "cancelled" can't double-restore the same stock.
//
// A variant line goes back to that same variant (and the product's total). If
// the admin has since deleted that variant there's nothing sensible to put the
// units back into, so it's skipped — adding them to the product's total alone
// would make the total disagree with the sum of its variants.
//
// A pre-order line took no stock, so it gives back its pre-order spot
// instead. Conditioned on the count being high enough: pre-order switched
// off and on again since (a new batch, counted from 0) mustn't go negative.
export async function restoreStock(order: {
  items: {
    product: Types.ObjectId | string;
    quantity: number;
    variant?: Types.ObjectId | string;
    isPreorder?: boolean;
  }[];
}) {
  await Promise.all(
    order.items.map((item) =>
      item.isPreorder
        ? Product.updateOne(
            { _id: item.product, "preorder.reserved": { $gte: item.quantity } },
            { $inc: { "preorder.reserved": -item.quantity } }
          )
        : item.variant
        ? Product.updateOne(
            { _id: item.product, "variants._id": item.variant },
            { $inc: { "variants.$.stock": item.quantity, stock: item.quantity } }
          )
        : Product.updateOne({ _id: item.product }, { $inc: { stock: item.quantity } })
    )
  );
}

// Staff (orders:manage): the customer's record with us, for confirming an
// order. Matched by account and by the order's shipping phone, in both the
// stored and normalized spelling (older orders kept the phone as typed).
export const getCustomerHistory = async (req: AuthRequest, res: Response) => {
  validateControllerInput("getCustomerHistory", req);
  const order = await Order.findById(req.params.id).select("user shippingAddress.phone");
  if (!order) return res.status(404).json({ message: "Order not found" });

  const phone = order.shippingAddress?.phone;
  const match: Record<string, unknown>[] = [];
  if (order.user) match.push({ user: order.user });
  if (phone) match.push({ "shippingAddress.phone": { $in: [...new Set([phone, normalizeBdPhone(phone)])] } });
  const orders = await Order.find({ $or: match }).select("status totalAmount createdAt items").sort({ createdAt: -1 }).limit(500).lean();
  const returnCount = await ReturnRequest.countDocuments({ order: { $in: orders.map((o) => o._id) } });
  res.json(summarizeCustomerHistory(orders, order.id, returnCount));
};

// Cross-merchant courier history (FraudBD, separate account from Pathao's
// own integration) for the order's delivery phone — catches a fraudulent
// customer this store has never seen before, which getCustomerHistory above
// (our own order history only) can't. "configured: false" means no
// FRAUDBD_API_KEY is set at all; "live: false" means it's still answering
// off FraudBD's published sandbox key (dummy data), not a real account.
export const getOrderFraudCheck = async (req: AuthRequest, res: Response) => {
  validateControllerInput("getOrderFraudCheck", req);
  if (!isFraudBdConfigured()) return res.json({ configured: false });

  const order = await Order.findById(req.params.id).select("shippingAddress.phone");
  if (!order) return res.status(404).json({ message: "Order not found" });
  const phone = order.shippingAddress?.phone;
  if (!phone) return res.status(400).json({ message: "This order has no phone number to check" });

  try {
    const result = await checkCourierInfo(phone);
    res.json({ configured: true, live: isFraudBdLive(), result });
  } catch (error) {
    res.status(502).json({ configured: true, live: isFraudBdLive(), message: error instanceof Error ? error.message : "FraudBD check failed" });
  }
};

// The signed-in staff member, for the order's status history.
async function staffActor(req: AuthRequest) {
  const staff = await User.findById(req.userId).select("name");
  return staff ? { id: staff.id as string, name: staff.name } : undefined;
}

export const updateOrderStatus = async (req: AuthRequest, res: Response) => {
  validateControllerInput("updateOrderStatus", req);
  const { status } = req.body as { status?: string };
  if (!status || !ORDER_STATUSES.includes(status as (typeof ORDER_STATUSES)[number])) {
    return res.status(400).json({ message: "Invalid status" });
  }

  const existing = await transitionOrder(req.params.id, status as (typeof ORDER_STATUSES)[number], { actor: await staffActor(req) });

  const order = await Order.findById(existing.id)
    .populate("items.product", "name images deliveryFeeInsideCity deliveryFeeOutsideCity")
    .populate("user", "name email");
  res.json(order);
};

// Self-service cancellation — only the order's own buyer, and only while it's
// still "pending" (hasn't started shipping yet, so there's nothing physically
// in transit to stop). Restores stock the same way an admin cancellation
// does; see restoreStock above.
export const cancelMyOrder = async (req: AuthRequest, res: Response) => {
  validateControllerInput("cancelMyOrder", req);
  const order = await transitionOrder(req.params.id, "cancelled", { owner: req.userId, pendingOnly: true });

  const updated = await Order.findById(order.id).populate(
    "items.product",
    "name images deliveryFeeInsideCity deliveryFeeOutsideCity"
  );
  res.json(updated && customerOrderView(updated));
};

// Lightweight, quick-glance numbers for the admin dashboard overview — not
// the full analytics payload (that needs analytics:manage; this only needs
// orders:manage, so an orders-only coadmin still gets a useful home screen).
// Revenue mirrors analyticsController's own definition: orders that actually
// represent money owed/received, not just any order ever placed.
export const getOrderStats = async (_req: AuthRequest, res: Response) => {
  const [pendingCount, totalOrders, revenueAgg] = await Promise.all([
    Order.countDocuments({ status: "pending" }),
    Order.countDocuments(),
    Order.aggregate([
      { $match: { status: { $in: ["paid", "shipped", "delivered"] } } },
      { $group: { _id: null, total: { $sum: "$totalAmount" } } },
    ]),
  ]);

  res.json({
    pendingCount,
    totalOrders,
    totalRevenue: revenueAgg[0]?.total ?? 0,
  });
};

async function populatedOrder(id: string) {
  return Order.findById(id)
    .populate("items.product", "name images deliveryFeeInsideCity deliveryFeeOutsideCity")
    .populate("user", "name email");
}

// Admin-only free-text comments, never shown to the customer — see
// Order.ts's internalNoteComments field. Appends rather than replaces, so
// earlier context from other staff is never lost.
export const addOrderNote = async (req: AuthRequest, res: Response) => {
  validateControllerInput("addOrderNote", req);
  const { text } = req.body as { text?: string };
  if (!text?.trim()) return res.status(400).json({ message: "Note can't be empty" });
  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ message: "Order not found" });

  const staff = await User.findById(req.userId).select("name");
  order.internalNoteComments.push({ text: text.trim(), at: new Date(), by: staff?._id, byName: staff?.name });
  await order.save();
  res.json(await populatedOrder(order.id));
};

// An ad-hoc discount (and/or delivery-fee waiver) a permitted co-admin/admin
// types in for this one order — e.g. a goodwill gesture or a negotiated
// price, never a promo code. Gated by orders:discount (see orderRoutes.ts),
// a separate, opt-in grant from orders:manage, so only specifically
// authorized staff can apply one. A reason is required whenever the
// discount is actually changing anything, for the audit trail.
export const updateOrderDiscount = async (req: AuthRequest, res: Response) => {
  validateControllerInput("updateOrderDiscount", req);
  const { amount, waiveDelivery, reason } = req.body as { amount?: number; waiveDelivery?: boolean; reason?: string };
  const discountAmount = typeof amount === "number" && Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const waive = waiveDelivery === true;

  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ message: "Order not found" });

  if ((discountAmount > 0 || waive) && !reason?.trim()) {
    return res.status(400).json({ message: "A reason is required when applying a discount or waiving delivery" });
  }

  // Can't discount away more than the order is actually worth.
  const maxDiscount = order.itemsTotal + (waive ? order.deliveryFee : 0) - order.discount - order.preorderDiscount - order.firstOrderDiscount;
  if (discountAmount > Math.max(0, maxDiscount)) {
    return res.status(400).json({ message: "That discount is larger than the order total" });
  }

  order.adminDiscount = discountAmount;
  order.adminDiscountReason = discountAmount > 0 || waive ? reason?.trim() : undefined;
  order.deliveryFeeWaived = waive;
  order.totalAmount = Math.max(
    0,
    Math.round(
      (order.itemsTotal +
        (order.deliveryFeeWaived ? 0 : order.deliveryFee) -
        order.discount -
        order.preorderDiscount -
        order.firstOrderDiscount -
        order.adminDiscount) *
        100
    ) / 100
  );
  await order.save();
  res.json(await populatedOrder(order.id));
};

// Manual courier entry — works regardless of whether integrations/pathao.ts
// is configured, since the admin may have booked the pickup by hand (e.g.
// on Pathao's own merchant site) rather than through this site's "Book with
// Pathao" button. Clearing every field drops courierProvider too, so an
// order can go back to "no courier yet".
//
// A typed consignment number is tidied (utils/courierConsignment.ts), must
// not already be on another order, and — for Pathao, when it's connected —
// is checked with Pathao first: an unknown number is refused (most likely a
// typo), and a parcel for a different phone needs `confirmMismatch`. If
// Pathao can't be reached the number is saved unverified, to check later.
export const updateCourierInfo = async (req: AuthRequest, res: Response) => {
  validateControllerInput("updateCourierInfo", req);
  const { provider = "pathao", courierName, consignmentId, trackingStatus, note, confirmMismatch } = req.body as {
    provider?: "pathao" | "other";
    courierName?: string;
    consignmentId?: string;
    trackingStatus?: string;
    note?: string;
    confirmMismatch?: boolean;
  };
  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ message: "Order not found" });

  const consignment = consignmentId ? normalizeConsignmentId(consignmentId) : "";
  const hasAny = !!(consignment || trackingStatus?.trim() || note?.trim());
  if (consignment && !isValidConsignmentId(consignment)) {
    return res.status(400).json({ message: "A consignment number is only letters and digits — check what was pasted" });
  }
  if (hasAny && provider === "other" && !courierName?.trim()) {
    return res.status(400).json({ message: "Name the courier you booked with" });
  }
  if (consignment) {
    const inUse = await consignmentInUse(consignment, order._id);
    if (inUse) return res.status(409).json({ message: `This consignment number is already on ${inUse}` });
  }

  const changed = consignment !== (order.courierConsignmentId ?? "");
  let pathaoStatus: string | undefined;
  let verified = changed ? false : !!order.courierVerifiedAt;
  if (consignment && changed && provider === "pathao" && isPathaoConfigured()) {
    const lookup = await lookupPathaoConsignment(consignment);
    if (lookup.result === "not_found") {
      return res.status(400).json({ code: "CONSIGNMENT_NOT_FOUND", message: `Pathao has no parcel ${consignment} on this account — check for a typo` });
    }
    if (lookup.result === "found") {
      if (lookup.merchantOrderId && Types.ObjectId.isValid(lookup.merchantOrderId) && lookup.merchantOrderId !== order.id) {
        return res.status(409).json({ message: `Pathao says this parcel is for order #${lookup.merchantOrderId.slice(-6).toUpperCase()}` });
      }
      if (lookup.recipientPhone && !samePhone(lookup.recipientPhone, order.shippingAddress.phone) && !confirmMismatch) {
        return res.status(409).json({
          code: "COURIER_PHONE_MISMATCH",
          message: `Pathao has this parcel going to ${lookup.recipientPhone}, but this order's phone is ${order.shippingAddress.phone}`,
        });
      }
      pathaoStatus = lookup.orderStatus;
      verified = true;
    }
  }

  const byName = (await staffActor(req))?.name;
  order.courierProvider = hasAny ? provider : undefined;
  order.courierName = hasAny && provider === "other" ? courierName!.trim() : undefined;
  order.courierConsignmentId = consignment || undefined;
  if (consignment) order.courierAwaitingSince = undefined;
  order.courierVerifiedAt = consignment && provider === "pathao" && verified ? order.courierVerifiedAt ?? new Date() : undefined;
  if (changed && consignment && !order.courierBookedAt) order.courierBookedAt = new Date();
  if (trackingStatus?.trim() && trackingStatus.trim() !== order.courierTrackingStatus) {
    recordCourierStatus(order, { status: trackingStatus, source: "manual", kind: "manual", byName });
  } else if (pathaoStatus) {
    recordCourierStatus(order, { status: pathaoStatus, source: "pathao", kind: "refresh" });
    order.courierCheckedAt = new Date();
  } else if (!trackingStatus?.trim()) {
    order.courierTrackingStatus = undefined;
  }
  order.courierNote = note?.trim() || undefined;
  await order.save();
  res.json(await populatedOrder(order.id));
};

// Staff booked the parcel on Pathao's own site, pasting this order's id as
// the Merchant Order ID. Pathao's first status update (webhook) then fills
// in the consignment number by itself — nothing to type.
export const markBookedOnPathaoSite = async (req: AuthRequest, res: Response) => {
  validateControllerInput("markBookedOnPathaoSite", req);
  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ message: "Order not found" });
  if (order.courierConsignmentId) return res.status(409).json({ message: "This order already has a courier booking" });
  if (order.courierAwaitingSince) return res.json(await populatedOrder(order.id));

  order.courierProvider = "pathao";
  order.courierName = undefined;
  order.courierAwaitingSince = new Date();
  recordCourierStatus(order, { status: "Booked on Pathao's site — waiting for Pathao", source: "manual", kind: "manual", byName: (await staffActor(req))?.name });
  await order.save();
  res.json(await populatedOrder(order.id));
};

// Re-checks a saved Pathao number that couldn't be checked when it was
// typed (Pathao was unreachable then).
export const verifyCourierConsignment = async (req: AuthRequest, res: Response) => {
  validateControllerInput("verifyCourierConsignment", req);
  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ message: "Order not found" });
  if (!order.courierConsignmentId || order.courierProvider !== "pathao") {
    return res.status(409).json({ message: "This order has no Pathao consignment number to check" });
  }
  if (!isPathaoConfigured()) return res.status(400).json({ message: "Pathao isn't connected yet." });

  const lookup = await lookupPathaoConsignment(order.courierConsignmentId);
  if (lookup.result === "unreachable") return res.status(502).json({ message: "Couldn't reach Pathao — try again in a minute" });
  if (lookup.result === "not_found") {
    return res.status(400).json({ code: "CONSIGNMENT_NOT_FOUND", message: `Pathao has no parcel ${order.courierConsignmentId} — edit the number` });
  }
  order.courierVerifiedAt = new Date();
  recordCourierStatus(order, { status: lookup.orderStatus, source: "pathao", kind: "refresh" });
  order.courierCheckedAt = new Date();
  await order.save();
  res.json(await populatedOrder(order.id));
};

// Staff cancelled the parcel in Pathao's merchant panel (Pathao's API has no
// cancel), so drop the booking here and the order can be booked again. The
// courier history is kept, with a "Booking removed" entry.
export const removeCourierBooking = async (req: AuthRequest, res: Response) => {
  validateControllerInput("removeCourierBooking", req);
  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ message: "Order not found" });
  // Also undoes "booked on Pathao's site" while still waiting for Pathao.
  if (!order.courierConsignmentId && !order.courierAwaitingSince) return res.status(409).json({ message: "This order has no courier booking" });

  const removed = order.courierConsignmentId ?? "waiting for Pathao";
  recordCourierStatus(order, { status: `Booking removed (${removed})`, source: "manual", kind: "manual", byName: (await staffActor(req))?.name });
  order.courierProvider = undefined;
  order.courierName = undefined;
  order.courierAwaitingSince = undefined;
  order.courierVerifiedAt = undefined;
  order.courierConsignmentId = undefined;
  order.courierTrackingStatus = undefined;
  order.courierBookedAt = undefined;
  order.courierDeliveryFee = undefined;
  order.courierCheckedAt = undefined;
  // Removing the booking here *is* the manual courier cancellation the flag
  // was asking for.
  order.courierCancellationNeeded = undefined;
  await order.save();
  res.json(await populatedOrder(order.id));
};

export const listPathaoCities = async (_req: AuthRequest, res: Response) => {
  if (!isPathaoConfigured()) {
    return res.status(400).json({ message: "Pathao isn't connected yet — see server/.env.example's PATHAO_* vars." });
  }
  try {
    res.json(await getPathaoCities());
  } catch (err) {
    console.error("Pathao city list failed:", err);
    res.status(502).json({ message: (err as Error).message || "Couldn't load Pathao's city list" });
  }
};

export const listPathaoZones = async (req: AuthRequest, res: Response) => {
  validateControllerInput("listPathaoZones", req);
  if (!isPathaoConfigured()) {
    return res.status(400).json({ message: "Pathao isn't connected yet." });
  }
  try {
    res.json(await getPathaoZones(Number(req.params.cityId)));
  } catch (err) {
    console.error("Pathao zone list failed:", err);
    res.status(502).json({ message: (err as Error).message || "Couldn't load Pathao's zone list" });
  }
};

export const listPathaoAreas = async (req: AuthRequest, res: Response) => {
  validateControllerInput("listPathaoAreas", req);
  if (!isPathaoConfigured()) {
    return res.status(400).json({ message: "Pathao isn't connected yet." });
  }
  try {
    res.json(await getPathaoAreas(Number(req.params.zoneId)));
  } catch (err) {
    console.error("Pathao area list failed:", err);
    res.status(502).json({ message: (err as Error).message || "Couldn't load Pathao's area list" });
  }
};

// Books a real Pathao pickup for this order — only reachable once
// PATHAO_* env vars are set (see integrations/pathao.ts). The admin picks
// city/zone/area from Pathao's own location lists (fetched via the
// listPathao* endpoints above) since our zila/upazila strings don't map
// onto Pathao's location IDs. amount_to_collect is the order total for Cash
// on Delivery, 0 for anything already paid online.
export const bookPathaoOrder = async (req: AuthRequest, res: Response) => {
  validateControllerInput("bookPathaoOrder", req);
  if (!isPathaoConfigured()) {
    return res.status(400).json({
      message: "Pathao isn't connected yet — add PATHAO_* environment variables, or enter courier details manually.",
    });
  }

  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ message: "Order not found" });
  if (order.courierConsignmentId) {
    return res.status(400).json({ message: "This order already has a courier booking" });
  }
  if (order.courierAwaitingSince) {
    return res.status(409).json({ message: "This order was booked on Pathao's site and is waiting for Pathao — remove that first so it isn't booked twice" });
  }

  const { cityId, zoneId, areaId, weightKg, description, specialInstruction } = req.body as {
    cityId?: number;
    zoneId?: number;
    areaId?: number;
    weightKg?: number;
    description?: string;
    specialInstruction?: string;
  };
  if (!cityId || !zoneId || !weightKg) {
    return res.status(400).json({ message: "City, zone and item weight are required" });
  }

  try {
    const amountToCollect = order.paymentMethod === "cod" ? order.totalAmount : 0;
    const result = await createPathaoOrder({
      merchantOrderId: order.id,
      recipientName: order.shippingAddress.fullName,
      recipientPhone: order.shippingAddress.phone,
      recipientAddress: order.shippingAddress.addressLine,
      recipientCityId: cityId,
      recipientZoneId: zoneId,
      recipientAreaId: areaId,
      itemWeightKg: weightKg,
      itemQuantity: order.items.reduce((n, item) => n + item.quantity, 0),
      itemDescription: description,
      specialInstruction,
      amountToCollect,
    });

    order.courierProvider = "pathao";
    order.courierConsignmentId = result.consignmentId;
    order.courierName = undefined;
    order.courierVerifiedAt = new Date();
    order.courierBookedAt = new Date();
    if (result.deliveryFee !== undefined) order.courierDeliveryFee = result.deliveryFee;
    recordCourierStatus(order, { status: result.orderStatus, source: "pathao", kind: "booked", byName: (await staffActor(req))?.name });
    await order.save();
    res.json(await populatedOrder(order.id));
  } catch (err) {
    console.error("Pathao order creation failed:", err);
    res.status(502).json({
      message: (err as Error).message || "Couldn't book this order with Pathao — you can still enter it manually.",
    });
  }
};

export const refreshPathaoStatus = async (req: AuthRequest, res: Response) => {
  validateControllerInput("refreshPathaoStatus", req);
  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ message: "Order not found" });
  if (!order.courierConsignmentId) {
    return res.status(400).json({ message: "This order has no courier booking yet" });
  }
  if (!isPathaoConfigured()) {
    return res.status(400).json({ message: "Pathao isn't connected yet." });
  }

  try {
    const { orderStatus } = await getPathaoOrderStatus(order.courierConsignmentId);
    recordCourierStatus(order, { status: orderStatus, source: "pathao", kind: "refresh" });
    order.courierCheckedAt = new Date();
    await order.save();
    res.json(await populatedOrder(order.id));
  } catch (err) {
    console.error("Pathao status refresh failed:", err);
    res.status(502).json({ message: (err as Error).message || "Couldn't refresh this order's Pathao status" });
  }
};

// Applies one status to several orders at once — e.g. marking a batch
// "shipped" after handing them all to a courier in one trip. Reuses
// updateOrderStatus's per-order cancel/restock rule rather than a single
// updateMany, since restoring stock on cancel needs each order's own
// previous status checked individually.
export const bulkUpdateStatus = async (req: AuthRequest, res: Response) => {
  validateControllerInput("bulkUpdateStatus", req);
  const { ids, status } = req.body as { ids?: string[]; status?: string };
  if (!ids || ids.length === 0) {
    return res.status(400).json({ message: "No orders selected" });
  }
  if (!status || !ORDER_STATUSES.includes(status as (typeof ORDER_STATUSES)[number])) {
    return res.status(400).json({ message: "Invalid status" });
  }

  const orders = await Order.find({ _id: { $in: ids } });
  const actor = await staffActor(req);
  // Each order gets its own transaction via transitionOrder, so one order's
  // side effects (stock, promo, email) are never partial — but a plain loop
  // with no per-order try/catch used to mean one illegal transition (e.g. an
  // already-cancelled order mixed into a "mark shipped" batch) aborted the
  // whole request after earlier orders in the batch had *already* committed,
  // which the admin then saw reported as total failure with no indication
  // some orders really did change. Collect per-order results instead, so a
  // partial batch is reported as exactly that.
  const failed: { id: string; message: string }[] = [];
  for (const order of orders) {
    try {
      await transitionOrder(order.id, status as (typeof ORDER_STATUSES)[number], { actor });
    } catch (err) {
      failed.push({ id: order.id, message: (err as Error).message || "Failed to update" });
    }
  }

  const updated = await Order.find({ _id: { $in: ids } })
    .populate("items.product", "name images deliveryFeeInsideCity deliveryFeeOutsideCity")
    .populate("user", "name email");
  res.json({ updated, failed });
};
