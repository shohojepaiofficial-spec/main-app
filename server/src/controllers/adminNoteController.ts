import { Response } from "express";
import { AuthRequest } from "../middleware/auth";
import { validateControllerInput } from "../middleware/controllerInput";
import { AdminNote } from "../models/AdminNote";
import { User } from "../models/User";
import { recordAuditEvent } from "../utils/auditLog";
import { storeUploadedFile, deleteUploadedFile, MAX_UPLOAD_FILES } from "../utils/upload";

export const getAdminNotes = async (_req: AuthRequest, res: Response) => {
  const notes = await AdminNote.find().sort({ createdAt: -1 });
  res.json(notes);
};

export const createAdminNote = async (req: AuthRequest, res: Response) => {
  validateControllerInput("createAdminNote", req);
  const { title, content } = req.body as { title?: string; content?: string };
  if (!title?.trim() || !content?.trim()) return res.status(400).json({ message: "Title and content are required" });
  const author = await User.findById(req.userId).select("name");
  const files = ((req.files as Express.Multer.File[] | undefined) ?? []).slice(0, MAX_UPLOAD_FILES);
  const images = await Promise.all(files.map((file) => storeUploadedFile(file)));
  let note;
  try {
    note = await AdminNote.create({
      title: title.trim(),
      content: content.trim(),
      images,
      createdBy: req.userId,
      createdByName: author?.name ?? "Admin",
    });
  } catch (error) {
    await Promise.all(images.map((image) => deleteUploadedFile(image)));
    throw error;
  }

  await recordAuditEvent({
    actorId: req.userId!, action: "created", entityType: "note",
    entityId: note.id, entityName: note.title, after: note.toObject(),
  });
  res.status(201).json(note);
};

export const updateAdminNote = async (req: AuthRequest, res: Response) => {
  validateControllerInput("updateAdminNote", req);
  const { title, content } = req.body as { title?: string; content?: string };
  if (title !== undefined && !title.trim()) return res.status(400).json({ message: "Title can't be empty" });
  if (content !== undefined && !content.trim()) return res.status(400).json({ message: "Content can't be empty" });
  const current = await AdminNote.findById(req.params.id);
  if (!current) return res.status(404).json({ message: "Note not found" });

  const removeUrls: string[] = Array.isArray(req.body.removeImages)
    ? req.body.removeImages
    : typeof req.body.removeImages === "string" && req.body.removeImages
      ? [req.body.removeImages]
      : [];
  const kept = current.images.filter((url) => !removeUrls.includes(url));
  const files = ((req.files as Express.Multer.File[] | undefined) ?? []);
  const room = Math.max(0, MAX_UPLOAD_FILES - kept.length);
  const newFiles = files.slice(0, room);
  const uploadedImages = await Promise.all(newFiles.map((file) => storeUploadedFile(file)));

  const before = current.toObject();
  if (title !== undefined) current.title = title.trim();
  if (content !== undefined) current.content = content.trim();
  current.images = [...kept, ...uploadedImages];
  try {
    await current.save();
  } catch (error) {
    await Promise.all(uploadedImages.map((image) => deleteUploadedFile(image)));
    throw error;
  }

  await recordAuditEvent({
    actorId: req.userId!, action: "updated", entityType: "note",
    entityId: current.id, entityName: current.title, before, after: current.toObject(),
  });
  res.json(current);

  const removed = before.images.filter((url: string) => removeUrls.includes(url));
  await Promise.all(removed.map((url) => deleteUploadedFile(url)));
};

export const deleteAdminNote = async (req: AuthRequest, res: Response) => {
  const current = await AdminNote.findById(req.params.id);
  if (!current) return res.status(404).json({ message: "Note not found" });

  await recordAuditEvent({
    actorId: req.userId!, action: "deleted", entityType: "note",
    entityId: current.id, entityName: current.title, before: current.toObject(),
  });
  await AdminNote.findOneAndDelete({ _id: current._id });
  res.json({ message: "Note deleted" });

  await Promise.all(current.images.map((url) => deleteUploadedFile(url)));
};
