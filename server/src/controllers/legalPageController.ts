import { Request, Response } from "express";
import { validateControllerInput } from "../middleware/controllerInput";
import { AuthRequest } from "../middleware/auth";
import { LegalPage, LEGAL_PAGE_SLUGS, LegalPageSlug } from "../models/LegalPage";
import { recordAuditEvent } from "../utils/auditLog";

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
  content: page.content,
  updatedAt: page.updatedAt,
});

// Public — the live page at /shipping, /returns, /privacy, /terms. `null`
// means "not customized yet"; the page component falls back to its own
// built-in default copy in that case.
export const getLegalPage = async (req: Request, res: Response) => {
  const { slug } = req.params;
  if (!isLegalPageSlug(slug)) return res.status(404).json({ message: "Not found" });
  const page = await LegalPage.findOne({ slug });
  res.json(page ? shapePage(page) : null);
};

// Staff (pages:manage) — always all four, with `isCustomized` so the admin
// screen can show "using default content" for ones nobody has edited yet.
export const getAllLegalPages = async (_req: AuthRequest, res: Response) => {
  const pages = await LegalPage.find();
  const bySlug = new Map(pages.map((page) => [page.slug, page]));
  res.json(
    LEGAL_PAGE_SLUGS.map((slug) => {
      const page = bySlug.get(slug);
      return {
        slug,
        title: page?.title ?? DEFAULT_TITLES[slug],
        content: page?.content ?? "",
        isCustomized: !!page,
        updatedAt: page?.updatedAt,
      };
    })
  );
};

function parseFields(body: { title?: unknown; content?: unknown }) {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const content = typeof body.content === "string" ? body.content.trim() : "";
  if (title.length < 2 || title.length > 200) return { error: "Title must be 2 to 200 characters" };
  if (content.length < 2 || content.length > 20_000) return { error: "Content must be 2 to 20,000 characters" };
  return { title, content };
}

export const updateLegalPage = async (req: AuthRequest, res: Response) => {
  validateControllerInput("updateLegalPage", req);
  const { slug } = req.params;
  if (!isLegalPageSlug(slug)) return res.status(400).json({ message: "Invalid page" });
  const fields = parseFields(req.body);
  if ("error" in fields) return res.status(400).json({ message: fields.error });

  const current = await LegalPage.findOne({ slug });
  const updated = await LegalPage.findOneAndUpdate(
    { slug },
    { $set: fields },
    { upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true }
  );
  if (!updated) throw new Error("Legal page update did not complete");

  await recordAuditEvent({
    actorId: req.userId!, action: current ? "updated" : "created", entityType: "legalPage",
    entityId: updated.id, entityName: updated.title,
    before: current?.toObject(), after: updated.toObject(),
  });
  res.json(shapePage(updated));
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
  }
  res.json({ message: "Reset to default" });
};
