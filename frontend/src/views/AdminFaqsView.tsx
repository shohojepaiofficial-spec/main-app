"use client";

import { useState } from "react";
import { Pencil, Trash2, Loader2, Plus, ArrowUp, ArrowDown, EyeOff } from "lucide-react";
import { useRequirePermission } from "@/controllers/useRequirePermission";
import { useAdminFaqs } from "@/controllers/useAdminFaqs";
import { FaqFormModal } from "@/views/FaqFormModal";
import { confirmDialog } from "@/lib/confirm";
import { Faq } from "@/models";

export function AdminFaqsView() {
  const { isChecking, isAllowed } = useRequirePermission("faq:manage");
  const { faqs, isLoading, pendingId, upsert, remove, move } = useAdminFaqs();

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingFaq, setEditingFaq] = useState<Faq | null>(null);

  if (isChecking || !isAllowed) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-muted">
        Checking your session...
      </div>
    );
  }

  const openAddForm = () => {
    setEditingFaq(null);
    setIsFormOpen(true);
  };

  const openEditForm = (faq: Faq) => {
    setEditingFaq(faq);
    setIsFormOpen(true);
  };

  const onDelete = async (faq: Faq) => {
    const confirmed = await confirmDialog(`Delete "${faq.question}"? This can't be undone.`, {
      title: "Delete FAQ",
      confirmLabel: "Delete",
      danger: true,
    });
    if (confirmed) remove(faq.id);
  };

  return (
    <main className="p-6">
      <div className="flex items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-semibold mb-1">Manage FAQs</h1>
          <p className="text-sm text-muted">
            Shown in the homepage&apos;s Frequently Asked Questions section. Order top-to-bottom is
            the order shoppers see.
          </p>
        </div>
        <button
          onClick={openAddForm}
          className="flex shrink-0 items-center gap-1.5 bg-primary text-primary-foreground rounded-md px-3 py-2 text-sm font-medium hover:bg-primary-hover"
        >
          <Plus size={16} /> Add FAQ
        </button>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted">Loading FAQs...</p>
      ) : faqs.length === 0 ? (
        <p className="text-sm text-muted">No FAQs yet — add one to show it on the website.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {faqs.map((faq, index) => (
            <li key={faq.id} className="flex items-start gap-4 rounded-md border border-border bg-surface p-3">
              <div className="flex flex-col gap-1 pt-0.5">
                <button
                  onClick={() => move(faq.id, "up")}
                  disabled={index === 0 || pendingId === faq.id}
                  aria-label={`Move "${faq.question}" up`}
                  className="text-muted hover:text-foreground disabled:opacity-30"
                >
                  <ArrowUp size={16} />
                </button>
                <button
                  onClick={() => move(faq.id, "down")}
                  disabled={index === faqs.length - 1 || pendingId === faq.id}
                  aria-label={`Move "${faq.question}" down`}
                  className="text-muted hover:text-foreground disabled:opacity-30"
                >
                  <ArrowDown size={16} />
                </button>
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium">{faq.question}</p>
                  {!faq.isActive && (
                    <span className="flex items-center gap-1 rounded-full bg-background px-2 py-0.5 text-[10px] uppercase text-muted">
                      <EyeOff size={10} /> Hidden
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted">{faq.answer}</p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <button
                  onClick={() => openEditForm(faq)}
                  aria-label={`Edit "${faq.question}"`}
                  className="text-muted hover:text-foreground"
                >
                  <Pencil size={16} />
                </button>
                <button
                  onClick={() => onDelete(faq)}
                  disabled={pendingId === faq.id}
                  aria-label={`Delete "${faq.question}"`}
                  className="text-red-600 hover:text-red-700 disabled:opacity-30"
                >
                  {pendingId === faq.id ? <Loader2 className="animate-spin" size={16} /> : <Trash2 size={16} />}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <FaqFormModal isOpen={isFormOpen} onClose={() => setIsFormOpen(false)} editingFaq={editingFaq} onSaved={upsert} />
    </main>
  );
}
