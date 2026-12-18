import { validateControllerInput } from "../middleware/controllerInput";
import { Request, Response } from "express";
import { productInput } from "../middleware/requestValidation";
import { Product, IProduct } from "../models/Product";
import { User } from "../models/User";
import { Category } from "../models/Category";
import { productCountsByCategory, resolveCategoryName } from "../utils/categories";
import { storeUploadedFile, deleteUploadedFile } from "../utils/upload";
import { escapeRegex } from "../utils/regex";
import { normalizeVariantInput, presetOptionsForCategory, summarizeVariants } from "../utils/productVariants";
import { normalizePreorderInput, preorderUpdate } from "../utils/preorder";
import mongoose from "mongoose";
import { AuthRequest } from "../middleware/auth";
import { recordAuditEvent } from "../utils/auditLog";
import { recordStockMovements, stockAdjustments } from "../utils/stockLedger";
import { LOW_STOCK_THRESHOLD, lowStockFilter, lowStockRows } from "../utils/lowStock";
import { StockMovement } from "../models/StockMovement";

const DEFAULT_PAGE_SIZE = 12;

export const getProducts = async (req: Request, res: Response) => {
  validateControllerInput("getProducts", req);
  const { category, search, excludeId, featured, stockStatus, deliveryType, dateFrom, dateTo } = req.query as Record<
    string,
    string | undefined
  >;
  const filter: Record<string, unknown> = {};

  // `Product.category` is still free text (no separate Category collection —
  // see docs/PROGRESS.md), so "Shoes" and "shoes" are only the same category
  // if matching treats them that way.
  if (category) {
    filter.category = { $regex: `^${escapeRegex(category)}$`, $options: "i" };
  }
  if (search) filter.name = { $regex: escapeRegex(search), $options: "i" };
  if (excludeId) filter._id = { $ne: excludeId };
  if (featured === "true") filter.isFeatured = true;

  // Staff with products:manage can ask for every product (live or not) via
  // ?includeInactive=true, e.g. Manage Products. Everyone else — the
  // storefront, and a staff request without that flag — only ever sees
  // live ones, same convention as Banner/StoreLocation/Category.
  let canSeeInactive = false;
  if (req.query.includeInactive === "true" && (req as AuthRequest).userId) {
    const staff = await User.findById((req as AuthRequest).userId).select("role permissions");
    canSeeInactive = !!staff && (staff.role === "admin" || (staff.role === "coadmin" && staff.permissions.includes("products:manage")));
  }
  if (!canSeeInactive) filter.isActive = true;

  if (stockStatus === "out_of_stock") {
    filter.stock = 0;
  } else if (stockStatus === "low_stock") {
    // Per variant: a product whose one size is low counts, even with a big total.
    filter.stock = { $gt: 0 };
    filter.$and = [lowStockFilter];
  } else if (stockStatus === "in_stock") {
    filter.stock = { $gt: LOW_STOCK_THRESHOLD };
    filter.$nor = lowStockFilter.$or;
  }

  if (deliveryType === "free") {
    filter.deliveryFeeInsideCity = 0;
    filter.deliveryFeeOutsideCity = 0;
  } else if (deliveryType === "paid") {
    filter.$or = [{ deliveryFeeInsideCity: { $gt: 0 } }, { deliveryFeeOutsideCity: { $gt: 0 } }];
  }

  if (dateFrom || dateTo) {
    const createdAt: Record<string, Date> = {};
    if (dateFrom) createdAt.$gte = new Date(dateFrom);
    if (dateTo) {
      // Inclusive of the whole end day, not just midnight at its start.
      const end = new Date(dateTo);
      end.setHours(23, 59, 59, 999);
      createdAt.$lte = end;
    }
    filter.createdAt = createdAt;
  }

  const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
  const limit = Math.min(48, Math.max(1, parseInt(req.query.limit as string, 10) || DEFAULT_PAGE_SIZE));

  const [items, total] = await Promise.all([
    Product.find(filter)
      .sort({ displayOrder: 1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Product.countDocuments(filter),
  ]);

  res.json({ items, total, page, totalPages: Math.max(1, Math.ceil(total / limit)) });
};

// Lightweight, quick-glance numbers for the admin dashboard overview — this
// only needs products:manage, not analytics:manage, so a products-only
// coadmin still gets a useful home screen without the full analytics grant.
// Low stock is counted per variant (utils/lowStock.ts): each low variant is
// its own row, so "Hoodie, Black / L: 2 left" shows even if other sizes are full.
export const getProductStats = async (_req: Request, res: Response) => {
  const [totalProducts, candidates] = await Promise.all([
    Product.countDocuments(),
    Product.find(lowStockFilter).select("name stock variants._id variants.selections variants.stock").lean(),
  ]);
  const rows = lowStockRows(candidates);

  res.json({ totalProducts, lowStockCount: rows.length, lowStockProducts: rows.slice(0, 5) });
};

const HISTORY_PAGE_SIZE = 20;

// Stock ledger for one product (WORK-09), newest first. Staff edits show who
// made them; sales, cancellations and returns link to their order.
export const getStockHistory = async (req: AuthRequest, res: Response) => {
  validateControllerInput("getStockHistory", req);
  const page = Math.max(1, Math.min(1000, Number.parseInt(String(req.query.page ?? "1"), 10) || 1));
  const filter = { product: req.params.id };
  const [items, total] = await Promise.all([
    StockMovement.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * HISTORY_PAGE_SIZE)
      .limit(HISTORY_PAGE_SIZE)
      .populate("actor", "name")
      .lean(),
    StockMovement.countDocuments(filter),
  ]);
  res.json({ items, total, page, totalPages: Math.max(1, Math.ceil(total / HISTORY_PAGE_SIZE)) });
};

type NoteComment = IProduct["internalNoteComments"][number];

// Reads the raw (lean) comments array and persists a real `_id` onto any
// entry still missing one — notes saved before 2026-12-10 (when the schema
// still had `_id: false`) have none stored at all. This has to work on the
// *raw* data, not a hydrated Mongoose document: Mongoose auto-generates an
// `_id` in memory every time it hydrates a subdocument array whose stored
// data has none, so `comment._id` on a loaded document always looks
// present — just a different throwaway value on every request — which
// silently defeated the first version of this backfill (delete never
// matched anything, with no error either way). Returns the corrected list.
async function readAndBackfillNotes(productId: string): Promise<NoteComment[] | null> {
  const product = await Product.findById(productId).select("+internalNoteComments").lean();
  if (!product) return null;
  const comments = product.internalNoteComments as NoteComment[];
  let changed = false;
  const backfilled = comments.map((comment) => {
    if (comment._id) return comment;
    changed = true;
    return { ...comment, _id: new mongoose.Types.ObjectId() };
  });
  if (changed) await Product.updateOne({ _id: productId }, { $set: { internalNoteComments: backfilled } });
  return backfilled;
}

// Staff-only comments for one product, never shown to the customer — see
// Product.ts's internalNoteComments field. The field is `select: false`, so
// the public GET /products/:id route (no auth) never pulls it back; only
// these three staff-gated endpoints ever do.
export const getProductNotes = async (req: AuthRequest, res: Response) => {
  validateControllerInput("getProductNotes", req);
  const comments = await readAndBackfillNotes(String(req.params.id));
  if (!comments) return res.status(404).json({ message: "Product not found" });
  res.json(comments);
};

// Appends rather than replaces, so earlier context from other staff is never
// lost — same convention as Order.ts's internalNoteComments.
export const addProductNote = async (req: AuthRequest, res: Response) => {
  validateControllerInput("addProductNote", req);
  const { text } = req.body as { text?: string };
  if (!text?.trim()) return res.status(400).json({ message: "Note can't be empty" });

  const existing = await readAndBackfillNotes(String(req.params.id));
  if (!existing) return res.status(404).json({ message: "Product not found" });

  const staff = await User.findById(req.userId).select("name");
  const note: NoteComment = { _id: new mongoose.Types.ObjectId(), text: text.trim(), at: new Date(), by: staff?._id, byName: staff?.name };
  await Product.updateOne({ _id: req.params.id }, { $push: { internalNoteComments: note } });
  res.json([...existing, note]);
};

// Removes one note by id — any staff member holding products:manage can
// delete any note, same as Admin Notes/order notes have no per-author lock.
export const deleteProductNote = async (req: AuthRequest, res: Response) => {
  validateControllerInput("deleteProductNote", req);
  // Backfills first: a note that predates real ids can't be `$pull`ed by one
  // until it has one actually stored.
  const existing = await readAndBackfillNotes(String(req.params.id));
  if (!existing) return res.status(404).json({ message: "Product not found" });
  await Product.updateOne({ _id: req.params.id }, { $pull: { internalNoteComments: { _id: req.params.noteId } } });
  res.json(existing.filter((comment) => String(comment._id) !== req.params.noteId));
};

// Distinct categories with a product count each — backs the /categories page
// without pulling every product down just to count them client-side. Groups
// case-insensitively (lowercased key) so "Shoes" and "shoes" merge into one
// category instead of showing as two — the display label is whichever
// casing the oldest product in that group used, for a deterministic pick
// rather than whatever order Mongo happens to return documents in.
//
// Only categories with at least one product are returned, so an empty one on
// the staff list (see categoryController.ts) never reaches the storefront.
// Listed categories come first in the order staff set, with their photo and
// Bangla name; a name not on the list (only possible before the startup
// sync has run) follows alphabetically.
export const getProductCategories = async (_req: Request, res: Response) => {
  const [counts, listed] = await Promise.all([productCountsByCategory(), Category.find().sort({ order: 1, _id: 1 }).lean()]);
  const known = new Set(listed.map((c) => c.key));
  res.json([
    ...listed
      .filter((c) => counts.has(c.key) && c.isActive !== false)
      .map((c) => ({ category: c.name, count: counts.get(c.key)!.count, nameBn: c.nameBn || undefined, image: c.image })),
    ...[...counts]
      .filter(([key]) => !known.has(key))
      .map(([, { label, count }]) => ({ category: label, count }))
      .sort((a, b) => a.category.localeCompare(b.category)),
  ]);
};

const UNLISTED_CATEGORY = "Pick a category from the list. Add new ones under Categories first.";

export const getProductById = async (req: Request, res: Response) => {
  validateControllerInput("getProductById", req);
  const product = await Product.findById(req.params.id);
  if (!product) return res.status(404).json({ message: "Product not found" });
  if (!product.isActive) {
    const userId = (req as AuthRequest).userId;
    const staff = userId ? await User.findById(userId).select("role permissions") : null;
    const canSeeInactive = !!staff && (staff.role === "admin" || (staff.role === "coadmin" && staff.permissions.includes("products:manage")));
    if (!canSeeInactive) return res.status(404).json({ message: "Product not found" });
  }
  res.json(product);
};

// Builds the options/variants part of a create or update — and, for a
// product with variants, the derived top-level price/stock (see Product.ts).
// Returns an empty object when the request doesn't touch variants at all
// (an older client, or an edit that only changes other fields), so the
// stored ones are left alone.
function variantFields(body: Record<string, unknown>, finalImages: string[], newImages: string[]) {
  if (body.options === undefined && body.variants === undefined) return {};
  const { options, variants } = normalizeVariantInput(body.options, body.variants, finalImages, newImages);
  return variants.length > 0 ? { options, variants, ...summarizeVariants(variants) } : { options, variants };
}

export const createProduct = async (req: AuthRequest, res: Response) => {
  validateControllerInput("createProduct", req);
  req.body = productInput(req.body);
  const category = await resolveCategoryName(req.body.category);
  if (!category) return res.status(400).json({ message: UNLISTED_CATEGORY });
  req.body.category = category;
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  const images = await Promise.all(files.map((file) => storeUploadedFile(file)));

  const { options: _options, variants: _variants, preorder: rawPreorder, ...fields } = req.body;
  let variantData;
  let preorder;
  try {
    variantData = variantFields(req.body, images, images);
    preorder = rawPreorder === undefined ? undefined : { ...normalizePreorderInput(rawPreorder), reserved: 0 };
  } catch (err) {
    // Nothing references the just-uploaded images yet — don't leave them
    // orphaned in Cloudinary/on disk.
    await Promise.all(images.map((img) => deleteUploadedFile(img)));
    const { status, message } = err as { status?: number; message?: string };
    return res.status(status ?? 400).json({ message: message ?? "Invalid options" });
  }

  const session = await mongoose.startSession();
  const result: { product?: InstanceType<typeof Product> } = {};
  try {
    await session.withTransaction(async () => {
      const [created] = await Product.create(
        [{ ...fields, images, ...variantData, ...(preorder ? { preorder } : {}) }],
        { session }
      );
      await recordAuditEvent({
        actorId: req.userId!, action: "created", entityType: "product",
        entityId: created.id, entityName: created.name, after: created.toObject(),
      }, session);
      await recordStockMovements(stockAdjustments(created._id, null, created, req.userId!), session);
      result.product = created;
    });
  } catch (error) {
    await Promise.all(images.map((img) => deleteUploadedFile(img)));
    throw error;
  } finally {
    await session.endSession();
  }
  if (!result.product) throw new Error("Product creation did not complete");
  res.status(201).json(result.product);
};

export const updateProduct = async (req: AuthRequest, res: Response) => {
  validateControllerInput("updateProduct", req);
  req.body = productInput(req.body);
  if (req.body.category !== undefined) {
    const category = await resolveCategoryName(req.body.category);
    if (!category) return res.status(400).json({ message: UNLISTED_CATEGORY });
    req.body.category = category;
  }
  // Edits arrive as multipart/form-data (to allow adding new image files
  // alongside text fields), so the client sends which existing images to
  // keep as a JSON-stringified array under `existingImages`, separate from
  // the `images` file field multer parses into req.files.
  const { existingImages, options: _options, variants: _variants, preorder: rawPreorder, ...fields } = req.body;

  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  const newImages = await Promise.all(files.map((file) => storeUploadedFile(file)));

  const update: Record<string, unknown> = { ...fields };
  const imagesChanging = existingImages !== undefined || newImages.length > 0;
  if (imagesChanging) {
    const kept: string[] = existingImages ? JSON.parse(existingImages) : [];
    update.images = [...kept, ...newImages];
  }

  // Read the old image list before it's overwritten — the only way to know
  // which URLs are being dropped, so they can be cleaned up from
  // Cloudinary/disk afterward instead of accumulating forever.
  const current = await Product.findById(req.params.id);
  if (!current) {
    await Promise.all(newImages.map((img) => deleteUploadedFile(img)));
    return res.status(404).json({ message: "Product not found" });
  }
  const previousImages = current.images;
  if (imagesChanging && (update.images as string[]).some(image => !previousImages.includes(image) && !newImages.includes(image))) {
    await Promise.all(newImages.map(img => deleteUploadedFile(img)));
    return res.status(400).json({ message: "Existing images must belong to this product" });
  }

  try {
    Object.assign(update, variantFields(req.body, (update.images as string[]) ?? previousImages, newImages));
    // Left out entirely by a client that doesn't send pre-order settings,
    // so the stored ones stay as they are.
    if (rawPreorder !== undefined) {
      const { $set, $unset } = preorderUpdate(normalizePreorderInput(rawPreorder), !!current.preorder?.enabled);
      Object.assign(update, $set);
      if (Object.keys($unset).length > 0) update.$unset = $unset;
    }
  } catch (err) {
    await Promise.all(newImages.map((img) => deleteUploadedFile(img)));
    const { status, message } = err as { status?: number; message?: string };
    return res.status(status ?? 400).json({ message: message ?? "Invalid options" });
  }

  const session = await mongoose.startSession();
  const result: { product: InstanceType<typeof Product> | null } = { product: null };
  let concurrentEdit = false;
  try {
    await session.withTransaction(async () => {
      const updated = await Product.findOneAndUpdate(
        { _id: req.params.id, updatedAt: current.get("updatedAt") },
        update,
        { session, returnDocument: "after", runValidators: true }
      );
      if (!updated) {
        concurrentEdit = true;
        return;
      }
      await recordAuditEvent({
        actorId: req.userId!, action: "updated", entityType: "product",
        entityId: updated.id, entityName: updated.name,
        before: current.toObject(), after: updated.toObject(),
      }, session);
      await recordStockMovements(stockAdjustments(updated._id, current, updated, req.userId!), session);
      result.product = updated;
    });
  } catch (error) {
    await Promise.all(newImages.map((img) => deleteUploadedFile(img)));
    throw error;
  } finally {
    await session.endSession();
  }
  if (concurrentEdit) {
    await Promise.all(newImages.map((img) => deleteUploadedFile(img)));
    return res.status(409).json({ message: "Product changed; refresh and try again" });
  }
  if (!result.product) return res.status(404).json({ message: "Product not found" });
  res.json(result.product);

  // After responding: cleanup is maintenance, not something the client
  // should wait on. New images are already saved and the DB already points
  // at them, so only images that are no longer referenced anywhere in the
  // updated product get removed here.
  if (imagesChanging) {
    const stillUsed = new Set(result.product.images);
    const removed = previousImages.filter((img) => !stillUsed.has(img));
    await Promise.all(removed.map((img) => deleteUploadedFile(img)));
  }
};

export const deleteProduct = async (req: AuthRequest, res: Response) => {
  validateControllerInput("deleteProduct", req);
  const session = await mongoose.startSession();
  const result: { product: InstanceType<typeof Product> | null } = { product: null };
  try {
    await session.withTransaction(async () => {
      const current = await Product.findById(req.params.id).session(session);
      if (!current) return;
      await recordAuditEvent({
        actorId: req.userId!, action: "deleted", entityType: "product",
        entityId: current.id, entityName: current.name, before: current.toObject(),
      }, session);
      result.product = await Product.findOneAndDelete({ _id: current._id }, { session });
    });
  } finally {
    await session.endSession();
  }
  if (!result.product) return res.status(404).json({ message: "Product not found" });
  res.json({ message: "Product deleted" });

  await Promise.all(result.product.images.map((img) => deleteUploadedFile(img)));
};

// Suggested options for the admin product form when a category is picked:
// whatever option names/values that category's existing products already
// use (so the second hoodie offers the same Size/Color the first one did),
// falling back to a keyword preset for a category with no products using
// options yet. Case-insensitive on category, same as getProducts' filter.
export const getOptionSuggestions = async (req: Request, res: Response) => {
  validateControllerInput("getOptionSuggestions", req);
  const { category } = req.query;
  if (typeof category !== "string" || !category.trim()) return res.json([]);

  const used = await Product.aggregate([
    { $match: { category: { $regex: `^${escapeRegex(category.trim())}$`, $options: "i" } } },
    // Oldest product first, and each value kept in the order the admin
    // entered it — so sizes come back S, M, L, XL rather than alphabetized.
    { $sort: { createdAt: 1 } },
    { $unwind: { path: "$options", includeArrayIndex: "position" } },
    {
      $group: {
        _id: { $toLower: "$options.name" },
        name: { $first: "$options.name" },
        position: { $min: "$position" },
        valueLists: { $push: "$options.values" },
      },
    },
    { $sort: { position: 1 } },
  ]);

  if (used.length === 0) return res.json(presetOptionsForCategory(category));

  res.json(
    used.map((option) => {
      const seen = new Set<string>();
      const values: string[] = [];
      for (const value of (option.valueLists as string[][]).flat()) {
        if (seen.has(value.toLowerCase())) continue;
        seen.add(value.toLowerCase());
        values.push(value);
      }
      return { name: option.name as string, values };
    })
  );
};
