import { Schema, model, Document, Types } from "mongoose";

export interface IContactMessageReply {
  text: string;
  at: Date;
  by: Types.ObjectId;
  byName: string;
}

export interface IContactMessage extends Document {
  name: string;
  email: string;
  subject: string;
  message: string;
  // Read/unread for the admin inbox — never shown to or settable by the
  // sender, purely an admin-side triage flag.
  isRead: boolean;
  // Sent straight to `email` via Resend (see contactController#replyToMessage)
  // — this is the dashboard's own record of what staff sent, not a mirror of
  // a Sent folder in whichever real mailbox the "from" address belongs to.
  // Oldest first; a new reply is always appended last.
  replies: IContactMessageReply[];
  createdAt: Date;
}

const contactMessageSchema = new Schema<IContactMessage>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    subject: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true, maxlength: 5000 },
    isRead: { type: Boolean, default: false },
    replies: {
      type: [
        new Schema<IContactMessageReply>(
          {
            text: { type: String, required: true, trim: true, maxlength: 5000 },
            at: { type: Date, required: true },
            by: { type: Schema.Types.ObjectId, ref: "User", required: true },
            byName: { type: String, required: true, trim: true, maxlength: 100 },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const ContactMessage = model<IContactMessage>("ContactMessage", contactMessageSchema);
