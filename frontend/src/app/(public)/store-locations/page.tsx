import type { Metadata } from "next";
import { getStoreLocations } from "@/services/storeLocationService";
import { StoreLocationsView } from "@/views/StoreLocationsView";
import { DEFAULT_OG_IMAGE } from "@/lib/seo";

// Render on request instead of at build time — a build-time fetch here
// raced the backend during a deploy and stopped static generation partway
// through (20 of 42 pages), most likely because this was the only public
// page fetching from a brand-new backend route while that backend was
// mid-redeploy on the same push.
export const dynamic = "force-dynamic";

const title = "Our Stores";
const description = "Find our store locations, addresses and photos.";

export const metadata: Metadata = {
  title,
  description,
  // Explicit images: Next doesn't merge openGraph.images from the root
  // layout once a page sets its own openGraph object — see DEFAULT_OG_IMAGE.
  alternates: { canonical: "/store-locations" },
  openGraph: { title, description, url: "/store-locations", images: [DEFAULT_OG_IMAGE] },
  twitter: { title, description, images: [DEFAULT_OG_IMAGE.url] },
};

export default async function StoreLocationsPage() {
  const locations = await getStoreLocations();

  return (
    <main className="mx-auto max-w-5xl px-6 pb-16 pt-[calc(var(--navbar-height)+2rem)]">
      <h1 className="mb-6 text-2xl font-semibold">Our Stores</h1>
      <StoreLocationsView locations={locations} />
    </main>
  );
}
