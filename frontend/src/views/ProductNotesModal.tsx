"use client";

import { useState } from "react";
import { Copy, Check, Loader2, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { Modal } from "@/components/ui/Modal";
import { confirmDialog } from "@/lib/confirm";
import { useProductNotes } from "@/controllers/useProductNotes";
import { Product } from "@/models";

interface ProductNotesModalProps {
  product: Product | null;
  onClose: () => void;
}

// Staff-only comments on one product (never shown to the customer) — a
// quick place to keep answers to common questions so any admin/co-admin can
// copy-paste one back to a customer instead of typing it out fresh each
// time. Same shape as OrderNoteField, plus a copy button per note.
export function ProductNotesModal({ product, onClose }: ProductNotesModalProps) {
  return (
    <Modal
      isOpen={product !== null}
      onClose={onClose}
      title={product ? `Notes · ${product.name}` : "Notes"}
      widthClassName="max-w-lg"
      guardUnsavedChanges={false}
    >
      {product && <ProductNotesList key={product._id} productId={product._id} />}
    </Modal>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't copy — select and copy the text manually");
    }
  };

  return (
    <button
      onClick={copy}
      aria-label="Copy note"
      title="Copy"
      className="shrink-0 text-muted hover:text-foreground"
    >
      {copied ? <Check size={14} className="text-primary" /> : <Copy size={14} />}
    </button>
  );
}

function ProductNotesList({ productId }: { productId: string }) {
  const { comments, isLoading, loadFailed, isSaving, addNote, deletingId, deleteNote } = useProductNotes(productId);
  const [value, setValue] = useState("");

  const submit = () => {
    const text = value.trim();
    if (!text) return;
    addNote(text);
    setValue("");
  };

  const remove = async (noteId: string) => {
    if (await confirmDialog("Delete this note? This can't be undone.", { danger: true })) {
      deleteNote(noteId);
    }
  };

  return (
    <>
      <p className="mb-3 text-xs text-muted">Not visible to the customer — copy one back to them when they ask.</p>

      {isLoading ? (
        <div className="flex justify-center py-8 text-muted">
          <Loader2 className="animate-spin" size={20} aria-label="Loading notes" />
        </div>
      ) : loadFailed ? (
        <p className="py-6 text-sm text-red-600">Couldn&apos;t load notes. Please try again.</p>
      ) : comments.length === 0 ? (
        <p className="py-4 text-sm text-muted">No notes yet.</p>
      ) : (
        <ul className="mb-3 flex max-h-72 flex-col gap-2 overflow-y-auto rounded-md border border-border bg-background p-2">
          {comments.map((comment) => (
            <li key={comment._id} className="flex items-start justify-between gap-2 rounded-md bg-surface p-2 text-sm">
              <div className="min-w-0">
                <p className="whitespace-pre-wrap break-words">{comment.text}</p>
                <p className="mt-1 text-[11px] text-muted">
                  {comment.byName ?? "Staff"} &middot; {new Date(comment.at).toLocaleString()}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <CopyButton text={comment.text} />
                <button
                  onClick={() => remove(comment._id)}
                  disabled={deletingId === comment._id}
                  aria-label="Delete note"
                  title="Delete"
                  className="text-muted hover:text-red-600 disabled:opacity-50"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <textarea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          rows={2}
          placeholder="e.g. Fabric is 100% cotton, shrinks slightly after the first wash"
          className="w-full min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-1.5 text-sm"
        />
        <button
          onClick={submit}
          disabled={isSaving || !value.trim()}
          className="shrink-0 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50 sm:self-start"
        >
          {isSaving ? "Adding..." : "Add note"}
        </button>
      </div>
    </>
  );
}
