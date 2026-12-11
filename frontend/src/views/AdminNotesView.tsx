"use client";

import { useState } from "react";
import { format } from "date-fns";
import { Pencil, Trash2, Loader2, Plus, StickyNote, Download } from "lucide-react";
import toast from "react-hot-toast";
import { useRequirePermission } from "@/controllers/useRequirePermission";
import { useAdminNotes } from "@/controllers/useAdminNotes";
import { AdminNoteFormModal } from "@/views/AdminNoteFormModal";
import { confirmDialog } from "@/lib/confirm";
import { toUploadUrl } from "@/lib/api";
import { downloadImage, filenameFor } from "@/lib/downloadImages";
import { AdminNote } from "@/models";

// Staff scratchpad (/admin/notes) — free-form notes with no connection to
// any order or customer (see OrderNoteField for an order's own notes).
// Delegable like everything else (notes:manage); admins always have it.
export function AdminNotesView() {
  const { isChecking, isAllowed } = useRequirePermission("notes:manage");
  const { notes, isLoading, pendingId, upsert, remove } = useAdminNotes();

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<AdminNote | null>(null);

  if (isChecking || !isAllowed) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-muted">
        Checking your session...
      </div>
    );
  }

  const openAddForm = () => {
    setEditingNote(null);
    setIsFormOpen(true);
  };

  const openEditForm = (note: AdminNote) => {
    setEditingNote(note);
    setIsFormOpen(true);
  };

  const onDelete = async (note: AdminNote) => {
    const confirmed = await confirmDialog(`Delete "${note.title}"? This can't be undone.`, {
      title: "Delete note",
      confirmLabel: "Delete",
      danger: true,
    });
    if (confirmed) remove(note._id);
  };

  const onDownloadImage = async (note: AdminNote, src: string, index: number) => {
    try {
      await downloadImage(toUploadUrl(src), filenameFor(note.title, index, src));
    } catch {
      toast.error("Failed to download image");
    }
  };

  return (
    <main className="p-4 sm:p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold mb-1">Notes</h1>
          <p className="text-sm text-muted">A shared scratchpad for staff — not shown anywhere on the storefront.</p>
        </div>
        <button
          onClick={openAddForm}
          className="flex shrink-0 items-center gap-1.5 bg-primary text-primary-foreground rounded-md px-3 py-2 text-sm font-medium hover:bg-primary-hover"
        >
          <Plus size={16} /> Add note
        </button>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted">Loading notes...</p>
      ) : notes.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-border py-12 text-center text-sm text-muted">
          <StickyNote size={24} />
          No notes yet — add one to keep track of details here.
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {notes.map((note) => (
            <li key={note._id} className="flex flex-col rounded-md border border-border bg-surface p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 flex-1 break-words text-sm font-medium">{note.title}</p>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    onClick={() => openEditForm(note)}
                    aria-label={`Edit "${note.title}"`}
                    className="text-muted hover:text-foreground"
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    onClick={() => onDelete(note)}
                    disabled={pendingId === note._id}
                    aria-label={`Delete "${note.title}"`}
                    className="text-red-600 hover:text-red-700 disabled:opacity-30"
                  >
                    {pendingId === note._id ? <Loader2 className="animate-spin" size={16} /> : <Trash2 size={16} />}
                  </button>
                </div>
              </div>
              <p className="mt-2 flex-1 whitespace-pre-wrap break-words text-sm text-muted">{note.content}</p>
              {note.images?.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {note.images.map((src, i) => (
                    <div key={src} className="relative w-16 h-16 rounded overflow-hidden border border-border group">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={toUploadUrl(src)} alt="" className="w-full h-full object-cover" />
                      <button
                        onClick={() => onDownloadImage(note, src, i)}
                        aria-label="Download image"
                        className="absolute inset-0 flex items-center justify-center bg-black/0 text-transparent hover:bg-black/40 hover:text-white transition-colors"
                      >
                        <Download size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <p className="mt-3 text-[11px] text-muted">
                {note.createdByName} &middot; {format(new Date(note.updatedAt), "d MMM yyyy, h:mm a")}
              </p>
            </li>
          ))}
        </ul>
      )}

      <AdminNoteFormModal isOpen={isFormOpen} onClose={() => setIsFormOpen(false)} editingNote={editingNote} onSaved={upsert} />
    </main>
  );
}
