"use client";

import { useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { ArrowLeft, ArrowDown, ArrowUp, Loader2, Trash2, Type, ImageIcon, SquareMousePointer } from "lucide-react";
import { useRequirePermission } from "@/controllers/useRequirePermission";
import { useAdminLegalPageEditor } from "@/controllers/useAdminLegalPageEditor";
import { confirmDialog } from "@/lib/confirm";
import { toUploadUrl } from "@/lib/api";
import { IMAGE_ACCEPT, imageUploadError } from "@/lib/imageUpload";
import { LegalBlock, LegalPageSlug } from "@/models";

const PAGE_PATHS: Record<LegalPageSlug, string> = {
  about: "/about",
  shipping: "/shipping",
  returns: "/returns",
  privacy: "/privacy",
  terms: "/terms",
};

const LINK_HINT = "A page on this site (starting with /) or an https:// address";

function TextBlockEditor({ block, onChange }: { block: LegalBlock; onChange: (block: LegalBlock) => void }) {
  return (
    <textarea
      value={block.text ?? ""}
      onChange={(e) => onChange({ ...block, text: e.target.value })}
      rows={5}
      placeholder="Paragraph text..."
      className="w-full rounded border border-border bg-background px-3 py-2 text-sm"
    />
  );
}

function ImageBlockEditor({
  block,
  onChange,
  onUpload,
  isUploading,
}: {
  block: LegalBlock;
  onChange: (block: LegalBlock) => void;
  onUpload: (file: File) => Promise<string | null>;
  isUploading: boolean;
}) {
  return (
    <div>
      {block.url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={toUploadUrl(block.url)} alt="" className="h-40 w-full rounded object-cover border border-border" />
      ) : (
        <div className="flex h-40 w-full items-center justify-center rounded border border-dashed border-border text-xs text-muted">
          No image yet
        </div>
      )}
      <input
        type="file"
        accept={IMAGE_ACCEPT}
        disabled={isUploading}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const error = imageUploadError(file);
          if (error) return toast.error(error);
          const url = await onUpload(file);
          if (url) onChange({ ...block, url });
        }}
        className="mt-2 text-sm"
      />
      <input
        value={block.alt ?? ""}
        onChange={(e) => onChange({ ...block, alt: e.target.value })}
        placeholder="Image description (optional, for accessibility)"
        className="mt-2 w-full rounded border border-border bg-background px-3 py-2 text-sm"
      />
    </div>
  );
}

function ButtonBlockEditor({ block, onChange }: { block: LegalBlock; onChange: (block: LegalBlock) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <input
        value={block.label ?? ""}
        onChange={(e) => onChange({ ...block, label: e.target.value })}
        placeholder="Button label, e.g. Contact us"
        className="w-full rounded border border-border bg-background px-3 py-2 text-sm"
      />
      <input
        value={block.href ?? ""}
        onChange={(e) => onChange({ ...block, href: e.target.value })}
        placeholder="Link, e.g. /contact"
        className="w-full rounded border border-border bg-background px-3 py-2 text-sm"
      />
      <p className="text-xs text-muted">{LINK_HINT}</p>
    </div>
  );
}

const BLOCK_ICONS = { text: Type, image: ImageIcon, button: SquareMousePointer };

export function AdminLegalPageEditorView({ slug }: { slug: LegalPageSlug }) {
  const { isChecking, isAllowed } = useRequirePermission("pages:manage");
  const { page, isLoading, isSaving, isUploadingImage, save, reset, uploadImage } = useAdminLegalPageEditor(slug);

  if (isChecking || !isAllowed) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-muted">
        Checking your session...
      </div>
    );
  }

  if (isLoading || !page) {
    return (
      <main className="p-6">
        <p className="text-sm text-muted">Loading...</p>
      </main>
    );
  }

  return <PageEditor key={page.updatedAt} page={page} isSaving={isSaving} isUploadingImage={isUploadingImage} save={save} reset={reset} uploadImage={uploadImage} slug={slug} />;
}

function PageEditor({
  page, isSaving, isUploadingImage, save, reset, uploadImage, slug,
}: {
  page: NonNullable<ReturnType<typeof useAdminLegalPageEditor>["page"]>;
  isSaving: boolean;
  isUploadingImage: boolean;
  save: ReturnType<typeof useAdminLegalPageEditor>["save"];
  reset: ReturnType<typeof useAdminLegalPageEditor>["reset"];
  uploadImage: ReturnType<typeof useAdminLegalPageEditor>["uploadImage"];
  slug: LegalPageSlug;
}) {
  const [title, setTitle] = useState(page.title);
  const [blocks, setBlocks] = useState<LegalBlock[]>(page.blocks);

  const updateBlock = (index: number, block: LegalBlock) =>
    setBlocks((prev) => prev.map((b, i) => (i === index ? block : b)));
  const removeBlock = (index: number) => setBlocks((prev) => prev.filter((_, i) => i !== index));
  const moveBlock = (index: number, direction: -1 | 1) =>
    setBlocks((prev) => {
      const next = [...prev];
      const target = index + direction;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  const addBlock = (type: LegalBlock["type"]) => setBlocks((prev) => [...prev, { type }]);

  const onReset = async () => {
    const confirmed = await confirmDialog(`Remove "${page.title}"'s content? The live page will show nothing until you add new content.`, {
      title: "Remove content",
      confirmLabel: "Remove",
      danger: true,
    });
    if (confirmed) reset();
  };

  const onSave = () => save({ title, blocks });

  return (
    <main className="p-6">
      <Link href="/admin/legal-pages" className="mb-4 flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <ArrowLeft size={14} /> All legal pages
      </Link>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
        <div>
          <a href={PAGE_PATHS[slug]} target="_blank" rel="noreferrer" className="text-lg font-semibold text-primary hover:underline">
            {page.title} ↗
          </a>
        </div>
        <span className="rounded-full bg-background px-2 py-0.5 text-[10px] font-medium uppercase text-muted ring-1 ring-border">
          {page.isCustomized ? "Customized" : "Not added yet"}
        </span>
      </div>

      <label className="text-sm font-medium">Page title</label>
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="mt-1 w-full rounded border border-border bg-background px-3 py-2 text-sm"
      />

      <div className="mt-4 flex flex-col gap-3">
        {blocks.map((block, index) => {
          const Icon = BLOCK_ICONS[block.type];
          return (
            <div key={index} className="rounded-md border border-border bg-surface p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-medium uppercase text-muted">
                  <Icon size={14} /> {block.type}
                </span>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => moveBlock(index, -1)} disabled={index === 0} className="rounded p-1 text-muted hover:text-foreground disabled:opacity-30">
                    <ArrowUp size={14} />
                  </button>
                  <button type="button" onClick={() => moveBlock(index, 1)} disabled={index === blocks.length - 1} className="rounded p-1 text-muted hover:text-foreground disabled:opacity-30">
                    <ArrowDown size={14} />
                  </button>
                  <button type="button" onClick={() => removeBlock(index)} className="rounded p-1 text-muted hover:text-red-600">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              {block.type === "text" && <TextBlockEditor block={block} onChange={(b) => updateBlock(index, b)} />}
              {block.type === "image" && (
                <ImageBlockEditor block={block} onChange={(b) => updateBlock(index, b)} onUpload={uploadImage} isUploading={isUploadingImage} />
              )}
              {block.type === "button" && <ButtonBlockEditor block={block} onChange={(b) => updateBlock(index, b)} />}
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => addBlock("text")} className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-surface">
          + Text
        </button>
        <button type="button" onClick={() => addBlock("image")} className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-surface">
          + Image
        </button>
        <button type="button" onClick={() => addBlock("button")} className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-surface">
          + Button
        </button>
      </div>

      <div className="mt-5 flex items-center gap-3">
        <button
          type="button"
          onClick={onSave}
          disabled={isSaving || !title.trim() || blocks.length === 0}
          className="flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          {isSaving && <Loader2 size={14} className="animate-spin" />}
          Save
        </button>
        {page.isCustomized && (
          <button type="button" onClick={onReset} disabled={isSaving} className="text-sm text-muted hover:text-foreground disabled:opacity-50">
            Remove content
          </button>
        )}
      </div>
    </main>
  );
}
