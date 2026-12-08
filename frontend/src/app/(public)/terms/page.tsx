import type { Metadata } from "next";
import { FileText } from "lucide-react";
import { SITE_NAME, DEFAULT_OG_IMAGE } from "@/lib/seo";
import { getLegalPage } from "@/services/legalPageService";
import { LegalPageContent } from "@/views/LegalPageContent";

const title = "Terms of Service";
const description = `The terms that apply when you shop at ${SITE_NAME}.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/terms" },
  // Explicit images: Next doesn't merge openGraph.images from the root
  // layout once a page sets its own openGraph object — see DEFAULT_OG_IMAGE.
  openGraph: { title, description, url: "/terms", images: [DEFAULT_OG_IMAGE] },
  twitter: { title, description, images: [DEFAULT_OG_IMAGE.url] },
};

export default async function TermsPage() {
  const customPage = await getLegalPage("terms");
  return (
    <main className="mx-auto max-w-3xl px-6 pb-16 pt-[calc(var(--navbar-height)+2rem)]">
      <div className="mb-6 flex items-center gap-3">
        <FileText size={24} className="text-primary" />
        <h1 className="text-2xl font-semibold">{customPage?.title ?? "Terms of Service"}</h1>
      </div>

      {customPage ? (
        <LegalPageContent page={customPage} />
      ) : (
        <p className="text-sm text-muted">This page hasn&apos;t been added yet.</p>
      )}
    </main>
  );
}
