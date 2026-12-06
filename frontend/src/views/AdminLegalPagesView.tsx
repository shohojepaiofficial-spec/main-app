"use client";

import Link from "next/link";
import { FileText, Pencil } from "lucide-react";
import { useRequirePermission } from "@/controllers/useRequirePermission";
import { useAdminLegalPages } from "@/controllers/useAdminLegalPages";

export function AdminLegalPagesView() {
  const { isChecking, isAllowed } = useRequirePermission("pages:manage");
  const { pages, isLoading } = useAdminLegalPages();

  if (isChecking || !isAllowed) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-muted">
        Checking your session...
      </div>
    );
  }

  return (
    <main className="p-6">
      <div className="mb-6 flex items-center gap-3">
        <FileText size={20} className="text-primary" />
        <div>
          <h1 className="text-xl font-semibold">Legal pages</h1>
          <p className="text-sm text-muted">
            Edit the About Us, Shipping &amp; Delivery, Returns &amp; Exchanges, Privacy Policy and
            Terms of Service pages without a code change. About Us falls back to its default
            write-up until customized; the other four show nothing until written. Open one page to
            edit it — each page loads and saves on its own, so editing one never has to load the
            others.
          </p>
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted">Loading...</p>
      ) : (
        <div className="flex flex-col gap-3">
          {pages.map((page) => (
            <Link
              key={page.slug}
              href={`/admin/legal-pages/${page.slug}`}
              className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface p-4 hover:border-primary"
            >
              <span className="text-sm font-medium">{page.title}</span>
              <div className="flex items-center gap-3">
                <span className="rounded-full bg-background px-2 py-0.5 text-[10px] font-medium uppercase text-muted ring-1 ring-border">
                  {page.isCustomized ? "Customized" : "Not added yet"}
                </span>
                <Pencil size={14} className="text-muted" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
