"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import { Download, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { toUploadUrl } from "@/lib/api";
import { downloadImage, filenameFor } from "@/lib/downloadImages";
import { IMAGE_ACCEPT, MAX_IMAGE_FILES, MAX_IMAGE_MB, splitValidImages } from "@/lib/imageUpload";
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
  const [existingImages, setExistingImages] = useState<string[]>(editingNote?.images ?? []);
  const [newImages, setNewImages] = useState<File[]>([]);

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

  const newImagePreviews = useMemo(() => newImages.map((file) => URL.createObjectURL(file)), [newImages]);
  useEffect(() => {
    return () => newImagePreviews.forEach((url) => URL.revokeObjectURL(url));
  }, [newImagePreviews]);

  const totalImages = existingImages.length + newImages.length;

  const onFilesSelected = (files: FileList | null) => {
    if (!files) return;
    const { valid: selected, errors } = splitValidImages(Array.from(files));
    errors.forEach((error) => toast.error(error));
    setNewImages((prev) => [...prev, ...selected].slice(0, MAX_IMAGE_FILES - existingImages.length));
  };

  const onDownloadImage = async (src: string, index: number) => {
    try {
      await downloadImage(toUploadUrl(src), filenameFor(editingNote?.title ?? "photo", index, src));
    } catch {
      toast.error("Failed to download image");
    }
  };

  const onSubmit = async (values: NoteFormValues) => {
    try {
      const note = editingNote
        ? await adminNoteService.updateAdminNote(editingNote._id, {
            ...values,
            existingImages,
            removeImages: (editingNote.images ?? []).filter((url) => !existingImages.includes(url)),
            newImages,
          })
        : await adminNoteService.createAdminNote({ ...values, newImages });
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

      <div>
        <label className="text-sm font-medium">Images</label>
        <div className="flex flex-wrap gap-2 mt-2">
          {existingImages.map((src, i) => (
            <div key={src} className="relative w-16 h-16 rounded overflow-hidden border border-border">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={toUploadUrl(src)} alt="" className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={() => onDownloadImage(src, i)}
                className="absolute bottom-0 left-0 bg-black/60 text-white rounded-tr p-0.5"
                aria-label="Download image"
              >
                <Download size={12} />
              </button>
              <button
                type="button"
                onClick={() => setExistingImages((prev) => prev.filter((s) => s !== src))}
                className="absolute top-0 right-0 bg-black/60 text-white rounded-bl p-0.5"
                aria-label="Remove image"
              >
                <X size={12} />
              </button>
            </div>
          ))}
          {newImagePreviews.map((src, i) => (
            <div key={src} className="relative w-16 h-16 rounded overflow-hidden border border-border">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={() => setNewImages((prev) => prev.filter((_, idx) => idx !== i))}
                className="absolute top-0 right-0 bg-black/60 text-white rounded-bl p-0.5"
                aria-label="Remove image"
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
        <input
          type="file"
          accept={IMAGE_ACCEPT}
          multiple
          disabled={totalImages >= MAX_IMAGE_FILES}
          onChange={(e) => {
            onFilesSelected(e.target.files);
            e.target.value = "";
          }}
          className="mt-2 text-sm disabled:opacity-50"
        />
        <p className="text-xs text-muted mt-1">
          {totalImages} of {MAX_IMAGE_FILES} images used &middot; JPG, PNG, WebP or GIF &middot; up to {MAX_IMAGE_MB}MB per image.
        </p>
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
