import { LegalPage } from "@/models";

// Renders an admin-customized legal page's free-text content (set at
// /admin/legal-pages) — same whitespace-pre-line convention as the Site
// Popup message and FAQ answers, so line breaks are kept without needing a
// markdown parser or any dangerouslySetInnerHTML.
export function LegalPageContent({ page }: { page: LegalPage }) {
  return (
    <>
      {page.updatedAt && (
        <p className="mb-6 text-xs text-muted">
          Last updated:{" "}
          {new Date(page.updatedAt).toLocaleDateString("en-US", {
            year: "numeric",
            month: "long",
            day: "numeric",
          })}
        </p>
      )}
      <div className="whitespace-pre-line text-sm text-muted">{page.content}</div>
    </>
  );
}
