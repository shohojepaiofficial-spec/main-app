import { Schema, model, Document, Types } from "mongoose";

export type DiscountType = "percentage" | "flat";
export type PromoScope = "all" | "product";

export interface IPromoCode extends Document {
  code: string;
  discountType: DiscountType;
  // A percentage (0-100) or a flat currency amount, depending on discountType.
  value: number;
  scope: PromoScope;
  // Current field — one or more products, required (non-empty) when
  // scope === "product". Use getPromoProductIds() to read this, not
  // `products`/`product` directly — it also covers `product` below.
  products?: Types.ObjectId[];
  // Deprecated: the old single-product field, from before a code could
  // target more than one product. Left in place (never written by new
  // code) purely so promo codes created before this change keep working
  // without a data migration — getPromoProductIds() falls back to it.
  product?: Types.ObjectId;
  isActive: boolean;
  expiresAt?: Date;
  // Listed publicly (announcement strip, product badges) only when true.
  // Off by default, so a code meant for one person stays private (SEC-22).
  showOnSite: boolean;
  // Optional caps, checked when an order is placed (utils/promoUsage.ts).
  maxUses?: number;
  maxUsesPerCustomer?: number;
  // Orders currently holding a use; a cancelled order gives its use back.
  usedCount: number;
  createdAt: Date;
}

const promoCodeSchema = new Schema<IPromoCode>(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    discountType: { type: String, enum: ["percentage", "flat"], required: true },
    value: { type: Number, required: true, min: 0 },
    scope: { type: String, enum: ["all", "product"], required: true, default: "all" },
    products: { type: [{ type: Schema.Types.ObjectId, ref: "Product" }], default: undefined },
    product: { type: Schema.Types.ObjectId, ref: "Product" },
    isActive: { type: Boolean, default: true },
    expiresAt: { type: Date },
    showOnSite: { type: Boolean, default: false },
    maxUses: { type: Number, min: 1 },
    maxUsesPerCustomer: { type: Number, min: 1 },
    usedCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

promoCodeSchema.pre("validate", function () {
  if (this.discountType === "percentage" && this.value > 100) {
    this.invalidate("value", "A percentage discount can't exceed 100");
  }
  if (this.scope === "product" && !this.product && !this.products?.length) {
    this.invalidate("products", "At least one product is required when scope is 'product'");
  }
});

export const PromoCode = model<IPromoCode>("PromoCode", promoCodeSchema);

// The one place that reads which product(s) a promo targets — covers both
// the current `products` array and the deprecated single `product` field,
// so every caller (checkout matching, admin display, banner inference) sees
// a consistent list regardless of which a given document has.
export function getPromoProductIds(promo: Pick<IPromoCode, "products" | "product">): string[] {
  if (promo.products?.length) return promo.products.map((id) => id.toString());
  if (promo.product) return [promo.product.toString()];
  return [];
}
