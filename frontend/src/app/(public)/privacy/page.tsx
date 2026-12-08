import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { SITE_NAME, DEFAULT_OG_IMAGE } from "@/lib/seo";
import { getLegalPage } from "@/services/legalPageService";
import { LegalPageContent } from "@/views/LegalPageContent";

const title = "Privacy Policy";
const description = `How ${SITE_NAME} collects, uses, and protects your information.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/privacy" },
  // Explicit images: Next doesn't merge openGraph.images from the root
  // layout once a page sets its own openGraph object — see DEFAULT_OG_IMAGE.
  openGraph: { title, description, url: "/privacy", images: [DEFAULT_OG_IMAGE] },
  twitter: { title, description, images: [DEFAULT_OG_IMAGE.url] },
};

export default async function PrivacyPage() {
  const customPage = await getLegalPage("privacy");
  return (
    <main className="mx-auto max-w-3xl px-6 pb-16 pt-[calc(var(--navbar-height)+2rem)]">
      <div className="mb-6 flex items-center gap-3">
        <ShieldCheck size={24} className="text-primary" />
        <h1 className="text-2xl font-semibold">{customPage?.title ?? "Privacy Policy"}</h1>
      </div>

      {customPage ? (
        <LegalPageContent page={customPage} />
      ) : (
        <p className="text-sm text-muted">This page hasn&apos;t been added yet.</p>
      )}
    </main>
  );
}
