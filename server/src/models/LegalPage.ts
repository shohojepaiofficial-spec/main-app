import { Schema, model, Document } from "mongoose";

// The four storefront policy pages (Footer.tsx), editable at
// /admin/legal-pages instead of only in code. Each slug is a fixed,
// pre-known page — there's no add/delete/reorder like Faq/StoreLocation,
// just "customize this one or leave it on the built-in default text".
export const LEGAL_PAGE_SLUGS = ["shipping", "returns", "privacy", "terms"] as const;
export type LegalPageSlug = (typeof LEGAL_PAGE_SLUGS)[number];

export interface ILegalPage extends Document {
  slug: LegalPageSlug;
  title: string;
  content: string;
  updatedAt: Date;
}

const legalPageSchema = new Schema<ILegalPage>(
  {
    slug: { type: String, enum: LEGAL_PAGE_SLUGS, required: true, unique: true },
    title: { type: String, required: true, trim: true, minlength: 2, maxlength: 200 },
    content: { type: String, required: true, trim: true, minlength: 2, maxlength: 20_000 },
  },
  { timestamps: { createdAt: false, updatedAt: true } }
);

export const LegalPage = model<ILegalPage>("LegalPage", legalPageSchema);
