import type { Metadata } from "next";
import { RotateCcw } from "lucide-react";
import { getLegalPage } from "@/services/legalPageService";
import { LegalPageContent } from "@/views/LegalPageContent";
import { DEFAULT_OG_IMAGE } from "@/lib/seo";

const title = "Returns & Exchanges";
const description =
  "Return or exchange unused items within 7 days of delivery. Start a request from My Orders and get refunded by bKash, cash or bank transfer.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/returns" },
  // Explicit images: Next doesn't merge openGraph.images from the root
  // layout once a page sets its own openGraph object — see DEFAULT_OG_IMAGE.
  openGraph: { title, description, url: "/returns", images: [DEFAULT_OG_IMAGE] },
  twitter: { title, description, images: [DEFAULT_OG_IMAGE.url] },
};

export default async function ReturnsPage() {
  const customPage = await getLegalPage("returns");
  return (
    <main className="mx-auto max-w-3xl px-6 pb-16 pt-[calc(var(--navbar-height)+2rem)]">
      <div className="mb-6 flex items-center gap-3">
        <RotateCcw size={24} className="text-primary" />
        <h1 className="text-2xl font-semibold">{customPage?.title ?? "Returns & Exchanges"}</h1>
      </div>

      {customPage ? (
        <LegalPageContent page={customPage} />
      ) : (
        <p className="text-sm text-muted">This page hasn&apos;t been added yet.</p>
      )}
    </main>
  );
}
