import { Schema, model, Document } from "mongoose";

// A single FAQ entry shown on the homepage, managed at /admin/faqs — same
// bilingual convention as Category (name/nameBn).
export interface IFaq extends Document {
  question: string;
  questionBn?: string;
  answer: string;
  answerBn?: string;
  // Lower sorts first on the storefront, same convention as Category/Banner.
  order: number;
  // Lets staff stage/hide a question without losing its content — same
  // convention as Banner.isActive. Public GET only ever returns active ones.
  isActive: boolean;
  createdAt: Date;
}

const faqSchema = new Schema<IFaq>(
  {
    question: { type: String, required: true, trim: true, minlength: 2, maxlength: 300 },
    questionBn: { type: String, default: "", trim: true, maxlength: 300 },
    answer: { type: String, required: true, trim: true, minlength: 2, maxlength: 2000 },
    answerBn: { type: String, default: "", trim: true, maxlength: 2000 },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const Faq = model<IFaq>("Faq", faqSchema);
