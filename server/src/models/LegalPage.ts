import { Schema, model, Document } from "mongoose";

// The four storefront policy pages (Footer.tsx), editable at
// /admin/legal-pages instead of only in code. Each slug is a fixed,
// pre-known page — there's no add/delete/reorder like Faq/StoreLocation,
// just "customize this one or leave it on the built-in default text".
export const LEGAL_PAGE_SLUGS = ["about", "shipping", "returns", "privacy", "terms"] as const;
export type LegalPageSlug = (typeof LEGAL_PAGE_SLUGS)[number];

// A page's content is an ordered list of blocks rather than one free-text
// field, so a page can mix paragraphs with an image or a CTA button (not
// just text) — see legalPageController.ts#normalizeBlocks for what's
// actually required per type. Rendered by views/LegalPageContent.tsx.
export const LEGAL_BLOCK_TYPES = ["text", "image", "button"] as const;
export type LegalBlockType = (typeof LEGAL_BLOCK_TYPES)[number];

export interface ILegalBlock {
  type: LegalBlockType;
  text?: string;
  url?: string;
  alt?: string;
  label?: string;
  href?: string;
}

const legalBlockSchema = new Schema<ILegalBlock>(
  {
    type: { type: String, enum: LEGAL_BLOCK_TYPES, required: true },
    text: { type: String, trim: true, maxlength: 5_000 },
    url: { type: String, trim: true, maxlength: 500 },
    alt: { type: String, trim: true, maxlength: 200 },
    label: { type: String, trim: true, maxlength: 80 },
    href: { type: String, trim: true, maxlength: 500 },
  },
  { _id: false }
);

export interface ILegalPage extends Document {
  slug: LegalPageSlug;
  title: string;
  blocks: ILegalBlock[];
  updatedAt: Date;
}

const legalPageSchema = new Schema<ILegalPage>(
  {
    slug: { type: String, enum: LEGAL_PAGE_SLUGS, required: true, unique: true },
    title: { type: String, required: true, trim: true, minlength: 2, maxlength: 200 },
    blocks: {
      type: [legalBlockSchema],
      required: true,
      validate: {
        validator: (value: ILegalBlock[]) => value.length > 0 && value.length <= 50,
        message: "A page needs between 1 and 50 blocks",
      },
    },
  },
  { timestamps: { createdAt: false, updatedAt: true } }
);

export const LegalPage = model<ILegalPage>("LegalPage", legalPageSchema);
