import type { Metadata } from "next";
import { RotateCcw } from "lucide-react";
import { getLegalPage } from "@/services/legalPageService";
import { LegalPageContent } from "@/views/LegalPageContent";

const title = "Returns & Exchanges";
const description =
  "Return or exchange unused items within 7 days of delivery. Start a request from My Orders and get refunded by bKash, cash or bank transfer.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/returns" },
  // No `images` here — app/opengraph-image.tsx generates the default
  // branded image automatically for any page that doesn't set its own.
  openGraph: { title, description, url: "/returns" },
  twitter: { title, description },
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
