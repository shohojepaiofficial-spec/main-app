import { Schema, model, Document, Types } from "mongoose";

// What the ad's content was generated from — purely informational (shows up
// as a badge in the admin list), doesn't gate anything.
export type AdSourceType = "product" | "promotion" | "custom";

export type AdPlatform = "facebook" | "instagram";

// "not_connected" = this platform's API keys aren't set in the server's
// env yet (see integrations/meta.ts) — distinct from
// "failed" (keys are there, the API call itself rejected it) so the admin
// list can tell "you haven't set this up" apart from "something's wrong".
export type AdPlatformStatus = "pending" | "posted" | "failed" | "not_connected";

export interface IAdPlatformResult {
  platform: AdPlatform;
  status: AdPlatformStatus;
  postedAt?: Date;
  externalPostId?: string;
  errorMessage?: string;
}

export interface IAd extends Document {
  title: string;
  sourceType: AdSourceType;
  product?: Types.ObjectId;
  promoCode?: Types.ObjectId;
  caption: string;
  // Relative /uploads paths (or Cloudinary URLs), same convention as
  // Product/Banner images. Order matters — it's also carousel order on
  // Facebook/Instagram. More than one enables a carousel post instead of a
  // single-photo one (see integrations/meta.ts).
  images: string[];
  // The subset of `images` uploaded specifically for this ad (createAd/
  // updateAd received files); the rest were borrowed from a product's/
  // promo's product's existing photos. Deleting the ad (or replacing an
  // image) should only ever delete its own uploads — a borrowed image is
  // still in use by that product.
  ownedImages: string[];
  link?: string;
  platforms: AdPlatform[];
  results: IAdPlatformResult[];
  createdBy: Types.ObjectId;
  createdAt: Date;
}

const resultSchema = new Schema<IAdPlatformResult>(
  {
    platform: { type: String, enum: ["facebook", "instagram"], required: true },
    status: {
      type: String,
      enum: ["pending", "posted", "failed", "not_connected"],
      default: "pending",
    },
    postedAt: { type: Date },
    externalPostId: { type: String },
    errorMessage: { type: String },
  },
  { _id: false }
);

const adSchema = new Schema<IAd>(
  {
    title: { type: String, required: true, trim: true },
    sourceType: { type: String, enum: ["product", "promotion", "custom"], required: true },
    product: { type: Schema.Types.ObjectId, ref: "Product" },
    promoCode: { type: Schema.Types.ObjectId, ref: "PromoCode" },
    caption: { type: String, required: true, trim: true },
    images: { type: [String], default: [] },
    ownedImages: { type: [String], default: [] },
    link: { type: String, trim: true },
    platforms: { type: [String], enum: ["facebook", "instagram"], default: [] },
    results: { type: [resultSchema], default: [] },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const Ad = model<IAd>("Ad", adSchema);
