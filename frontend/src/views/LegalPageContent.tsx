import Link from "next/link";
import { LegalPage } from "@/models";
import { toUploadUrl } from "@/lib/api";

// Renders an admin-customized legal page's block content (set at
// /admin/legal-pages): plain paragraphs (same whitespace-pre-line
// convention as the Site Popup message and FAQ answers — no markdown
// parser or dangerouslySetInnerHTML), plus optional images and CTA
// buttons, in the order the admin arranged them.
function isInternalPath(href: string) {
  return href.startsWith("/") && !href.startsWith("//") && !href.startsWith("/\\");
}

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
      <div className="flex flex-col gap-5">
        {page.blocks.map((block, index) => {
          if (block.type === "text") {
            return (
              <p key={index} className="whitespace-pre-line text-sm text-muted">
                {block.text}
              </p>
            );
          }
          if (block.type === "image" && block.url) {
            return (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={index}
                src={toUploadUrl(block.url)}
                alt={block.alt ?? ""}
                className="w-full rounded-md border border-border object-cover"
              />
            );
          }
          if (block.type === "button" && block.href && block.label) {
            const className =
              "inline-flex w-fit items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover";
            return isInternalPath(block.href) ? (
              <Link key={index} href={block.href} className={className}>
                {block.label}
              </Link>
            ) : (
              <a key={index} href={block.href} target="_blank" rel="noreferrer" className={className}>
                {block.label}
              </a>
            );
          }
          return null;
        })}
      </div>
    </>
  );
}
