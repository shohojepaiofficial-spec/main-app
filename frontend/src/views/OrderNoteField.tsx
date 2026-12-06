"use client";

import { useState } from "react";
import { format } from "date-fns";
import { Order } from "@/models";

// Staff-only comments on an order (never shown to the customer). Multiple
// comments accumulate rather than overwrite — each new one is appended last
// so the thread reads oldest-to-newest, like a chat log.
export function OrderNoteField({
  order,
  isSaving,
  onAdd,
}: {
  order: Order;
  isSaving: boolean;
  onAdd: (text: string) => void;
}) {
  const [value, setValue] = useState("");
  const comments = order.internalNoteComments ?? [];

  const submit = () => {
    const text = value.trim();
    if (!text) return;
    onAdd(text);
    setValue("");
  };

  return (
    <div className="mt-3 border-t border-border pt-3">
      <p className="mb-2 text-xs font-medium text-muted">Internal notes (not visible to the customer)</p>

      {comments.length > 0 && (
        <ul className="mb-3 flex max-h-56 flex-col gap-2 overflow-y-auto rounded-md border border-border bg-background p-2">
          {comments.map((comment, index) => (
            <li key={index} className="rounded-md bg-surface p-2 text-sm">
              <p className="whitespace-pre-wrap break-words">{comment.text}</p>
              <p className="mt-1 text-[11px] text-muted">
                {comment.byName ?? "Staff"} &middot; {format(new Date(comment.at), "d MMM yyyy, h:mm a")}
              </p>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <textarea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          rows={2}
          placeholder="e.g. Asked for evening delivery"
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
    </div>
  );
}
