import type { Metadata } from "next";
import { Store } from "lucide-react";
import { toJsonLdScript } from "@/lib/jsonLd";
import { SITE_NAME, SITE_URL, DEFAULT_OG_IMAGE } from "@/lib/seo";
import { getLegalPage } from "@/services/legalPageService";
import { LegalPageContent } from "@/views/LegalPageContent";

const title = "About Us";
const description =
  "Shohoje Pai is an online shop based in Sylhet that delivers across Bangladesh, with cash on delivery, order tracking and 7-day returns.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/about" },
  // Explicit images: Next doesn't merge openGraph.images from the root
  // layout once a page sets its own openGraph object — see DEFAULT_OG_IMAGE.
  openGraph: { title, description, url: "/about", images: [DEFAULT_OG_IMAGE] },
  twitter: { title, description, images: [DEFAULT_OG_IMAGE.url] },
};

// The Organization itself is declared once, on the homepage; this only marks
// the page as the one about it.
const aboutPageJsonLd = {
  "@context": "https://schema.org",
  "@type": "AboutPage",
  name: `${title} | ${SITE_NAME}`,
  description,
  url: `${SITE_URL}/about`,
  mainEntity: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
};

const breadcrumbJsonLd = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
    { "@type": "ListItem", position: 2, name: title, item: `${SITE_URL}/about` },
  ],
};

export default async function AboutPage() {
  const customPage = await getLegalPage("about");

  return (
    <main className="mx-auto max-w-3xl px-6 pb-16 pt-[calc(var(--navbar-height)+2rem)]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toJsonLdScript(aboutPageJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toJsonLdScript(breadcrumbJsonLd) }}
      />

      <div className="mb-6 flex items-center gap-3">
        <Store size={24} className="text-primary" />
        <h1 className="text-2xl font-semibold">{customPage?.title ?? title}</h1>
      </div>

      {customPage ? (
        <LegalPageContent page={customPage} />
      ) : (
        <p className="text-sm text-muted">This page hasn&apos;t been added yet.</p>
      )}
    </main>
  );
}
