import { Schema, model, Document, Types } from "mongoose";

// One option axis a customer picks from — "Size" with values S/M/L, "Weight"
// with 250g/500g/1kg. Order matters: it's the order the product page shows
// the pickers in and the order a variant's label is built in ("Black / L").
export interface IProductOption {
  name: string;
  values: string[];
}

export interface IVariantSelection {
  name: string;
  value: string;
}

// One buyable combination of option values — "Black / L" — with its own
// price and stock. Selections are a name/value array rather than a Map so
// option names never have to be valid Mongo keys (a "." or "$" in one would
// break a Map). See utils/productVariants.ts for how these are validated.
export interface IProductVariant {
  _id: Types.ObjectId;
  selections: IVariantSelection[];
  price: number;
  stock: number;
  sku?: string;
  // One of the product's own `images` URLs, shown when this variant is
  // picked — never an independent upload.
  image?: string;
  // Overrides the product's weightKg for the Pathao delivery quote (a 1kg
  // tub ships heavier than a 250g one). Absent = use the product's.
  weightKg?: number;
}

// Selling a product before it's in hand. While `enabled`, every variant of
// the product sells as a pre-order: stock isn't checked or decremented (there
// is none yet), `reserved` counts the units already promised instead, and
// the customer gets a discount that depends on how they pay — bigger for
// paying online up front than for Cash on Delivery. See utils/preorder.ts
// and orderController's computeOrderTotals.
export interface IProductPreorder {
  enabled: boolean;
  // Shown to customers as "ships around <date>". Optional — the admin may
  // not know it yet.
  shipDate?: Date;
  // Most units this pre-order will take across all orders. Absent = no cap.
  limit?: number;
  // Units on pre-orders placed (and not cancelled) since pre-order was last
  // switched on — only ever moved by orderController, never by the admin
  // form.
  reserved: number;
  codDiscountPercent: number;
  onlineDiscountPercent: number;
}

export interface IProduct extends Document {
  name: string;
  description: string;
  price: number;
  stock: number;
  category: string;
  images: string[];
  // Manually set by the admin, not computed from a courier's rates — there's
  // no shipping-provider integration, so these are just flat fees the admin
  // picks: one for delivery inside the city, one for outside it. See
  // docs/PROGRESS.md.
  deliveryFeeInsideCity: number;
  deliveryFeeOutsideCity: number;
  // Admin-picked, for the homepage's "Featured" section — not computed from
  // sales/clicks. See docs/PROGRESS.md.
  isFeatured: boolean;
  // Lets staff stage a product (or pull it down) without deleting it —
  // same convention as Banner/StoreLocation/Category's isActive. Posting
  // with this off still saves it to the dashboard, but the public shop/
  // product-detail routes never return it. Defaults true so every product
  // created before this field existed stays visible unchanged.
  isActive: boolean;
  // Used only to size a live Pathao delivery quote at checkout (item_weight
  // on their price-plan/order APIs) — never shown to the customer. Defaults
  // to 0.5kg, Pathao's own minimum, for products created before this field
  // existed. See integrations/pathao.ts.
  weightKg: number;
  // Empty for a simple product (one price, one stock — how every product
  // worked before variants existed, so old products need no migration).
  // When non-empty, `variants` holds the real prices/stock and the
  // top-level `price`/`stock` above become derived summaries — lowest
  // variant price ("from ৳X") and total stock across variants — kept in
  // sync by productController on every write and by orderController's
  // stock updates, so listing, filtering and stats keep working unchanged.
  options: IProductOption[];
  variants: Types.DocumentArray<IProductVariant>;
  preorder: IProductPreorder;
  // Admin-set priority for the shop page and the homepage's Featured
  // section — lower shows first, same convention as Category/Banner/
  // StoreLocation/Faq's `order`. Ties (including every product before this
  // field existed, all defaulting to 0) fall back to newest-first. A plain
  // number the admin types rather than up/down-arrow reordering since the
  // catalog is paginated/filtered/searched, unlike those small flat lists.
  displayOrder: number;
  // Staff-only comments (never shown to the customer) — a quick place to
  // keep answers to common questions about this specific product so any
  // admin/co-admin can copy-paste one back to a customer instead of typing
  // it out fresh each time. Appended, never overwritten, same shape and
  // reasoning as Order.ts's internalNoteComments. `select: false` (below)
  // keeps it out of the public `GET /products/:id` response.
  internalNoteComments: { _id?: Types.ObjectId; text: string; at: Date; by?: Types.ObjectId; byName?: string }[];
  createdAt: Date;
}

const optionSchema = new Schema<IProductOption>(
  {
    name: { type: String, required: true, trim: true },
    values: { type: [String], default: [] },
  },
  { _id: false }
);

const selectionSchema = new Schema<IVariantSelection>(
  {
    name: { type: String, required: true, trim: true },
    value: { type: String, required: true, trim: true },
  },
  { _id: false }
);

// Keeps its _id: carts, shared carts and orders reference a variant by it,
// so an edit that keeps a variant must keep its id too (productController
// passes existing ids back through).
const variantSchema = new Schema<IProductVariant>({
  selections: { type: [selectionSchema], default: [] },
  price: { type: Number, required: true, min: 0 },
  stock: { type: Number, required: true, min: 0, default: 0 },
  sku: { type: String, trim: true },
  image: { type: String },
  weightKg: { type: Number, min: 0.1 },
});

// Discount ceiling (percent) for either pre-order discount — anything higher
// is almost certainly a typo. Mirrored in frontend/src/views/ProductPreorderFields.tsx.
export const MAX_PREORDER_DISCOUNT_PERCENT = 90;

const preorderSchema = new Schema<IProductPreorder>(
  {
    enabled: { type: Boolean, default: false },
    shipDate: { type: Date },
    limit: { type: Number, min: 1 },
    reserved: { type: Number, min: 0, default: 0 },
    codDiscountPercent: { type: Number, min: 0, max: MAX_PREORDER_DISCOUNT_PERCENT, default: 0 },
    onlineDiscountPercent: { type: Number, min: 0, max: MAX_PREORDER_DISCOUNT_PERCENT, default: 0 },
  },
  { _id: false }
);

// Sanity ceiling on one product's flat delivery fee (BDT). Real couriers
// charge far less than this anywhere in Bangladesh, so a higher value is a
// typo (an extra digit) that would silently inflate every checkout that
// includes the product. Mirrored in frontend/src/views/ProductFormModal.tsx.
export const MAX_DELIVERY_FEE = 5000;
const deliveryFeeMax: [number, string] = [
  MAX_DELIVERY_FEE,
  `Delivery fee can't be more than ${MAX_DELIVERY_FEE} Tk`,
];

const productSchema = new Schema<IProduct>(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    stock: { type: Number, required: true, min: 0, default: 0 },
    category: { type: String, required: true, trim: true },
    images: { type: [String], default: [] },
    deliveryFeeInsideCity: { type: Number, required: true, min: 0, max: deliveryFeeMax, default: 0 },
    deliveryFeeOutsideCity: { type: Number, required: true, min: 0, max: deliveryFeeMax, default: 0 },
    isFeatured: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    weightKg: { type: Number, required: true, min: 0.1, default: 0.5 },
    options: { type: [optionSchema], default: [] },
    variants: { type: [variantSchema], default: [] },
    preorder: { type: preorderSchema, default: () => ({}) },
    displayOrder: { type: Number, default: 0 },
    internalNoteComments: {
      // Keeps its own _id (unlike every other subdocument array above) so a
      // single note can be deleted by id (`$pull`) without disturbing the
      // others or depending on array order.
      type: [
        new Schema({
          text: { type: String, required: true, trim: true, maxlength: 2000 },
          at: { type: Date, required: true },
          by: { type: Schema.Types.ObjectId, ref: "User" },
          byName: { type: String },
        }),
      ],
      default: [],
      select: false,
    },
  },
  { timestamps: true }
);

// Indexes for the shop/admin listing filters in productController.ts's
// getProducts (built by Mongoose on server start). Display order (then
// newest-first as a tiebreaker) is the default sort and the date-range
// filter; stock backs both the stock filter and the dashboard's low-stock
// list; featured feeds the homepage. Category and name aren't indexed:
// they're matched case-insensitively by regex, which a plain index can't
// serve.
productSchema.index({ isActive: 1, displayOrder: 1, createdAt: -1 });
productSchema.index({ displayOrder: 1, createdAt: -1 });
productSchema.index({ stock: 1 });
productSchema.index({ isFeatured: 1, displayOrder: 1, createdAt: -1 });

export const Product = model<IProduct>("Product", productSchema);
