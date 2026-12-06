"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import { Modal } from "@/components/ui/Modal";
import * as adminNoteService from "@/services/adminNoteService";
import { AdminNote } from "@/models";

const noteSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200, "Title is too long"),
  content: z.string().trim().min(1, "Content is required").max(20_000, "Content is too long"),
});

type NoteFormValues = z.infer<typeof noteSchema>;

function extractErrorMessage(err: unknown, fallback: string) {
  return (err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? fallback;
}

interface NoteFormProps {
  editingNote: AdminNote | null;
  onSaved: (note: AdminNote) => void;
  onClose: () => void;
}

function NoteForm({ editingNote, onSaved, onClose }: NoteFormProps) {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<NoteFormValues>({
    resolver: zodResolver(noteSchema),
    defaultValues: {
      title: editingNote?.title ?? "",
      content: editingNote?.content ?? "",
    },
  });

  const onSubmit = async (values: NoteFormValues) => {
    try {
      const note = editingNote
        ? await adminNoteService.updateAdminNote(editingNote._id, values)
        : await adminNoteService.createAdminNote(values);
      toast.success(editingNote ? "Note updated" : "Note added");
      onSaved(note);
      onClose();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to save note"));
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-3">
      <div>
        <label htmlFor="note-title" className="text-sm font-medium">Title</label>
        <input
          id="note-title"
          {...register("title")}
          placeholder="e.g. Supplier contacts"
          className="w-full border border-border rounded px-3 py-2 bg-background mt-1"
        />
        {errors.title && <p className="text-red-600 text-sm mt-1">{errors.title.message}</p>}
      </div>

      <div>
        <label htmlFor="note-content" className="text-sm font-medium">Content</label>
        <textarea
          id="note-content"
          {...register("content")}
          rows={10}
          className="w-full border border-border rounded px-3 py-2 bg-background mt-1"
        />
        {errors.content && <p className="text-red-600 text-sm mt-1">{errors.content.message}</p>}
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="bg-primary text-primary-foreground rounded px-3 py-2 font-normal hover:bg-primary-hover disabled:opacity-50 mt-2"
      >
        {isSubmitting ? "Saving..." : editingNote ? "Save changes" : "Add note"}
      </button>
    </form>
  );
}

interface AdminNoteFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingNote: AdminNote | null;
  onSaved: (note: AdminNote) => void;
}

export function AdminNoteFormModal({ isOpen, onClose, editingNote, onSaved }: AdminNoteFormModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingNote ? "Edit note" : "Add note"}
      widthClassName="max-w-lg"
    >
      {isOpen && (
        <NoteForm key={editingNote?._id ?? "new"} editingNote={editingNote} onSaved={onSaved} onClose={onClose} />
      )}
    </Modal>
  );
}
