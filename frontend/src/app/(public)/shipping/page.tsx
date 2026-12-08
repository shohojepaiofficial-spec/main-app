import type { Metadata } from "next";
import { Truck } from "lucide-react";
import { getLegalPage } from "@/services/legalPageService";
import { LegalPageContent } from "@/views/LegalPageContent";

const title = "Shipping & Delivery";
const description =
  "We deliver across all of Bangladesh. See delivery timelines and how your delivery fee is estimated at checkout.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/shipping" },
  // No `images` here — app/opengraph-image.tsx generates the default
  // branded image automatically for any page that doesn't set its own.
  openGraph: { title, description, url: "/shipping" },
  twitter: { title, description },
};

export default async function ShippingPage() {
  const customPage = await getLegalPage("shipping");
  return (
    <main className="mx-auto max-w-3xl px-6 pb-16 pt-[calc(var(--navbar-height)+2rem)]">
      <div className="mb-6 flex items-center gap-3">
        <Truck size={24} className="text-primary" />
        <h1 className="text-2xl font-semibold">{customPage?.title ?? "Shipping & Delivery"}</h1>
      </div>

      {customPage ? (
        <LegalPageContent page={customPage} />
      ) : (
        <p className="text-sm text-muted">This page hasn&apos;t been added yet.</p>
      )}
    </main>
  );
}
