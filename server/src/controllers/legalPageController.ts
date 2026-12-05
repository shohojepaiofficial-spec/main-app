import { Request, Response } from "express";
import { validateControllerInput } from "../middleware/controllerInput";
import { AuthRequest } from "../middleware/auth";
import { LegalPage, LEGAL_PAGE_SLUGS, LegalPageSlug, ILegalBlock } from "../models/LegalPage";
import { storeUploadedFile, deleteUploadedFile } from "../utils/upload";
import { recordAuditEvent } from "../utils/auditLog";
import { isSafeBannerHref } from "./bannerController";

const DEFAULT_TITLES: Record<LegalPageSlug, string> = {
  shipping: "Shipping & Delivery",
  returns: "Returns & Exchanges",
  privacy: "Privacy Policy",
  terms: "Terms of Service",
};

const isLegalPageSlug = (value: unknown): value is LegalPageSlug =>
  typeof value === "string" && (LEGAL_PAGE_SLUGS as readonly string[]).includes(value);

const shapePage = (page: InstanceType<typeof LegalPage>) => ({
  slug: page.slug,
  title: page.title,
  blocks: page.blocks,
  updatedAt: page.updatedAt,
});

// Every image/url a block can reference, so the caller can diff an old vs.
// new block list and clean up anything no longer used (same convention as
// SitePopup's single image).
const blockImageUrls = (blocks: ILegalBlock[]): string[] =>
  blocks.filter((block) => block.type === "image" && block.url).map((block) => block.url!);

// Public — the live page at /shipping, /returns, /privacy, /terms. `null`
// means "not customized yet"; the page component falls back to its own
// built-in default copy in that case.
export const getLegalPage = async (req: Request, res: Response) => {
  const { slug } = req.params;
  if (!isLegalPageSlug(slug)) return res.status(404).json({ message: "Not found" });
  const page = await LegalPage.findOne({ slug });
  res.json(page ? shapePage(page) : null);
};

// Staff (pages:manage) — lightweight list for the /admin/legal-pages index:
// just enough to show which of the four pages has been customized, without
// pulling every page's full block content (images included) into one
// response — that's what made the old single-page editor slow.
export const getAllLegalPages = async (_req: AuthRequest, res: Response) => {
  const pages = await LegalPage.find().select("slug title updatedAt");
  const bySlug = new Map(pages.map((page) => [page.slug, page]));
  res.json(
    LEGAL_PAGE_SLUGS.map((slug) => {
      const page = bySlug.get(slug);
      return {
        slug,
        title: page?.title ?? DEFAULT_TITLES[slug],
        isCustomized: !!page,
        updatedAt: page?.updatedAt,
      };
    })
  );
};

// Staff (pages:manage) — one page's full content, for its own edit screen.
export const getLegalPageForEdit = async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  if (!isLegalPageSlug(slug)) return res.status(404).json({ message: "Not found" });
  const page = await LegalPage.findOne({ slug });
  res.json(
    page
      ? { ...shapePage(page), isCustomized: true }
      : { slug, title: DEFAULT_TITLES[slug], blocks: [{ type: "text", text: "" }], isCustomized: false }
  );
};

const LINK_RULE = "Links must be a page on this site (starting with /) or an https:// address";

function normalizeBlocks(raw: unknown): { blocks: ILegalBlock[] } | { error: string } {
  if (!Array.isArray(raw) || raw.length === 0) return { error: "Add at least one block" };
  if (raw.length > 50) return { error: "At most 50 blocks are allowed" };

  const blocks: ILegalBlock[] = [];
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null) return { error: "Invalid block" };
    const { type } = entry as { type?: unknown };

    if (type === "text") {
      const text = typeof (entry as { text?: unknown }).text === "string" ? (entry as { text: string }).text.trim() : "";
      if (!text || text.length > 5_000) return { error: "Each text block needs 1 to 5,000 characters" };
      blocks.push({ type: "text", text });
    } else if (type === "image") {
      const url = typeof (entry as { url?: unknown }).url === "string" ? (entry as { url: string }).url.trim() : "";
      const alt = typeof (entry as { alt?: unknown }).alt === "string" ? (entry as { alt: string }).alt.trim() : "";
      if (!url || !isSafeBannerHref(url)) return { error: "Each image block needs an uploaded image" };
      if (alt.length > 200) return { error: "Image descriptions can be at most 200 characters" };
      blocks.push({ type: "image", url, alt: alt || undefined });
    } else if (type === "button") {
      const label = typeof (entry as { label?: unknown }).label === "string" ? (entry as { label: string }).label.trim() : "";
      const href = typeof (entry as { href?: unknown }).href === "string" ? (entry as { href: string }).href.trim() : "";
      if (!label || label.length > 80) return { error: "Each button needs a label up to 80 characters" };
      if (!href || !isSafeBannerHref(href)) return { error: `Each button needs a link. ${LINK_RULE}` };
      blocks.push({ type: "button", label, href });
    } else {
      return { error: "Unknown block type" };
    }
  }
  return { blocks };
}

export const updateLegalPage = async (req: AuthRequest, res: Response) => {
  validateControllerInput("updateLegalPage", req);
  const { slug } = req.params;
  if (!isLegalPageSlug(slug)) return res.status(400).json({ message: "Invalid page" });

  const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
  if (title.length < 2 || title.length > 200) return res.status(400).json({ message: "Title must be 2 to 200 characters" });

  const normalized = normalizeBlocks(req.body.blocks);
  if ("error" in normalized) return res.status(400).json({ message: normalized.error });

  const current = await LegalPage.findOne({ slug });
  const updated = await LegalPage.findOneAndUpdate(
    { slug },
    { $set: { title, blocks: normalized.blocks } },
    { upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true }
  );
  if (!updated) throw new Error("Legal page update did not complete");

  await recordAuditEvent({
    actorId: req.userId!, action: current ? "updated" : "created", entityType: "legalPage",
    entityId: updated.id, entityName: updated.title,
    before: current?.toObject(), after: updated.toObject(),
  });
  res.json(shapePage(updated));

  // Only drop images that were dropped from the page, and only once the
  // new content has actually saved (mirrors SitePopup's image cleanup).
  const keptUrls = new Set(blockImageUrls(normalized.blocks));
  const removedUrls = current ? blockImageUrls(current.blocks).filter((url) => !keptUrls.has(url)) : [];
  await Promise.all(removedUrls.map((url) => deleteUploadedFile(url)));
};

// Deletes the customization, so the page falls back to its built-in default
// copy again — not a real "delete" from the admin's point of view, more a
// reset, but modeled as removing the override document that was layered on.
export const resetLegalPage = async (req: AuthRequest, res: Response) => {
  validateControllerInput("resetLegalPage", req);
  const { slug } = req.params;
  if (!isLegalPageSlug(slug)) return res.status(400).json({ message: "Invalid page" });

  const current = await LegalPage.findOneAndDelete({ slug });
  if (current) {
    await recordAuditEvent({
      actorId: req.userId!, action: "deleted", entityType: "legalPage",
      entityId: current.id, entityName: current.title, before: current.toObject(),
    });
    await Promise.all(blockImageUrls(current.blocks).map((url) => deleteUploadedFile(url)));
  }
  res.json({ message: "Reset to default" });
};

// Staff (pages:manage) — uploads one image for use in a block; returns its
// URL for the editor to insert, same shape every other image upload in the
// app ends up with (storeUploadedFile's Cloudinary or local /uploads/ URL).
export const uploadLegalPageImage = async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  if (!isLegalPageSlug(slug)) return res.status(400).json({ message: "Invalid page" });
  const file = req.file as Express.Multer.File | undefined;
  if (!file) return res.status(400).json({ message: "No image provided" });
  const url = await storeUploadedFile(file);
  res.json({ url });
};
