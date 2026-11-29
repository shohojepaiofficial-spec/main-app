"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import { Modal } from "@/components/ui/Modal";
import * as faqService from "@/services/faqService";
import { Faq } from "@/models";

// Same limits as the server's faqController#parseFields.
const faqSchema = z.object({
  question: z.string().trim().min(2, "Question is too short").max(300, "Question is too long"),
  questionBn: z.string().trim().max(300, "Bangla question is too long"),
  answer: z.string().trim().min(2, "Answer is too short").max(2000, "Answer is too long"),
  answerBn: z.string().trim().max(2000, "Bangla answer is too long"),
});

type FaqFormValues = z.infer<typeof faqSchema>;

function extractErrorMessage(err: unknown, fallback: string) {
  return (err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? fallback;
}

interface FaqFormProps {
  editingFaq: Faq | null;
  onSaved: (faq: Faq) => void;
  onClose: () => void;
}

// Mounted fresh (via the `key` in FaqFormModal below) each time the drawer
// opens or the target FAQ changes — same as CategoryForm/StoreLocationForm.
function FaqForm({ editingFaq, onSaved, onClose }: FaqFormProps) {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FaqFormValues>({
    resolver: zodResolver(faqSchema),
    defaultValues: {
      question: editingFaq?.question ?? "",
      questionBn: editingFaq?.questionBn ?? "",
      answer: editingFaq?.answer ?? "",
      answerBn: editingFaq?.answerBn ?? "",
    },
  });

  const onSubmit = async (values: FaqFormValues) => {
    const input = { ...values, isActive: editingFaq?.isActive ?? true };
    try {
      const faq = editingFaq
        ? await faqService.updateFaq(editingFaq.id, input)
        : await faqService.createFaq(input);
      toast.success(editingFaq ? "FAQ updated" : "FAQ added");
      onSaved(faq);
      onClose();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to save FAQ"));
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-3">
      <div>
        <label htmlFor="faq-question" className="text-sm font-medium">Question</label>
        <input
          id="faq-question"
          {...register("question")}
          placeholder="e.g. How long does delivery take?"
          className="w-full border border-border rounded px-3 py-2 bg-background mt-1"
        />
        {errors.question && <p className="text-red-600 text-sm mt-1">{errors.question.message}</p>}
      </div>

      <div>
        <label htmlFor="faq-question-bn" className="text-sm font-medium">Question (Bangla, optional)</label>
        <input
          id="faq-question-bn"
          {...register("questionBn")}
          className="w-full border border-border rounded px-3 py-2 bg-background mt-1"
        />
        {errors.questionBn && <p className="text-red-600 text-sm mt-1">{errors.questionBn.message}</p>}
      </div>

      <div>
        <label htmlFor="faq-answer" className="text-sm font-medium">Answer</label>
        <textarea
          id="faq-answer"
          {...register("answer")}
          rows={3}
          className="w-full border border-border rounded px-3 py-2 bg-background mt-1"
        />
        {errors.answer && <p className="text-red-600 text-sm mt-1">{errors.answer.message}</p>}
      </div>

      <div>
        <label htmlFor="faq-answer-bn" className="text-sm font-medium">Answer (Bangla, optional)</label>
        <textarea
          id="faq-answer-bn"
          {...register("answerBn")}
          rows={3}
          className="w-full border border-border rounded px-3 py-2 bg-background mt-1"
        />
        {errors.answerBn && <p className="text-red-600 text-sm mt-1">{errors.answerBn.message}</p>}
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="bg-primary text-primary-foreground rounded px-3 py-2 font-normal hover:bg-primary-hover disabled:opacity-50 mt-2"
      >
        {isSubmitting ? "Saving..." : editingFaq ? "Save changes" : "Add FAQ"}
      </button>
    </form>
  );
}

interface FaqFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingFaq: Faq | null;
  onSaved: (faq: Faq) => void;
}

export function FaqFormModal({ isOpen, onClose, editingFaq, onSaved }: FaqFormModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingFaq ? "Edit FAQ" : "Add FAQ"}
      widthClassName="max-w-lg"
    >
      {isOpen && (
        <FaqForm key={editingFaq?.id ?? "new"} editingFaq={editingFaq} onSaved={onSaved} onClose={onClose} />
      )}
    </Modal>
  );
}
