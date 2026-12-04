"use client";

import { useState } from "react";
import { FileText, Loader2 } from "lucide-react";
import { useRequirePermission } from "@/controllers/useRequirePermission";
import { useAdminLegalPages } from "@/controllers/useAdminLegalPages";
import { confirmDialog } from "@/lib/confirm";
import { LegalPage, LegalPageSlug } from "@/models";

const PAGE_PATHS: Record<LegalPageSlug, string> = {
  shipping: "/shipping",
  returns: "/returns",
  privacy: "/privacy",
  terms: "/terms",
};

function LegalPageEditor({
  page,
  isSaving,
  onSave,
  onReset,
}: {
  page: LegalPage;
  isSaving: boolean;
  onSave: (input: { title: string; content: string }) => void;
  onReset: () => void;
}) {
  const [title, setTitle] = useState(page.title);
  const [content, setContent] = useState(page.content);

  return (
    <div className="rounded-md border border-border bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <a
          href={PAGE_PATHS[page.slug]}
          target="_blank"
          rel="noreferrer"
          className="text-sm font-medium text-primary hover:underline"
        >
          {page.title} ↗
        </a>
        <span className="rounded-full bg-background px-2 py-0.5 text-[10px] font-medium uppercase text-muted ring-1 ring-border">
          {page.isCustomized ? "Customized" : "Using default content"}
        </span>
      </div>

      <label className="text-sm font-medium">Page title</label>
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="mt-1 w-full rounded border border-border bg-background px-3 py-2 text-sm"
      />

      <label className="mt-3 block text-sm font-medium">Content</label>
      <textarea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        rows={10}
        placeholder="Write the full replacement text for this page here — leave blank and the site keeps showing its built-in default."
        className="mt-1 w-full rounded border border-border bg-background px-3 py-2 text-sm"
      />

      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={() => onSave({ title, content })}
          disabled={isSaving || !title.trim() || !content.trim()}
          className="flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          {isSaving && <Loader2 size={14} className="animate-spin" />}
          Save
        </button>
        {page.isCustomized && (
          <button
            type="button"
            onClick={onReset}
            disabled={isSaving}
            className="text-sm text-muted hover:text-foreground disabled:opacity-50"
          >
            Reset to default
          </button>
        )}
      </div>
    </div>
  );
}

export function AdminLegalPagesView() {
  const { isChecking, isAllowed } = useRequirePermission("pages:manage");
  const { pages, isLoading, savingSlug, save, reset } = useAdminLegalPages();

  if (isChecking || !isAllowed) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-muted">
        Checking your session...
      </div>
    );
  }

  const onReset = async (page: LegalPage) => {
    const confirmed = await confirmDialog(`Reset "${page.title}" back to the site's default content?`, {
      title: "Reset to default",
      confirmLabel: "Reset",
      danger: true,
    });
    if (confirmed) reset(page.slug);
  };

  return (
    <main className="p-6">
      <div className="mb-6 flex items-center gap-3">
        <FileText size={20} className="text-primary" />
        <div>
          <h1 className="text-xl font-semibold">Legal pages</h1>
          <p className="text-sm text-muted">
            Edit the Shipping &amp; Delivery, Returns &amp; Exchanges, Privacy Policy and Terms of
            Service pages without a code change. Leave a page&apos;s content blank and it keeps
            showing the site&apos;s built-in default text.
          </p>
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted">Loading...</p>
      ) : (
        <div className="flex flex-col gap-4">
          {pages.map((page) => (
            <LegalPageEditor
              key={page.slug}
              page={page}
              isSaving={savingSlug === page.slug}
              onSave={(input) => save(page.slug, input)}
              onReset={() => onReset(page)}
            />
          ))}
        </div>
      )}
    </main>
  );
}
