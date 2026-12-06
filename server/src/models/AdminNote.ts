import { Schema, model, Document, Types } from "mongoose";

// Admin's own scratchpad (/admin/notes) — full-admin only, nothing to do
// with a customer order (see Order.ts's internalNoteComments for that).
export interface IAdminNote extends Document {
  title: string;
  content: string;
  createdBy: Types.ObjectId;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

const adminNoteSchema = new Schema<IAdminNote>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    content: { type: String, required: true, trim: true, maxlength: 20_000 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: { type: String, required: true, trim: true, maxlength: 100 },
  },
  { timestamps: true }
);

adminNoteSchema.index({ createdAt: -1 });

export const AdminNote = model<IAdminNote>("AdminNote", adminNoteSchema);
