import { Response, Request } from "express";
import mongoose from "mongoose";
import { validateControllerInput } from "../middleware/controllerInput";
import { AuthRequest } from "../middleware/auth";
import { Faq } from "../models/Faq";
import { recordAuditEvent } from "../utils/auditLog";

type FaqDoc = InstanceType<typeof Faq>;

const shapeFaq = (faq: FaqDoc) => ({
  id: faq.id,
  question: faq.question,
  questionBn: faq.questionBn,
  answer: faq.answer,
  answerBn: faq.answerBn,
  order: faq.order,
  isActive: faq.isActive,
});

function parseFields(body: { question?: unknown; questionBn?: unknown; answer?: unknown; answerBn?: unknown }) {
  const question = typeof body.question === "string" ? body.question.trim() : "";
  const questionBn = typeof body.questionBn === "string" ? body.questionBn.trim() : "";
  const answer = typeof body.answer === "string" ? body.answer.trim() : "";
  const answerBn = typeof body.answerBn === "string" ? body.answerBn.trim() : "";
  if (question.length < 2 || question.length > 300) return { error: "Question must be 2 to 300 characters" };
  if (answer.length < 2 || answer.length > 2000) return { error: "Answer must be 2 to 2000 characters" };
  if (questionBn.length > 300) return { error: "Bengali question is too long" };
  if (answerBn.length > 2000) return { error: "Bengali answer is too long" };
  return { question, questionBn, answer, answerBn };
}

// Public — the homepage's FAQ section, active questions only.
export const getFaqs = async (_req: Request, res: Response) => {
  const faqs = await Faq.find({ isActive: true }).sort({ order: 1, _id: 1 });
  res.json(faqs.map(shapeFaq));
};

// Staff (faq:manage) — every question, including hidden ones.
export const getAllFaqs = async (_req: AuthRequest, res: Response) => {
  const faqs = await Faq.find().sort({ order: 1, _id: 1 });
  res.json(faqs.map(shapeFaq));
};

export const createFaq = async (req: AuthRequest, res: Response) => {
  validateControllerInput("createFaq", req);
  const fields = parseFields(req.body);
  if ("error" in fields) return res.status(400).json({ message: fields.error });

  const highest = await Faq.findOne().sort({ order: -1 });
  const created = await Faq.create({ ...fields, order: (highest?.order ?? -1) + 1 });

  await recordAuditEvent({
    actorId: req.userId!, action: "created", entityType: "faq",
    entityId: created.id, entityName: created.question, after: created.toObject(),
  });
  res.status(201).json(shapeFaq(created));
};

export const updateFaq = async (req: AuthRequest, res: Response) => {
  validateControllerInput("updateFaq", req);
  const fields = parseFields(req.body);
  if ("error" in fields) return res.status(400).json({ message: fields.error });
  const current = await Faq.findById(req.params.id);
  if (!current) return res.status(404).json({ message: "FAQ not found" });

  const isActive = req.body.isActive === "false" ? false : req.body.isActive === "true" ? true : req.body.isActive ?? current.isActive;

  const updated = await Faq.findOneAndUpdate(
    { _id: current._id, updatedAt: current.get("updatedAt") },
    { $set: { ...fields, isActive } },
    { returnDocument: "after", runValidators: true }
  );
  if (!updated) return res.status(409).json({ message: "FAQ changed; refresh and try again" });

  await recordAuditEvent({
    actorId: req.userId!, action: "updated", entityType: "faq",
    entityId: updated.id, entityName: updated.question,
    before: current.toObject(), after: updated.toObject(),
  });
  res.json(shapeFaq(updated));
};

export const moveFaq = async (req: AuthRequest, res: Response) => {
  validateControllerInput("moveFaq", req);
  const { direction } = req.body as { direction?: "up" | "down" };
  if (direction !== "up" && direction !== "down") {
    return res.status(400).json({ message: "direction must be 'up' or 'down'" });
  }

  const session = await mongoose.startSession();
  const reordered: { faqs: FaqDoc[] | null } = { faqs: null };
  let missing = false;
  let boundary = false;
  try {
    await session.withTransaction(async () => {
      const faqs = await Faq.find().sort({ order: 1, _id: 1 }).session(session);
      const index = faqs.findIndex((faq) => faq.id === req.params.id);
      if (index === -1) {
        missing = true;
        return;
      }
      const swapIndex = direction === "up" ? index - 1 : index + 1;
      if (swapIndex < 0 || swapIndex >= faqs.length) {
        boundary = true;
        return;
      }
      const before = faqs.map((faq) => faq.toObject());
      [faqs[index], faqs[swapIndex]] = [faqs[swapIndex], faqs[index]];
      for (const [position, faq] of faqs.entries()) {
        if (faq.order === position) continue;
        faq.order = position;
        await faq.save({ session });
        await recordAuditEvent({
          actorId: req.userId!, action: "reordered", entityType: "faq",
          entityId: faq.id, entityName: faq.question,
          before: before.find((item) => String(item._id) === faq.id), after: faq.toObject(),
        }, session);
      }
      reordered.faqs = faqs;
    });
  } finally {
    await session.endSession();
  }
  if (missing) return res.status(404).json({ message: "FAQ not found" });
  if (boundary) return res.status(400).json({ message: "Can't move further in that direction" });
  if (!reordered.faqs) throw new Error("FAQ reorder did not complete");
  res.json(reordered.faqs.map(shapeFaq));
};

export const deleteFaq = async (req: AuthRequest, res: Response) => {
  validateControllerInput("deleteFaq", req);
  const current = await Faq.findById(req.params.id);
  if (!current) return res.status(404).json({ message: "FAQ not found" });

  await recordAuditEvent({
    actorId: req.userId!, action: "deleted", entityType: "faq",
    entityId: current.id, entityName: current.question, before: current.toObject(),
  });
  await Faq.findOneAndDelete({ _id: current._id });
  res.json({ message: "FAQ deleted" });
};
