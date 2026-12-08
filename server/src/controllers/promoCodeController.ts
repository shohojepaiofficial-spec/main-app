import { validateControllerInput } from "../middleware/controllerInput";
import { Request, Response } from "express";
import { PromoCode, DiscountType, PromoScope, getPromoProductIds } from "../models/PromoCode";
import { Product } from "../models/Product";
import { isNonEmptyString } from "../utils/validate";
import { promoFullyUsed } from "../utils/promoUsage";

const shapePromo = (promo: InstanceType<typeof PromoCode>) => {
  const productIds = getPromoProductIds(promo);
  return {
    id: promo.id,
    code: promo.code,
    discountType: promo.discountType,
    value: promo.value,
    scope: promo.scope,
    // The first one, kept for callers that only ever need one representative
    // product (ad/campaign deep links) — full set is in `products` below.
    productId: productIds[0],
    isActive: promo.isActive,
    expiresAt: promo.expiresAt,
    showOnSite: promo.showOnSite ?? false,
    maxUses: promo.maxUses ?? null,
    maxUsesPerCustomer: promo.maxUsesPerCustomer ?? null,
    usedCount: promo.usedCount ?? 0,
    createdAt: promo.createdAt,
  };
};

export const getPromoCodes = async (_req: Request, res: Response) => {
  const promos = await PromoCode.find().sort({ createdAt: -1 });
  const allProductIds = [...new Set(promos.flatMap(getPromoProductIds))];
  const products = await Product.find({ _id: { $in: allProductIds } });
  const nameById = new Map(products.map((p) => [p.id as string, p.name as string]));

  res.json(
    promos.map((promo) => ({
      ...shapePromo(promo),
      // Paired by id rather than two parallel arrays — a deleted product is
      // just dropped from this list (not left as a name-less gap that a
      // naive zip of separate id/name arrays could misalign).
      products: getPromoProductIds(promo)
        .map((id) => ({ id, name: nameById.get(id) }))
        .filter((p): p is { id: string; name: string } => !!p.name),
    }))
  );
};

// Public — feeds on-site promo discovery: a sitewide announcement strip
// (scope "all") and per-product "use code X for Y% off" badges (scope
// "product"). Only codes staff marked "show on site" are listed (SEC-22):
// a code made for one customer, or a test code, never appears here.
// Deliberately minimal shape — nothing an admin needs but a customer doesn't.
export const getActivePromoCodes = async (_req: Request, res: Response) => {
  const now = new Date();
  const promos = await PromoCode.find({
    isActive: true,
    showOnSite: true,
    $or: [{ expiresAt: { $exists: false } }, { expiresAt: null }, { expiresAt: { $gt: now } }],
  });

  res.json(
    promos.filter((promo) => !promoFullyUsed(promo)).map((promo) => ({
      code: promo.code,
      discountType: promo.discountType,
      value: promo.value,
      scope: promo.scope,
      productIds: getPromoProductIds(promo),
    }))
  );
};

const validateInput = (body: Record<string, unknown>) => {
  const { code, discountType, value, scope, productIds, isActive, expiresAt, showOnSite, maxUses, maxUsesPerCustomer } = body as {
    code?: string;
    discountType?: DiscountType;
    value?: number;
    scope?: PromoScope;
    productIds?: string[];
    isActive?: boolean;
    expiresAt?: string | null;
    showOnSite?: boolean;
    maxUses?: number | null;
    maxUsesPerCustomer?: number | null;
  };

  if (!isNonEmptyString(code)) return { error: "Code is required" };
  if (discountType !== "percentage" && discountType !== "flat") {
    return { error: "discountType must be 'percentage' or 'flat'" };
  }
  if (typeof value !== "number" || value < 0) return { error: "value must be a positive number" };
  if (discountType === "percentage" && value > 100) {
    return { error: "A percentage discount can't exceed 100" };
  }
  if (scope !== "all" && scope !== "product") return { error: "scope must be 'all' or 'product'" };
  if (scope === "product" && !productIds?.length) {
    return { error: "Pick at least one product when scope is 'product'" };
  }

  return {
    data: {
      code: code.trim().toUpperCase(),
      discountType,
      value,
      scope,
      products: scope === "product" ? productIds : undefined,
      isActive: isActive ?? true,
      expiresAt: expiresAt ? new Date(expiresAt) : undefined,
      showOnSite: showOnSite === true,
      maxUses: maxUses ?? undefined,
      maxUsesPerCustomer: maxUsesPerCustomer ?? undefined,
    },
  };
};

export const createPromoCode = async (req: Request, res: Response) => {
  validateControllerInput("createPromoCode", req);
  const { data, error } = validateInput(req.body);
  if (error) return res.status(400).json({ message: error });

  const existing = await PromoCode.findOne({ code: data!.code });
  if (existing) return res.status(409).json({ message: "That code already exists" });

  const promo = await PromoCode.create(data!);
  res.status(201).json(shapePromo(promo));
};

export const updatePromoCode = async (req: Request, res: Response) => {
  validateControllerInput("updatePromoCode", req);
  const { data, error } = validateInput(req.body);
  if (error) return res.status(400).json({ message: error });

  const existing = await PromoCode.findOne({ code: data!.code, _id: { $ne: req.params.id } });
  if (existing) return res.status(409).json({ message: "That code already exists" });

  // A field left empty on the form (no expiry, no limit) is removed, not kept.
  const set = Object.fromEntries(Object.entries(data!).filter(([, v]) => v !== undefined));
  // "product" (the deprecated singular field) is always unset on update —
  // an edit always writes the current `products` array, so any leftover
  // legacy field from before this change should stop shadowing it.
  const unset = Object.fromEntries(
    [...(["expiresAt", "maxUses", "maxUsesPerCustomer", "products"] as const).filter((k) => data![k] === undefined), "product"].map((k) => [k, 1])
  );
  const promo = await PromoCode.findByIdAndUpdate(req.params.id, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) }, {
    returnDocument: "after",
    runValidators: true,
  });
  if (!promo) return res.status(404).json({ message: "Promo code not found" });
  res.json(shapePromo(promo));
};

export const deletePromoCode = async (req: Request, res: Response) => {
  validateControllerInput("deletePromoCode", req);
  const promo = await PromoCode.findByIdAndDelete(req.params.id);
  if (!promo) return res.status(404).json({ message: "Promo code not found" });
  res.json({ message: "Promo code deleted" });
};

// Public — anyone (including guests) can check a code, both for the manual
// "enter a promo code" box and for a code auto-applied from a shared/banner
// link (see frontend's PromoAutoApply). Only confirms the code's terms; the
// actual discount math happens client-side against the cart, which is
// client-only state (see docs/ARCHITECTURE.md's Auth section for the same
// pattern elsewhere — nothing server-side to check it against yet).
export const validatePromoCode = async (req: Request, res: Response) => {
  validateControllerInput("validatePromoCode", req);
  const { code, productId } = req.body as { code?: string; productId?: string };
  if (!isNonEmptyString(code)) return res.status(400).json({ message: "code is required" });

  const promo = await PromoCode.findOne({ code: code.trim().toUpperCase() });
  if (!promo || !promo.isActive) {
    return res.status(404).json({ message: "Invalid or expired promo code" });
  }
  if (promo.expiresAt && promo.expiresAt.getTime() < Date.now()) {
    return res.status(404).json({ message: "Invalid or expired promo code" });
  }
  if (promoFullyUsed(promo)) {
    return res.status(409).json({ message: "This promo code has been fully used" });
  }
  // Only enforce the product match when a productId was actually given (e.g.
  // applying from that product's page). Applying from the cart's generic
  // promo box omits it — the client checks the returned productIds against
  // what's actually in the cart itself instead.
  if (promo.scope === "product" && productId !== undefined && !getPromoProductIds(promo).includes(productId)) {
    return res.status(400).json({ message: "This code doesn't apply to that product" });
  }

  res.json({
    code: promo.code,
    discountType: promo.discountType,
    value: promo.value,
    scope: promo.scope,
    productIds: getPromoProductIds(promo),
  });
};
